// Business ingestion, duplicate detection and score recomputation.
import { prisma } from "../db";
import type { Prisma } from "@/generated/prisma/client";
import { businessIdentityKey, domainOf, isListingOrSocialUrl, normalizeCity, normalizeName, normalizePhone, normalizeUrl } from "@/lib/normalize";
import { computeScore } from "@/lib/scoring";
import { INDUSTRY_CONFIG, type IndustryKey } from "@/lib/constants";
import { settings } from "./settings";
import { logActivity } from "./activity";
import type { DiscoveredBusiness } from "../providers/types";

type Tx = Prisma.TransactionClient;

export interface DuplicateMatch {
  businessId: string;
  reason: "place_id" | "phone" | "name_city";
}

/** Find an existing (non-deleted) business that is the same real-world entity. */
export async function findDuplicate(
  input: { googlePlaceId?: string | null; phone?: string | null; name: string; city?: string | null; pincode?: string | null },
  tx: Tx | typeof prisma = prisma,
): Promise<DuplicateMatch | null> {
  if (input.googlePlaceId) {
    const b = await tx.business.findUnique({ where: { googlePlaceId: input.googlePlaceId }, select: { id: true } });
    if (b) return { businessId: b.id, reason: "place_id" };
  }
  const phone = normalizePhone(input.phone);
  if (phone) {
    const b = await tx.business.findFirst({ where: { normalizedPhone: phone, deletedAt: null }, select: { id: true } });
    if (b) return { businessId: b.id, reason: "phone" };
    const c = await tx.businessContact.findFirst({
      where: { normalizedPhone: phone, isBusinessLine: true, business: { deletedAt: null } },
      select: { businessId: true },
    });
    if (c) return { businessId: c.businessId, reason: "phone" };
  }
  const nn = normalizeName(input.name);
  const city = normalizeCity(input.city);
  if (nn && city) {
    const prefix = `${nn}|${city}|`;
    const candidates = await tx.business.findMany({
      where: { identityKey: { startsWith: prefix }, deletedAt: null },
      select: { id: true, pincode: true },
      take: 10,
    });
    const pin = (input.pincode ?? "").replace(/\D/g, "");
    // Same name + city: duplicate unless both sides have different pincodes (i.e. different branches).
    const match = candidates.find((c) => !pin || !c.pincode || c.pincode.replace(/\D/g, "") === pin);
    if (match) return { businessId: match.id, reason: "name_city" };
  }
  return null;
}

export interface IngestResult {
  status: "CREATED" | "UPDATED" | "DUPLICATE";
  businessId: string;
  leadId: string;
  duplicateReason?: DuplicateMatch["reason"];
}

/** Insert a discovered business (or merge into its existing record) with full source attribution. */
export async function ingestDiscovered(
  d: DiscoveredBusiness,
  ctx: { industry: IndustryKey; jobId?: string; userId?: string | null },
): Promise<IngestResult> {
  const website = normalizeUrl(d.website);
  const officialWebsite = website && !isListingOrSocialUrl(website) ? website : null;
  const phone = normalizePhone(d.phone);

  const result = await prisma.$transaction(async (tx) => {
    const dup = await findDuplicate({ googlePlaceId: d.googlePlaceId, phone: d.phone, name: d.name, city: d.city, pincode: d.pincode }, tx);

    if (dup) {
      const existing = await tx.business.findUniqueOrThrow({ where: { id: dup.businessId }, include: { lead: true } });
      // Fill only missing fields; never overwrite values a person may have corrected.
      const patch: Prisma.BusinessUpdateInput = {};
      const fill = <K extends keyof typeof existing>(k: K, v: unknown) => {
        if ((existing[k] === null || existing[k] === undefined || existing[k] === "") && v !== undefined && v !== null && v !== "")
          (patch as Record<string, unknown>)[k as string] = v;
      };
      fill("googlePlaceId", d.googlePlaceId);
      fill("googleMapsUrl", d.googleMapsUrl);
      fill("address", d.address);
      fill("area", d.area);
      fill("pincode", d.pincode);
      fill("state", d.state);
      fill("latitude", d.latitude);
      fill("longitude", d.longitude);
      fill("category", d.category);
      fill("openingStatus", d.openingStatus);
      fill("phone", phone ? d.phone : undefined);
      fill("normalizedPhone", phone);
      fill("websiteUrl", officialWebsite);
      // Ratings change over time — always take the fresher figure from the listing.
      if (d.rating != null) patch.rating = d.rating;
      if (d.reviewCount != null) patch.reviewCount = d.reviewCount;

      const changedKeys = Object.keys(patch).filter((k) => k !== "rating" && k !== "reviewCount");
      if (Object.keys(patch).length) await tx.business.update({ where: { id: existing.id }, data: patch });
      const sourceIsNew = await upsertSource(tx, existing.id, d, ctx.jobId);
      if (officialWebsite) await addWebsite(tx, existing.id, officialWebsite, d.provider, d.sourceUrl, "VERIFIED");
      if (phone) await addBusinessPhone(tx, existing.id, d.phone!, phone, d.provider, d.sourceUrl);

      let leadId = existing.lead?.id;
      if (!leadId) {
        const lead = await tx.lead.create({ data: { businessId: existing.id, leadSource: d.provider, sourceUrl: d.sourceUrl } });
        leadId = lead.id;
      }
      return {
        status: changedKeys.length || sourceIsNew ? ("UPDATED" as const) : ("DUPLICATE" as const),
        businessId: existing.id,
        leadId,
        duplicateReason: dup.reason,
      };
    }

    const business = await tx.business.create({
      data: {
        name: d.name.trim(),
        normalizedName: normalizeName(d.name),
        identityKey: businessIdentityKey(d.name, d.city, d.pincode),
        industry: ctx.industry,
        category: d.category,
        address: d.address,
        area: d.area,
        city: d.city,
        state: d.state,
        country: d.country ?? "India",
        pincode: d.pincode,
        latitude: d.latitude,
        longitude: d.longitude,
        googlePlaceId: d.googlePlaceId,
        googleMapsUrl: d.googleMapsUrl,
        rating: d.rating,
        reviewCount: d.reviewCount,
        openingStatus: d.openingStatus,
        phone: phone ? d.phone : null,
        normalizedPhone: phone,
        websiteUrl: officialWebsite,
        websiteStatus: "UNKNOWN",
      },
    });
    await upsertSource(tx, business.id, d, ctx.jobId);
    if (officialWebsite) await addWebsite(tx, business.id, officialWebsite, d.provider, d.sourceUrl, "VERIFIED");
    if (phone) await addBusinessPhone(tx, business.id, d.phone!, phone, d.provider, d.sourceUrl);

    const lead = await tx.lead.create({
      data: {
        businessId: business.id,
        leadSource: d.provider,
        sourceUrl: d.sourceUrl,
        estimatedBudget: INDUSTRY_CONFIG[ctx.industry].defaultBudget,
        interestedServices: INDUSTRY_CONFIG[ctx.industry].services.slice(0, 2),
      },
    });
    await logActivity(tx, {
      leadId: lead.id,
      type: "LEAD_DISCOVERED",
      title: "Lead discovered",
      description: `Found via ${d.provider}`,
      userId: ctx.userId,
      metadata: { sourceUrl: d.sourceUrl, jobId: ctx.jobId ?? null },
    });
    return { status: "CREATED" as const, businessId: business.id, leadId: lead.id };
  });

  await recomputeScore(result.businessId);
  return result;
}

async function upsertSource(tx: Tx, businessId: string, d: DiscoveredBusiness, jobId?: string): Promise<boolean> {
  if (d.externalId) {
    const existing = await tx.businessSource.findUnique({ where: { provider_externalId: { provider: d.provider, externalId: d.externalId } } });
    if (existing) return false;
  }
  await tx.businessSource.create({
    data: {
      businessId,
      provider: d.provider,
      externalId: d.externalId,
      sourceUrl: d.sourceUrl,
      jobId,
      rawData: (d.raw ?? undefined) as Prisma.InputJsonValue | undefined,
    },
  });
  return true;
}

export async function addWebsite(
  tx: Tx | typeof prisma,
  businessId: string,
  url: string,
  source: string,
  sourceUrl: string | null,
  verification: "CANDIDATE" | "VERIFIED",
) {
  const domain = domainOf(url);
  if (!domain) return null;
  return tx.businessWebsite.upsert({
    where: { businessId_domain: { businessId, domain } },
    create: { businessId, url, domain, source, sourceUrl, verification },
    update: verification === "VERIFIED" ? { verification } : {},
  });
}

async function addBusinessPhone(tx: Tx, businessId: string, raw: string, normalized: string, source: string, sourceUrl: string) {
  const exists = await tx.businessContact.findFirst({ where: { businessId, normalizedPhone: normalized } });
  if (exists) return;
  await tx.businessContact.create({
    data: {
      businessId,
      role: "BUSINESS_RECEPTION",
      designation: "Business line",
      phone: raw,
      normalizedPhone: normalized,
      isBusinessLine: true,
      phoneVerification: "UNVERIFIED",
      emailVerification: "UNAVAILABLE",
      source,
      sourceUrl,
      confidence: 85,
      isPrimary: true,
    },
  });
}

/** Recalculate the opportunity score and priority from current facts. */
export async function recomputeScore(businessId: string) {
  const b = await prisma.business.findUnique({
    where: { id: businessId },
    include: { contacts: true, lead: true },
  });
  if (!b || !b.lead) return;
  const weights = await settings.scoring();
  const hasVerifiedContact = b.contacts.some((c) => c.phoneVerification === "VERIFIED" || c.emailVerification === "VERIFIED");
  const hasDecisionMaker = b.contacts.some((c) => c.role === "DECISION_MAKER" && !!c.name);
  const result = computeScore(
    {
      industry: b.industry as IndustryKey,
      name: b.name,
      category: b.category,
      websiteStatus: b.websiteStatus,
      hasOnlineBooking: b.hasOnlineBooking,
      hasMobileApp: b.hasMobileApp,
      rating: b.rating,
      reviewCount: b.reviewCount,
      hasVerifiedContact,
      hasDecisionMaker,
    },
    weights,
  );
  await prisma.lead.update({
    where: { id: b.lead.id },
    data: { score: result.score, priority: result.priority, scoreBreakdown: result.factors as unknown as Prisma.InputJsonValue },
  });
  return result;
}

export async function recomputeAllScores() {
  const ids = await prisma.business.findMany({ where: { deletedAt: null }, select: { id: true } });
  for (const { id } of ids) await recomputeScore(id);
  return ids.length;
}
