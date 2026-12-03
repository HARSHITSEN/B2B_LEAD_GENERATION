// ContactEnrichmentProvider implementations.
//
// 1. Website contact extractor (built in): reads the business's OWN official website — homepage plus a
//    few contact/about/team pages — and extracts only contact details the business has published:
//    mailto:/tel: links, schema.org JSON-LD, and named people shown next to a designation.
//    Nothing is guessed or generated: every value is copied from a page and keeps that page's URL.
// 2. Hunter.io (optional, API key): professional email addresses already published on the web for a domain,
//    each with Hunter's confidence score and source URLs.
import * as cheerio from "cheerio";
import { env } from "../env";
import { ensureOk, throttle, tracked, type ProviderInfo } from "./base";
import { politeFetch } from "./fetcher";
import type { FoundContact } from "./types";
import { DECISION_MAKER_DESIGNATIONS } from "@/lib/constants";
import { FREE_EMAIL_DOMAINS, domainOf, normalizeEmail, normalizePhone } from "@/lib/normalize";

export const websiteContactsInfo: ProviderInfo = {
  key: "website_contacts",
  name: "Official Website Contacts",
  kind: "contacts",
  description:
    "Built-in. Extracts publicly listed business phone numbers, emails and named leadership from the business's own website (contact/about/team pages). Honours robots.txt.",
  envVars: [],
  isConfigured: () => true,
};

export const hunterInfo: ProviderInfo = {
  key: "hunter",
  name: "Hunter.io",
  kind: "contacts",
  description: "Optional. Finds professional email addresses published on the web for a company domain, with sources and confidence.",
  envVars: ["HUNTER_API_KEY"],
  docsUrl: "https://hunter.io/api-documentation/v2#domain-search",
  isConfigured: () => !!env.HUNTER_API_KEY,
};

const DESIGNATION_RE = new RegExp(
  `\\b(${DECISION_MAKER_DESIGNATIONS.map((d) => d.replace(/[-/\\^$*+?.()|[\]{}]/g, "\\$&")).join("|")})\\b`,
  "i",
);
const PERSON_NAME_RE = /^(?:(?:Dr|Mr|Mrs|Ms|Prof|Shri|Smt|Er|CA)\.?\s+)?[A-Z][a-zA-Z'’.-]+(?:\s+[A-Z][a-zA-Z'’.-]*){1,3}$/;
const NOT_A_NAME = /\b(our|team|about|contact|management|message|board|the|hospital|hotel|school|clinic|centre|center|services|limited|ltd|pvt|group|welcome|read more|view)\b/i;
const CONTACT_PAGE_HINT = /contact|about|team|management|leadership|founder|director|principal|our-doctors|reach-us|get-in-touch|who-we-are/i;
const PHONE_TEXT_RE = /(?:\+91[\s-]?|0)?(?:[6-9]\d{4}[\s-]?\d{5}|\d{2,4}[\s-]?\d{6,8})/g;
const EMAIL_TEXT_RE = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;

function isPersonName(s: string) {
  const t = s.trim().replace(/\s+/g, " ");
  return t.length >= 5 && t.length <= 45 && PERSON_NAME_RE.test(t) && !NOT_A_NAME.test(t) && !DESIGNATION_RE.test(t);
}

export function extractFromPage(html: string, pageUrl: string, siteDomain: string): FoundContact[] {
  const $ = cheerio.load(html);
  const found: FoundContact[] = [];
  const source = websiteContactsInfo.key;

  // mailto: links
  $('a[href^="mailto:"]').each((_, el) => {
    const email = normalizeEmail($(el).attr("href"));
    if (!email) return;
    const onDomain = email.endsWith(`@${siteDomain}`) || email.split("@")[1]?.endsWith(`.${siteDomain}`);
    found.push({
      role: "GENERAL",
      email,
      isBusinessLine: true,
      source,
      sourceUrl: pageUrl,
      confidence: onDomain ? 80 : FREE_EMAIL_DOMAINS.has(email.split("@")[1]) ? 55 : 60,
      emailVerification: "UNVERIFIED",
    });
  });

  // tel: links
  $('a[href^="tel:"]').each((_, el) => {
    const phone = normalizePhone(decodeURIComponent($(el).attr("href")!.slice(4)));
    if (!phone) return;
    found.push({ role: "BUSINESS_RECEPTION", phone, isBusinessLine: true, source, sourceUrl: pageUrl, confidence: 80, phoneVerification: "UNVERIFIED" });
  });

  // Plain-text emails / phones on contact-like pages only (reduces false positives).
  if (CONTACT_PAGE_HINT.test(pageUrl)) {
    const bodyText = $("body").text();
    for (const m of bodyText.matchAll(EMAIL_TEXT_RE)) {
      const email = normalizeEmail(m[0]);
      if (email && !/\.(png|jpe?g|gif|svg|webp)$/i.test(email))
        found.push({ role: "GENERAL", email, isBusinessLine: true, source, sourceUrl: pageUrl, confidence: 65, emailVerification: "UNVERIFIED" });
    }
    for (const m of bodyText.matchAll(PHONE_TEXT_RE)) {
      const digits = m[0].replace(/\D/g, "");
      if (digits.length < 10) continue;
      const phone = normalizePhone(m[0]);
      if (phone && phone.length === 12)
        found.push({ role: "BUSINESS_RECEPTION", phone, isBusinessLine: true, source, sourceUrl: pageUrl, confidence: 60, phoneVerification: "UNVERIFIED" });
    }
  }

  // schema.org JSON-LD: Organization/LocalBusiness contact points and named founders/employees.
  $('script[type="application/ld+json"]').each((_, el) => {
    let data: unknown;
    try {
      data = JSON.parse($(el).contents().text());
    } catch {
      return;
    }
    const nodes: Record<string, unknown>[] = [];
    const walk = (n: unknown) => {
      if (Array.isArray(n)) n.forEach(walk);
      else if (n && typeof n === "object") {
        nodes.push(n as Record<string, unknown>);
        const g = (n as Record<string, unknown>)["@graph"];
        if (g) walk(g);
        for (const k of ["founder", "employee", "member", "contactPoint", "author"]) {
          const v = (n as Record<string, unknown>)[k];
          if (v) walk(v);
        }
      }
    };
    walk(data);
    for (const n of nodes) {
      const type = String(n["@type"] ?? "");
      const tel = typeof n.telephone === "string" ? normalizePhone(n.telephone) : null;
      const email = typeof n.email === "string" ? normalizeEmail(n.email) : null;
      if (/Person/i.test(type) && typeof n.name === "string" && isPersonName(n.name)) {
        const jobTitle = typeof n.jobTitle === "string" ? n.jobTitle : undefined;
        found.push({
          role: jobTitle && DESIGNATION_RE.test(jobTitle) ? "DECISION_MAKER" : "GENERAL",
          name: n.name.trim(),
          designation: jobTitle,
          phone: tel ?? undefined,
          isBusinessLine: !tel,
          email: email ?? undefined,
          linkedinUrl: Array.isArray(n.sameAs) ? (n.sameAs as string[]).find((s) => s.includes("linkedin.com/in/")) : undefined,
          source,
          sourceUrl: pageUrl,
          confidence: 70,
          emailVerification: email ? "UNVERIFIED" : "UNAVAILABLE",
          phoneVerification: tel ? "UNVERIFIED" : "UNAVAILABLE",
        });
      } else if (tel || email) {
        found.push({
          role: "BUSINESS_RECEPTION",
          phone: tel ?? undefined,
          email: email ?? undefined,
          isBusinessLine: true,
          source,
          sourceUrl: pageUrl,
          confidence: 85,
        });
      }
    }
  });

  // Named people shown next to a designation, e.g. <h4>Dr. A. Sharma</h4><p>Medical Director</p>
  $("h1,h2,h3,h4,h5,h6,p,span,strong,b,div,li,td").each((_, el) => {
    const own = $(el).clone().children().remove().end().text().replace(/\s+/g, " ").trim();
    if (!own || own.length > 70) return;
    // "Name, Designation" / "Name - Designation" in one element
    const inline = own.match(/^(.{5,45}?)\s*[,–—|-]\s*(.{3,60})$/);
    if (inline && isPersonName(inline[1]) && DESIGNATION_RE.test(inline[2])) {
      found.push({ role: "DECISION_MAKER", name: inline[1].trim(), designation: inline[2].trim(), isBusinessLine: true, source, sourceUrl: pageUrl, confidence: 45 });
      return;
    }
    if (!DESIGNATION_RE.test(own) || own.split(" ").length > 6) return;
    const candidates = [$(el).prev(), $(el).next(), $(el).parent().children().first()];
    for (const c of candidates) {
      const t = c.text().replace(/\s+/g, " ").trim();
      if (t && t !== own && isPersonName(t)) {
        found.push({ role: "DECISION_MAKER", name: t, designation: own, isBusinessLine: true, source, sourceUrl: pageUrl, confidence: 40 });
        break;
      }
    }
  });

  // LinkedIn personal profile links that sit next to a name
  $('a[href*="linkedin.com/in/"]').each((_, el) => {
    const href = $(el).attr("href")!;
    const label = $(el).attr("title") || $(el).attr("aria-label") || $(el).closest("div,li").find("h3,h4,h5,strong").first().text();
    if (label && isPersonName(label.trim())) {
      found.push({ role: "GENERAL", name: label.trim(), linkedinUrl: href, isBusinessLine: true, source, sourceUrl: pageUrl, confidence: 40 });
    }
  });

  return found;
}

/** Crawl the official site (homepage + up to 4 contact/about/team pages). */
export async function extractWebsiteContacts(websiteUrl: string, preloadedHomeHtml?: string): Promise<FoundContact[]> {
  const domain = domainOf(websiteUrl);
  if (!domain) return [];
  const all: FoundContact[] = [];
  let homeHtml = preloadedHomeHtml;
  let homeUrl = websiteUrl;
  if (!homeHtml) {
    const res = await politeFetch(websiteUrl);
    if (!res.ok) return [];
    homeHtml = res.html;
    homeUrl = res.finalUrl;
  }
  all.push(...extractFromPage(homeHtml, homeUrl, domain));

  const $ = cheerio.load(homeHtml);
  const links = new Set<string>();
  $("a[href]").each((_, el) => {
    const href = $(el).attr("href")!;
    const label = $(el).text();
    if (!CONTACT_PAGE_HINT.test(href) && !CONTACT_PAGE_HINT.test(label)) return;
    try {
      const u = new URL(href, homeUrl);
      if (domainOf(u.toString()) !== domain) return;
      u.hash = "";
      if (u.toString() !== homeUrl) links.add(u.toString());
    } catch {}
  });

  for (const link of [...links].slice(0, 4)) {
    const res = await politeFetch(link, { timeoutMs: 12_000 });
    if (res.ok && res.html) all.push(...extractFromPage(res.html, res.finalUrl, domain));
  }
  return dedupeContacts(all);
}

export function dedupeContacts(list: FoundContact[]): FoundContact[] {
  const map = new Map<string, FoundContact>();
  for (const c of list) {
    const key = c.name ? `n:${c.name.toLowerCase()}` : c.email ? `e:${c.email}` : c.phone ? `p:${c.phone}` : null;
    if (!key) continue;
    const prev = map.get(key);
    if (!prev) {
      map.set(key, { ...c });
      continue;
    }
    // merge, keeping the higher-confidence source
    map.set(key, {
      ...prev,
      designation: prev.designation ?? c.designation,
      phone: prev.phone ?? c.phone,
      email: prev.email ?? c.email,
      linkedinUrl: prev.linkedinUrl ?? c.linkedinUrl,
      role: prev.role === "DECISION_MAKER" || c.role === "DECISION_MAKER" ? "DECISION_MAKER" : prev.role,
      confidence: Math.max(prev.confidence, c.confidence),
    });
  }
  return [...map.values()];
}

interface HunterResponse {
  data?: {
    emails?: Array<{
      value: string;
      type: "personal" | "generic";
      confidence: number;
      first_name: string | null;
      last_name: string | null;
      position: string | null;
      linkedin: string | null;
      phone_number: string | null;
      sources?: { uri: string }[];
      verification?: { status: string | null };
    }>;
  };
}

export async function hunterDomainSearch(domain: string): Promise<FoundContact[]> {
  if (!hunterInfo.isConfigured()) return [];
  const data = await tracked(hunterInfo, async () => {
    await throttle("hunter", 700);
    const url = new URL("https://api.hunter.io/v2/domain-search");
    url.searchParams.set("domain", domain);
    url.searchParams.set("limit", "10");
    url.searchParams.set("api_key", env.HUNTER_API_KEY!);
    const res = await fetch(url);
    await ensureOk(res, "Hunter.io");
    return (await res.json()) as HunterResponse;
  }, { domain });

  return (data.data?.emails ?? [])
    .filter((e) => (e.sources?.length ?? 0) > 0) // only addresses with a public source
    .map((e) => {
      const name = [e.first_name, e.last_name].filter(Boolean).join(" ") || undefined;
      const phone = e.phone_number ? normalizePhone(e.phone_number) ?? undefined : undefined;
      return {
        role: e.position && DESIGNATION_RE.test(e.position) ? "DECISION_MAKER" : e.type === "generic" ? "BUSINESS_RECEPTION" : "GENERAL",
        name,
        designation: e.position ?? undefined,
        email: e.value.toLowerCase(),
        phone,
        isBusinessLine: !phone,
        linkedinUrl: e.linkedin ?? undefined,
        source: hunterInfo.key,
        sourceUrl: e.sources![0].uri,
        confidence: Math.min(95, e.confidence),
        emailVerification: e.verification?.status === "valid" ? "VERIFIED" : "UNVERIFIED",
        phoneVerification: phone ? "UNVERIFIED" : "UNAVAILABLE",
      } satisfies FoundContact;
    });
}
