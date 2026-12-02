// Per-business enrichment: find the website (if missing), analyse it, extract public contacts, rescore.
import { prisma } from "../db";
import type { Prisma } from "@/generated/prisma/client";
import { addWebsite, recomputeScore } from "./business";
import { logActivity } from "./activity";
import { settings } from "./settings";
import { analyzeWebsite } from "../providers/website-analysis";
import { discoverWebsite } from "../providers/website-discovery";
import { extractWebsiteContacts, hunterDomainSearch, websiteContactsInfo } from "../providers/contacts";
import { recordError, recordSuccess } from "../providers/base";
import type { FoundContact } from "../providers/types";
import { domainOf, normalizeEmail, normalizePhone } from "@/lib/normalize";
import type { IndustryKey } from "@/lib/constants";

export async function analyzeBusinessWebsite(businessId: string, opts: { userId?: string | null; discover?: boolean } = {}) {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    include: {
      lead: { select: { id: true } },
      websites: { orderBy: { createdAt: "asc" } },
      analyses: { orderBy: { checkedAt: "desc" }, take: 1 },
    },
  });
  if (!business) throw new Error("Business not found");

  // A manual classification wins until someone re-runs analysis explicitly.
  const latest = business.analyses[0];
  if (latest?.isManual && opts.discover !== false && !opts.userId) return { skipped: "manual classification present" as const };

  const searchCfg = await settings.search();
  let website = business.websites.find((w) => w.verification === "VERIFIED") ?? business.websites.find((w) => w.verification === "CANDIDATE");
  let discoveryNote: string | null = null;
  let searchedWeb = false;

  if (!website && opts.discover !== false && searchCfg.searchForMissingWebsites) {
    try {
      const outcome = await discoverWebsite(business.name, business.city);
      searchedWeb = outcome.searched;
      if (outcome.candidate) {
        const row = await addWebsite(prisma, business.id, outcome.candidate.url, outcome.candidate.provider, outcome.candidate.sourceUrl, "CANDIDATE");
        if (row) website = row;
        discoveryNote = `Candidate website found by web search (confidence ${outcome.candidate.confidence}%) — confirm it is official.`;
      } else if (outcome.searched) {
        discoveryNote = "No matching website found in web search.";
      }
      if (outcome.profiles.length) discoveryNote = `${discoveryNote ?? ""} Listing/social profiles: ${outcome.profiles.map((p) => p.url).join(", ")}`.trim();
    } catch (err) {
      discoveryNote = `Website search failed: ${(err as Error).message}`;
    }
  }

  const industry = business.industry as IndustryKey;

  if (!website) {
    // Only conclude "No Website" with two independent signals: the map listing had none AND web search found none.
    const listingSaysNone = !business.websiteUrl;
    const status = listingSaysNone && searchedWeb ? "NO_WEBSITE" : "UNKNOWN";
    const analysis = await prisma.websiteAnalysis.create({
      data: {
        businessId,
        status,
        exists: status === "NO_WEBSITE" ? "NO" : "UNKNOWN",
        issues: [
          status === "NO_WEBSITE"
            ? "No website on the business listing and none found in web search"
            : "No website on record. Configure a web search provider or verify manually to confirm.",
        ],
        signals: {},
        notes: discoveryNote,
      },
    });
    await prisma.business.update({
      where: { id: businessId },
      data: {
        websiteStatus: status,
        hasOnlineBooking: status === "NO_WEBSITE" ? "NO" : business.hasOnlineBooking,
      },
    });
    if (business.lead)
      await logActivity(prisma, { leadId: business.lead.id, type: "WEBSITE_ANALYZED", title: `Website check: ${status === "NO_WEBSITE" ? "No website" : "Unknown"}`, userId: opts.userId });
    await recomputeScore(businessId);
    return { analysis, html: null as string | null, url: null as string | null };
  }

  const result = await analyzeWebsite(website.url, industry);
  const { html, finalUrl, ...data } = result;
  const analysis = await prisma.websiteAnalysis.create({
    data: {
      businessId,
      websiteId: website.id,
      url: data.url,
      status: data.status,
      exists: data.exists,
      httpStatus: data.httpStatus,
      loadTimeMs: data.loadTimeMs,
      ssl: data.ssl,
      mobileResponsive: data.mobileResponsive,
      hasOnlineBooking: data.hasOnlineBooking,
      hasMobileApp: data.hasMobileApp,
      qualityScore: data.qualityScore,
      issues: data.issues,
      signals: data.signals as Prisma.InputJsonValue,
      notes: discoveryNote,
    },
  });
  await prisma.business.update({
    where: { id: businessId },
    data: {
      websiteStatus: data.status,
      websiteUrl: website.verification === "VERIFIED" ? website.url : business.websiteUrl,
      hasOnlineBooking: data.hasOnlineBooking,
      hasMobileApp: data.hasMobileApp,
    },
  });
  if (business.lead)
    await logActivity(prisma, {
      leadId: business.lead.id,
      type: "WEBSITE_ANALYZED",
      title: `Website analysed: ${data.status.replace(/_/g, " ").toLowerCase()}`,
      description: data.qualityScore != null ? `Quality score ${data.qualityScore}/100` : null,
      userId: opts.userId,
    });
  await recomputeScore(businessId);
  return { analysis, html: html ?? null, url: finalUrl ?? website.url };
}

export async function enrichBusinessContacts(businessId: string, opts: { homeHtml?: string | null; url?: string | null; userId?: string | null } = {}) {
  const business = await prisma.business.findUnique({
    where: { id: businessId },
    include: { websites: true, lead: { select: { id: true } } },
  });
  if (!business) throw new Error("Business not found");
  // Only crawl websites confirmed as the business's own — a wrong search candidate would attach
  // another company's contacts to this lead.
  const verified = business.websites.filter((w) => w.verification === "VERIFIED");
  const useGiven = opts.url && verified.some((w) => w.domain === domainOf(opts.url));
  const site = useGiven ? opts.url! : verified[0]?.url;
  if (!site) return { added: 0, reason: "No verified official website" };

  const found: FoundContact[] = [];
  try {
    found.push(...(await extractWebsiteContacts(site, useGiven ? opts.homeHtml ?? undefined : undefined)));
    await recordSuccess(websiteContactsInfo);
  } catch (err) {
    await recordError(websiteContactsInfo, err, { site });
  }
  const domain = domainOf(site);
  // Hunter only for verified official domains — never spend lookups on unconfirmed candidates.
  if (domain) {
    try {
      found.push(...(await hunterDomainSearch(domain)));
    } catch {
      /* logged by tracked() */
    }
  }
  const added = await saveContacts(businessId, found);
  if (added && business.lead)
    await logActivity(prisma, { leadId: business.lead.id, type: "CONTACT_ADDED", title: `${added} public contact detail(s) found`, userId: opts.userId });

  // Promote first business email to the business record if empty.
  if (!business.email) {
    const email = found.find((c) => c.email && c.role !== "DECISION_MAKER")?.email;
    if (email) await prisma.business.update({ where: { id: businessId }, data: { email } });
  }
  await recomputeScore(businessId);
  return { added };
}

/** Save contacts, skipping ones that already exist (same phone, email or name). */
export async function saveContacts(businessId: string, contacts: FoundContact[]) {
  const existing = await prisma.businessContact.findMany({ where: { businessId } });
  let added = 0;
  for (const c of contacts) {
    const phone = normalizePhone(c.phone);
    const email = normalizeEmail(c.email);
    const name = c.name?.trim().toLowerCase();
    const match = existing.find(
      (e) =>
        (phone && e.normalizedPhone === phone && (!name || !e.name)) ||
        (email && e.email?.toLowerCase() === email) ||
        (name && e.name?.toLowerCase() === name),
    );
    if (match) {
      // Fill gaps on the existing record only.
      const patch: Prisma.BusinessContactUpdateInput = {};
      if (!match.designation && c.designation) patch.designation = c.designation;
      if (!match.email && email) {
        patch.email = email;
        patch.emailVerification = c.emailVerification ?? "UNVERIFIED";
      }
      if (!match.linkedinUrl && c.linkedinUrl) patch.linkedinUrl = c.linkedinUrl;
      if (match.role !== "DECISION_MAKER" && c.role === "DECISION_MAKER") patch.role = "DECISION_MAKER";
      if (Object.keys(patch).length) await prisma.businessContact.update({ where: { id: match.id }, data: patch });
      continue;
    }
    const created = await prisma.businessContact.create({
      data: {
        businessId,
        role: c.role,
        name: c.name,
        designation: c.designation,
        phone: phone ? c.phone : null,
        normalizedPhone: phone,
        isBusinessLine: c.isBusinessLine,
        phoneVerification: phone ? c.phoneVerification ?? "UNVERIFIED" : "UNAVAILABLE",
        email,
        emailVerification: email ? c.emailVerification ?? "UNVERIFIED" : "UNAVAILABLE",
        linkedinUrl: c.linkedinUrl,
        profileUrl: c.profileUrl,
        source: c.source,
        sourceUrl: c.sourceUrl,
        confidence: c.confidence,
      },
    });
    existing.push(created);
    added++;
  }
  return added;
}

/** Full enrichment pipeline used by background jobs. */
export async function enrichBusiness(businessId: string, opts: { analyze: boolean; contacts: boolean; userId?: string | null }) {
  let html: string | null = null;
  let url: string | null = null;
  if (opts.analyze) {
    const r = await analyzeBusinessWebsite(businessId, { userId: opts.userId });
    if ("html" in r) {
      html = r.html ?? null;
      url = r.url ?? null;
    }
  }
  if (opts.contacts) await enrichBusinessContacts(businessId, { homeHtml: html, url, userId: opts.userId });
}
