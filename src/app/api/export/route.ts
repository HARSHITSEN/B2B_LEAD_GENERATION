// Export leads as CSV or Excel — either the selected ids, or every lead matching the list filters.
import ExcelJS from "exceljs";
import Papa from "papaparse";
import { route, clientIp } from "@/server/http";
import { prisma } from "@/server/db";
import { buildLeadWhere, parseLeadQuery } from "@/server/services/leads";
import { audit } from "@/server/audit";
import { INDUSTRY_CONFIG, LEAD_STATUS_META, PRIORITY_META, SERVICE_LABELS, WEBSITE_STATUS_META, leadNumber } from "@/lib/constants";
import { formatPhone } from "@/lib/normalize";

export const maxDuration = 120;
const MAX_EXPORT = 20000;

const COLUMNS: { header: string; width: number }[] = [
  { header: "Lead ID", width: 12 },
  { header: "Business name", width: 34 },
  { header: "Industry", width: 18 },
  { header: "Category", width: 22 },
  { header: "Status", width: 18 },
  { header: "Priority", width: 10 },
  { header: "Score", width: 8 },
  { header: "Do not contact", width: 14 },
  { header: "Website status", width: 18 },
  { header: "Website", width: 30 },
  { header: "Business phone", width: 18 },
  { header: "Business email", width: 28 },
  { header: "Decision-maker", width: 24 },
  { header: "Designation", width: 22 },
  { header: "Decision-maker phone", width: 18 },
  { header: "Decision-maker email", width: 28 },
  { header: "Address", width: 40 },
  { header: "Area", width: 18 },
  { header: "City", width: 16 },
  { header: "State", width: 16 },
  { header: "Pincode", width: 10 },
  { header: "Google rating", width: 10 },
  { header: "Reviews", width: 10 },
  { header: "Google Maps URL", width: 30 },
  { header: "Assigned to", width: 18 },
  { header: "Estimated budget (INR)", width: 14 },
  { header: "Interested services", width: 30 },
  { header: "Next follow-up", width: 18 },
  { header: "Last contacted", width: 18 },
  { header: "Lead source", width: 16 },
  { header: "Source URL", width: 40 },
  { header: "Discovered at", width: 18 },
  { header: "Created at", width: 18 },
];

const iso = (d: Date | null | undefined) => (d ? d.toISOString().replace("T", " ").slice(0, 16) : "");

export const GET = route({ permission: "leads.export", limit: 30 }, async ({ req, user }) => {
  const url = new URL(req.url);
  const format = url.searchParams.get("format") === "xlsx" ? "xlsx" : "csv";
  const ids = (url.searchParams.get("ids") ?? "").split(",").filter(Boolean);
  const where = ids.length ? { id: { in: ids.slice(0, MAX_EXPORT) }, deletedAt: null } : buildLeadWhere(parseLeadQuery(url.searchParams), user.employeeId);

  const leads = await prisma.lead.findMany({
    where,
    take: MAX_EXPORT,
    orderBy: { number: "asc" },
    include: {
      assignedEmployee: { select: { name: true } },
      business: {
        include: {
          contacts: { where: { role: "DECISION_MAKER" }, orderBy: [{ isPrimary: "desc" }, { confidence: "desc" }], take: 1 },
          sources: { orderBy: { discoveredAt: "asc" }, take: 1 },
        },
      },
    },
  });

  const rows = leads.map((l) => {
    const b = l.business;
    const dm = b.contacts[0];
    const src = b.sources[0];
    return [
      leadNumber(l.number),
      b.name,
      INDUSTRY_CONFIG[b.industry].label,
      b.category ?? "",
      LEAD_STATUS_META[l.status].label,
      PRIORITY_META[l.priority].label,
      l.score,
      l.doNotContact ? "Yes" : "No",
      WEBSITE_STATUS_META[b.websiteStatus].label,
      b.websiteUrl ?? "",
      b.normalizedPhone ? formatPhone(b.normalizedPhone) : (b.phone ?? ""),
      b.email ?? "",
      dm?.name ?? "",
      dm?.designation ?? "",
      dm?.normalizedPhone ? formatPhone(dm.normalizedPhone) : (dm?.phone ?? ""),
      dm?.email ?? "",
      b.address ?? "",
      b.area ?? "",
      b.city ?? "",
      b.state ?? "",
      b.pincode ?? "",
      b.rating ?? "",
      b.reviewCount ?? "",
      b.googleMapsUrl ?? "",
      l.assignedEmployee?.name ?? "",
      l.estimatedBudget ?? "",
      l.interestedServices.map((s) => SERVICE_LABELS[s]).join(", "),
      iso(l.nextFollowUpAt),
      iso(l.lastContactedAt),
      l.leadSource ?? src?.provider ?? "",
      src?.sourceUrl ?? l.sourceUrl ?? "",
      iso(src?.discoveredAt),
      iso(l.createdAt),
    ];
  });

  await audit({ userId: user.id, action: "leads.export", entityType: "lead", changes: { format, count: rows.length, byIds: ids.length > 0 }, ip: clientIp(req) });
  const stamp = new Date().toISOString().slice(0, 10);

  if (format === "csv") {
    // Leading BOM so Excel opens UTF-8 (₹, regional names) correctly. Guard against formula injection.
    const safe = (v: unknown) => (typeof v === "string" && /^[=+\-@\t\r]/.test(v) ? `'${v}` : v);
    const csv = "﻿" + Papa.unparse({ fields: COLUMNS.map((c) => c.header), data: rows.map((r) => r.map(safe)) });
    return new Response(csv, {
      headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="trivora-leads-${stamp}.csv"`, "Cache-Control": "no-store" },
    });
  }

  const wb = new ExcelJS.Workbook();
  wb.creator = "Trivora CRM";
  const ws = wb.addWorksheet("Leads", { views: [{ state: "frozen", ySplit: 1 }] });
  ws.columns = COLUMNS.map((c) => ({ header: c.header, width: c.width }));
  ws.getRow(1).font = { bold: true };
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLUMNS.length } };
  // ExcelJS writes these as typed string cells, which Excel never evaluates as formulas — no prefix needed.
  for (const r of rows) ws.addRow(r);
  const buf = await wb.xlsx.writeBuffer();
  return new Response(new Uint8Array(buf as ArrayBuffer), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="trivora-leads-${stamp}.xlsx"`,
      "Cache-Control": "no-store",
    },
  });
});
