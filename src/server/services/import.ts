// CSV / Excel lead import: parse → map columns → validate → detect duplicates → create or fill-only update.
import Papa from "papaparse";
import ExcelJS from "exceljs";
import { prisma } from "../db";
import type { Prisma } from "@/generated/prisma/client";
import { leadCreateSchema } from "@/lib/validators";
import {
  INDUSTRIES, INDUSTRY_CONFIG, LEAD_STATUSES, LEAD_STATUS_META, PRIORITIES, SERVICES, SERVICE_LABELS, type IndustryKey,
} from "@/lib/constants";
import { businessIdentityKey, isValidEmail, isValidPhone, normalizeEmail, normalizePhone, normalizeUrl } from "@/lib/normalize";
import { findDuplicate, recomputeScore, addWebsite } from "./business";
import { createLead } from "./leads";
import { logActivity } from "./activity";
import { HttpError } from "../errors";

export const MAX_IMPORT_ROWS = 5000;
export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;

/** Importable fields, with header aliases used for automatic column mapping. */
export const IMPORT_FIELDS = [
  { key: "name", label: "Business name", required: true, aliases: ["business name", "company", "company name", "name", "business", "organisation", "organization", "hospital name", "hotel name", "school name"] },
  { key: "industry", label: "Industry", aliases: ["industry", "sector", "vertical"] },
  { key: "category", label: "Category / type", aliases: ["category", "type", "business type", "sub category", "subcategory"] },
  { key: "phone", label: "Business phone", aliases: ["phone", "phone number", "mobile", "contact number", "telephone", "business phone", "landline"] },
  { key: "email", label: "Business email", aliases: ["email", "email address", "business email", "e-mail", "mail"] },
  { key: "websiteUrl", label: "Website", aliases: ["website", "website url", "url", "web", "site", "homepage"] },
  { key: "address", label: "Address", aliases: ["address", "full address", "street address", "location"] },
  { key: "area", label: "Area / locality", aliases: ["area", "locality", "neighbourhood", "neighborhood", "suburb"] },
  { key: "city", label: "City", required: true, aliases: ["city", "town", "district"] },
  { key: "state", label: "State", aliases: ["state", "province", "region"] },
  { key: "country", label: "Country", aliases: ["country"] },
  { key: "pincode", label: "Pincode", aliases: ["pincode", "pin code", "pin", "zip", "zip code", "postal code", "postcode"] },
  { key: "googleMapsUrl", label: "Google Maps URL", aliases: ["google maps", "maps url", "google maps url", "map link"] },
  { key: "rating", label: "Rating", aliases: ["rating", "google rating", "stars"] },
  { key: "reviewCount", label: "Review count", aliases: ["reviews", "review count", "total reviews", "number of reviews"] },
  { key: "status", label: "Lead status", aliases: ["status", "lead status", "stage"] },
  { key: "priority", label: "Priority", aliases: ["priority", "lead priority"] },
  { key: "estimatedBudget", label: "Estimated budget (₹)", aliases: ["budget", "estimated budget", "deal value", "value"] },
  { key: "interestedServices", label: "Interested services", aliases: ["services", "interested services", "service"] },
  { key: "contactName", label: "Contact person name", aliases: ["contact name", "contact person", "decision maker", "owner name", "person"] },
  { key: "contactDesignation", label: "Contact designation", aliases: ["designation", "title", "job title", "role", "position"] },
  { key: "contactPhone", label: "Contact phone", aliases: ["contact phone", "contact mobile", "person phone", "direct phone"] },
  { key: "contactEmail", label: "Contact email", aliases: ["contact email", "person email", "direct email"] },
  { key: "sourceUrl", label: "Source URL", aliases: ["source url", "source link", "listing url", "reference url"] },
  { key: "notes", label: "Notes", aliases: ["notes", "note", "remarks", "comments", "comment"] },
] as const;
export type ImportFieldKey = (typeof IMPORT_FIELDS)[number]["key"];
export type ImportMapping = Partial<Record<ImportFieldKey, string>>;

export interface ParsedFile {
  headers: string[];
  rows: Record<string, string>[];
}

const clean = (v: unknown) => {
  if (v == null) return "";
  if (typeof v === "object") {
    // ExcelJS rich values: hyperlinks, formulas, rich text
    const o = v as { text?: unknown; result?: unknown; richText?: { text: string }[]; hyperlink?: string };
    if (Array.isArray(o.richText)) return o.richText.map((r) => r.text).join("").trim();
    if (o.text != null) return String(o.text).trim();
    if (o.result != null) return String(o.result).trim();
    if (o.hyperlink) return o.hyperlink;
    if (v instanceof Date) return v.toISOString();
  }
  return String(v).trim();
};

export async function parseImportFile(file: File): Promise<ParsedFile> {
  if (file.size > MAX_IMPORT_BYTES) throw new HttpError(413, "File is larger than 10 MB");
  const name = file.name.toLowerCase();
  if (name.endsWith(".csv") || file.type === "text/csv") {
    const text = (await file.text()).replace(/^﻿/, "");
    const res = Papa.parse<Record<string, string>>(text, { header: true, skipEmptyLines: "greedy", transformHeader: (h) => h.trim() });
    const headers = (res.meta.fields ?? []).filter(Boolean);
    return { headers, rows: res.data.map((r) => Object.fromEntries(headers.map((h) => [h, clean(r[h])]))) };
  }
  if (name.endsWith(".xlsx")) {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(Buffer.from(await file.arrayBuffer()) as unknown as ExcelJS.Buffer);
    const ws = wb.worksheets[0];
    if (!ws) throw new HttpError(400, "The workbook has no sheets");
    const headerRow = ws.getRow(1);
    const headers: string[] = [];
    headerRow.eachCell({ includeEmpty: true }, (cell, col) => {
      headers[col - 1] = clean(cell.value) || `Column ${col}`;
    });
    const rows: Record<string, string>[] = [];
    ws.eachRow({ includeEmpty: false }, (row, idx) => {
      if (idx === 1) return;
      const rec: Record<string, string> = {};
      headers.forEach((h, i) => (rec[h] = clean(row.getCell(i + 1).value)));
      if (Object.values(rec).some(Boolean)) rows.push(rec);
    });
    return { headers: headers.filter(Boolean), rows };
  }
  throw new HttpError(415, "Upload a .csv or .xlsx file");
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function suggestMapping(headers: string[]): ImportMapping {
  const mapping: ImportMapping = {};
  const used = new Set<string>();
  // Exact alias matches first, then "contains" matches.
  for (const pass of ["exact", "contains"] as const) {
    for (const f of IMPORT_FIELDS) {
      if (mapping[f.key]) continue;
      const h = headers.find((h) => {
        if (used.has(h)) return false;
        const n = norm(h);
        return pass === "exact" ? (f.aliases as readonly string[]).includes(n) || n === norm(f.label) : (f.aliases as readonly string[]).some((a) => a.length > 3 && n.includes(a));
      });
      if (h) {
        mapping[f.key] = h;
        used.add(h);
      }
    }
  }
  return mapping;
}

function matchIndustry(v: string): IndustryKey | undefined {
  const n = norm(v);
  if (!n) return undefined;
  return INDUSTRIES.find((i) => {
    const c = INDUSTRY_CONFIG[i];
    return [i, c.label, c.plural, c.slug].some((x) => norm(x) === n) || n.includes(norm(c.label));
  });
}
const matchStatus = (v: string) => {
  const n = norm(v);
  return LEAD_STATUSES.find((s) => norm(s) === n || norm(LEAD_STATUS_META[s].label) === n);
};
const matchPriority = (v: string) => PRIORITIES.find((p) => p.toLowerCase() === v.trim().toLowerCase());
const matchServices = (v: string) =>
  v
    .split(/[,;|/]/)
    .map((s) => norm(s))
    .filter(Boolean)
    .map((s) => SERVICES.find((k) => norm(k) === s || norm(SERVICE_LABELS[k]) === s))
    .filter((x): x is (typeof SERVICES)[number] => !!x);
const num = (v: string) => {
  const n = Number(v.replace(/[,₹\s]/g, ""));
  return v.trim() && Number.isFinite(n) ? n : null;
};

export interface ImportOptions {
  mapping: ImportMapping;
  defaultIndustry?: IndustryKey | null;
  defaultCity?: string | null;
  duplicateMode: "skip" | "update";
  sourceName: string;
  assignedEmployeeId?: string | null;
}

export interface RowResult {
  row: number; // 1-based data row (header excluded); spreadsheet line = row + 1
  name: string;
  outcome: "create" | "duplicate" | "invalid" | "created" | "updated" | "skipped" | "failed";
  messages: string[];
  leadId?: string;
}

/** Map + validate one row. Invalid phones/emails are dropped with a warning; missing name/city/industry is an error. */
function toInput(raw: Record<string, string>, opts: ImportOptions, fileName: string, rowNo: number) {
  const get = (k: ImportFieldKey) => (opts.mapping[k] ? (raw[opts.mapping[k]!] ?? "").trim() : "");
  const warnings: string[] = [];
  const errors: string[] = [];
  const industry = matchIndustry(get("industry")) ?? opts.defaultIndustry ?? undefined;
  if (!industry) errors.push(get("industry") ? `Unknown industry “${get("industry")}”` : "Industry missing (set a default industry)");
  const city = get("city") || opts.defaultCity || "";
  if (!city) errors.push("City missing");
  const name = get("name");
  if (name.length < 2) errors.push("Business name missing");

  const phone = get("phone");
  const okPhone = phone && isValidPhone(phone) ? phone : null;
  if (phone && !okPhone) warnings.push(`Invalid phone “${phone}” ignored`);
  const email = get("email");
  const okEmail = email && isValidEmail(email) ? normalizeEmail(email) : null;
  if (email && !okEmail) warnings.push(`Invalid email “${email}” ignored`);
  const cPhone = get("contactPhone");
  const okCPhone = cPhone && isValidPhone(cPhone) ? cPhone : null;
  if (cPhone && !okCPhone) warnings.push(`Invalid contact phone “${cPhone}” ignored`);
  const cEmail = get("contactEmail");
  const okCEmail = cEmail && isValidEmail(cEmail) ? normalizeEmail(cEmail) : null;
  if (cEmail && !okCEmail) warnings.push(`Invalid contact email “${cEmail}” ignored`);
  const website = get("websiteUrl") ? normalizeUrl(get("websiteUrl")) : null;
  if (get("websiteUrl") && !website) warnings.push("Invalid website ignored");
  const rating = num(get("rating"));
  const reviews = num(get("reviewCount"));
  const statusRaw = get("status");
  const status = statusRaw ? matchStatus(statusRaw) : undefined;
  if (statusRaw && !status) warnings.push(`Unknown status “${statusRaw}”, using New Lead`);
  const sourceUrlRaw = get("sourceUrl");
  const sourceUrl = sourceUrlRaw && /^https?:\/\//i.test(sourceUrlRaw) ? sourceUrlRaw : null;

  const input = {
    name,
    industry: industry as IndustryKey,
    category: get("category") || null,
    websiteUrl: website,
    phone: okPhone,
    email: okEmail,
    address: get("address") || null,
    area: get("area") || null,
    city,
    state: get("state") || null,
    country: get("country") || "India",
    pincode: get("pincode") || null,
    googleMapsUrl: get("googleMapsUrl") && /^https?:\/\//i.test(get("googleMapsUrl")) ? get("googleMapsUrl") : null,
    rating: rating != null && rating >= 0 && rating <= 5 ? rating : null,
    reviewCount: reviews != null && reviews >= 0 ? Math.round(reviews) : null,
    status: status ?? "NEW_LEAD",
    priority: matchPriority(get("priority")) ?? "MEDIUM",
    estimatedBudget: num(get("estimatedBudget")),
    interestedServices: matchServices(get("interestedServices")),
    assignedEmployeeId: opts.assignedEmployeeId ?? null,
    leadSource: opts.sourceName,
    // Every record keeps a source reference: the row's own URL if given, else the file + row number.
    sourceUrl: sourceUrl ?? `import://${encodeURIComponent(fileName)}#row-${rowNo}`,
    contactName: get("contactName") || null,
    contactDesignation: get("contactDesignation") || null,
    contactPhone: okCPhone,
    contactEmail: okCEmail,
    notes: get("notes") || null,
  };
  if (errors.length) return { errors, warnings, input: null };
  const parsed = leadCreateSchema.safeParse(input);
  if (!parsed.success) return { errors: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`), warnings, input: null };
  return { errors, warnings, input };
}

/** Dry run: validate every row and detect duplicates (in file and in CRM). Nothing is written. */
export async function analyzeImport(parsed: ParsedFile, opts: ImportOptions, fileName: string) {
  if (parsed.rows.length > MAX_IMPORT_ROWS) throw new HttpError(413, `Files are limited to ${MAX_IMPORT_ROWS} rows; this one has ${parsed.rows.length}`);
  const seenKeys = new Map<string, number>();
  const seenPhones = new Map<string, number>();
  const results: (RowResult & { input: ReturnType<typeof toInput>["input"]; dupBusinessId?: string })[] = [];
  for (let i = 0; i < parsed.rows.length; i++) {
    const rowNo = i + 1;
    const { errors, warnings, input } = toInput(parsed.rows[i], opts, fileName, rowNo);
    const name = input?.name ?? parsed.rows[i][opts.mapping.name ?? ""] ?? "";
    if (!input) {
      results.push({ row: rowNo, name, outcome: "invalid", messages: [...errors, ...warnings], input: null });
      continue;
    }
    const key = businessIdentityKey(input.name, input.city, input.pincode);
    const phone = normalizePhone(input.phone);
    const inFile = seenKeys.get(key) ?? (phone ? seenPhones.get(phone) : undefined);
    if (inFile) {
      results.push({ row: rowNo, name, outcome: "duplicate", messages: [`Duplicate of row ${inFile} in this file`, ...warnings], input });
      continue;
    }
    seenKeys.set(key, rowNo);
    if (phone) seenPhones.set(phone, rowNo);
    const dup = await findDuplicate({ phone: input.phone, name: input.name, city: input.city, pincode: input.pincode });
    if (dup) {
      results.push({
        row: rowNo,
        name,
        outcome: "duplicate",
        messages: [`Already in CRM (matched by ${dup.reason === "phone" ? "phone number" : dup.reason === "place_id" ? "Google place" : "name + location"})`, ...warnings],
        input,
        dupBusinessId: dup.businessId,
      });
      continue;
    }
    results.push({ row: rowNo, name, outcome: "create", messages: warnings, input });
  }
  const summary = {
    total: results.length,
    create: results.filter((r) => r.outcome === "create").length,
    duplicate: results.filter((r) => r.outcome === "duplicate").length,
    invalid: results.filter((r) => r.outcome === "invalid").length,
    warnings: results.filter((r) => r.outcome !== "invalid" && r.messages.some((m) => m.includes("ignored") || m.includes("Unknown"))).length,
  };
  return { results, summary };
}

/** Fill-only update of an existing business from an imported row. Never overwrites existing values. */
async function mergeIntoExisting(businessId: string, input: NonNullable<ReturnType<typeof toInput>["input"]>, userId: string, fileLabel: string) {
  return prisma.$transaction(async (tx) => {
    const b = await tx.business.findUniqueOrThrow({ where: { id: businessId }, include: { lead: { select: { id: true } }, contacts: true } });
    const patch: Prisma.BusinessUpdateInput = {};
    const fill = (k: keyof typeof b, v: unknown) => {
      if ((b[k] === null || b[k] === "") && v != null && v !== "") (patch as Record<string, unknown>)[k as string] = v;
    };
    fill("category", input.category);
    fill("address", input.address);
    fill("area", input.area);
    fill("state", input.state);
    fill("pincode", input.pincode);
    fill("googleMapsUrl", input.googleMapsUrl);
    fill("email", input.email);
    fill("rating", input.rating);
    fill("reviewCount", input.reviewCount);
    const phone = normalizePhone(input.phone);
    fill("phone", phone ? input.phone : null);
    fill("normalizedPhone", phone);
    const website = normalizeUrl(input.websiteUrl);
    fill("websiteUrl", website);
    if (Object.keys(patch).length) await tx.business.update({ where: { id: b.id }, data: patch });

    await tx.businessSource.create({ data: { businessId: b.id, provider: input.leadSource ?? "import", sourceUrl: input.sourceUrl ?? "import" } });
    if (website) await addWebsite(tx, b.id, website, input.leadSource ?? "import", input.sourceUrl, "VERIFIED");
    if (phone && !b.contacts.some((c) => c.normalizedPhone === phone))
      await tx.businessContact.create({
        data: { businessId: b.id, role: "BUSINESS_RECEPTION", designation: "Business line", phone: input.phone, normalizedPhone: phone, source: input.leadSource ?? "import", sourceUrl: input.sourceUrl, emailVerification: "UNAVAILABLE", confidence: 70 },
      });
    const cp = normalizePhone(input.contactPhone);
    const hasContact = b.contacts.some(
      (c) => (input.contactEmail && c.email?.toLowerCase() === input.contactEmail) || (cp && c.normalizedPhone === cp) || (input.contactName && c.name?.toLowerCase() === input.contactName.toLowerCase()),
    );
    if ((input.contactName || cp || input.contactEmail) && !hasContact)
      await tx.businessContact.create({
        data: {
          businessId: b.id,
          role: "DECISION_MAKER",
          name: input.contactName,
          designation: input.contactDesignation,
          phone: input.contactPhone,
          normalizedPhone: cp,
          isBusinessLine: false,
          phoneVerification: cp ? "UNVERIFIED" : "UNAVAILABLE",
          email: input.contactEmail,
          emailVerification: input.contactEmail ? "UNVERIFIED" : "UNAVAILABLE",
          source: input.leadSource ?? "import",
          sourceUrl: input.sourceUrl,
          confidence: 60,
        },
      });
    let leadId = b.lead?.id;
    if (!leadId) leadId = (await tx.lead.create({ data: { businessId: b.id, leadSource: input.leadSource, sourceUrl: input.sourceUrl } })).id;
    if (input.notes) await tx.note.create({ data: { leadId, content: input.notes, userId } });
    await logActivity(tx, { leadId, type: "IMPORTED", title: `Updated from import ${fileLabel}`, description: Object.keys(patch).length ? `Filled: ${Object.keys(patch).join(", ")}` : "No new business fields; source recorded", userId });
    return leadId;
  });
}

export async function commitImport(parsed: ParsedFile, opts: ImportOptions, fileName: string, userId: string) {
  const { results } = await analyzeImport(parsed, opts, fileName);
  const out: RowResult[] = [];
  const touched: string[] = [];
  for (const r of results) {
    const base = { row: r.row, name: r.name, messages: r.messages };
    if (r.outcome === "invalid") {
      out.push({ ...base, outcome: "failed" });
      continue;
    }
    try {
      if (r.outcome === "create") {
        const lead = await createLead(r.input!, userId, { allowDuplicate: true, activity: { type: "IMPORTED", title: `Imported from ${fileName}` } });
        out.push({ ...base, outcome: "created", leadId: lead.id });
      } else if (r.dupBusinessId && opts.duplicateMode === "update") {
        const leadId = await mergeIntoExisting(r.dupBusinessId, r.input!, userId, fileName);
        touched.push(r.dupBusinessId);
        out.push({ ...base, outcome: "updated", leadId });
      } else {
        out.push({ ...base, outcome: "skipped" });
      }
    } catch (e) {
      out.push({ ...base, outcome: "failed", messages: [...r.messages, (e as Error).message.slice(0, 300)] });
    }
  }
  for (const id of new Set(touched)) await recomputeScore(id).catch(() => {});
  return {
    summary: {
      total: out.length,
      created: out.filter((r) => r.outcome === "created").length,
      updated: out.filter((r) => r.outcome === "updated").length,
      skipped: out.filter((r) => r.outcome === "skipped").length,
      failed: out.filter((r) => r.outcome === "failed").length,
    },
    rows: out.filter((r) => r.outcome !== "created" || r.messages.length).slice(0, 500),
  };
}
