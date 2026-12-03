// Discovery jobs: plan → run (pausable, resumable) → ingest → queue enrichment.
import { prisma } from "../db";
import type { Prisma } from "@/generated/prisma/client";
import { discoverySchema, type DiscoveryParams } from "@/lib/validators";
import { INDUSTRY_CONFIG, type IndustryKey } from "@/lib/constants";
import { computeScore } from "@/lib/scoring";
import { normalizePhone } from "@/lib/normalize";
import { googlePlacesInfo } from "../providers/google-places";
import { activeDiscoverySource, DISCOVERY_SOURCES } from "../providers/discovery-source";
import { isProviderEnabled, ProviderError } from "../providers/base";
import type { DiscoveredBusiness } from "../providers/types";
import { ingestDiscovered } from "./business";
import { settings } from "./settings";
import { enqueue } from "../jobs/queue";
import { HttpError } from "../errors";

const MAX_PAGES_PER_UNIT = 3; // Places Text Search returns at most 60 results (3 × 20) per query; OSM returns one page

export interface PlanUnit {
  id: number;
  industry: IndustryKey;
  businessType: string;
  city: string;
  status: "pending" | "running" | "done" | "failed";
  pages: number;
  fetched: number;
  nextPageToken?: string | null;
  error?: string | null;
}

export function buildPlan(params: DiscoveryParams, disabledTypes: Partial<Record<IndustryKey, string[]>>): PlanUnit[] {
  const units: PlanUnit[] = [];
  let id = 0;
  for (const industry of params.industries) {
    const cfg = INDUSTRY_CONFIG[industry];
    const chosen = params.businessTypes.filter((t) => cfg.businessTypes.includes(t));
    const types = chosen.length ? chosen : cfg.businessTypes.filter((t) => !(disabledTypes[industry] ?? []).includes(t));
    for (const city of params.cities) {
      for (const businessType of types) units.push({ id: id++, industry, businessType, city, status: "pending", pages: 0, fetched: 0 });
    }
  }
  // Free-form queries apply to the first industry selected (they are labelled with it).
  for (const q of params.customQueries) {
    for (const city of params.cities) units.push({ id: id++, industry: params.industries[0], businessType: q, city, status: "pending", pages: 0, fetched: 0 });
  }
  return units;
}

export async function createDiscoveryJob(raw: unknown, userId: string) {
  const params = discoverySchema.parse(raw);
  const source = await activeDiscoverySource();
  if (!source) throw new HttpError(409, "No discovery source is available. Enable OpenStreetMap or add a Google Places API key in Settings → Data Sources.");
  const searchCfg = await settings.search();
  const plan = buildPlan(params, searchCfg.disabledBusinessTypes);
  const name =
    params.name ||
    `${params.industries.map((i) => INDUSTRY_CONFIG[i].plural).join(", ")} in ${params.cities.slice(0, 3).join(", ")}${params.cities.length > 3 ? ` +${params.cities.length - 3}` : ""}`;
  const job = await prisma.discoveryJob.create({
    data: {
      name,
      params: params as unknown as Prisma.InputJsonValue,
      plan: plan as unknown as Prisma.InputJsonValue,
      providers: [source.info.key],
      maxLeads: params.maxLeads,
      totalUnits: plan.length,
      createdById: userId,
    },
  });
  await enqueue("discovery.run", { jobId: job.id }, { maxAttempts: 1 });
  return job;
}

/** Decide whether a listing passes the job's filters. Returns a reason string when filtered out. */
function filterReason(
  d: DiscoveredBusiness,
  p: DiscoveryParams,
  industry: IndustryKey,
  weights: Awaited<ReturnType<typeof settings.scoring>>,
  hasRatings: boolean,
  hasHotelStars: boolean,
): string | null {
  if (p.operationalOnly && d.openingStatus && d.openingStatus !== "Operational") return `Business is ${d.openingStatus.toLowerCase()}`;
  // Rating, review and size filters need review data; sources without it (OpenStreetMap) skip them.
  if (hasRatings && p.minRating != null && (d.rating ?? 0) < p.minRating) return `Rating ${d.rating ?? "n/a"} below ${p.minRating}`;
  if (hasRatings && p.minReviews != null && (d.reviewCount ?? 0) < p.minReviews) return `${d.reviewCount ?? 0} reviews, below ${p.minReviews}`;
  if (hasHotelStars && industry === "HOTEL" && p.minHotelStars) {
    if (d.hotelStars == null) return "Star class not recorded on the source";
    if (d.hotelStars < p.minHotelStars) return `${d.hotelStars}-star, below ${p.minHotelStars}-star`;
  }
  if (p.websiteFilter === "no_website" && d.website) return "Has a website on its listing";
  if (p.websiteFilter === "has_website" && !d.website) return "No website on its listing";
  if (p.phoneRequired && !normalizePhone(d.phone)) return "No phone number listed";
  if (hasRatings && p.businessSize !== "any" && estimateSize(d.reviewCount) !== p.businessSize) return `Estimated size is ${estimateSize(d.reviewCount).toLowerCase()}`;
  if (p.minPriority !== "any") {
    // Preliminary score from listing data only (website analysis happens later).
    const prelim = computeScore(
      {
        industry,
        name: d.name,
        category: d.category,
        websiteStatus: d.website ? "UNKNOWN" : "NO_WEBSITE",
        hasOnlineBooking: "UNKNOWN",
        hasMobileApp: "UNKNOWN",
        rating: d.rating,
        reviewCount: d.reviewCount,
        hasVerifiedContact: false,
        hasDecisionMaker: false,
      },
      weights,
    );
    const rank = { HIGH: 3, MEDIUM: 2, LOW: 1 };
    if (rank[prelim.priority] < rank[p.minPriority]) return `Preliminary priority ${prelim.priority.toLowerCase()}`;
  }
  return null;
}

/** Business size estimated from review volume — shown as an estimate in the UI, never as a fact. */
export function estimateSize(reviews?: number | null): "SMALL" | "MEDIUM" | "LARGE" | "ENTERPRISE" {
  const r = reviews ?? 0;
  if (r >= 2000) return "ENTERPRISE";
  if (r >= 400) return "LARGE";
  if (r >= 60) return "MEDIUM";
  return "SMALL";
}

async function currentStatus(jobId: string) {
  const j = await prisma.discoveryJob.findUnique({ where: { id: jobId }, select: { status: true } });
  return j?.status;
}

export async function runDiscoveryJob(jobId: string) {
  const job = await prisma.discoveryJob.findUnique({ where: { id: jobId } });
  if (!job || (job.status !== "QUEUED" && job.status !== "RUNNING")) return;

  const source = DISCOVERY_SOURCES[job.providers[0] ?? googlePlacesInfo.key] ?? DISCOVERY_SOURCES[googlePlacesInfo.key];
  if (!source.info.isConfigured() || !(await isProviderEnabled(source.info.key))) {
    await prisma.discoveryJob.update({
      where: { id: jobId },
      data: {
        status: "FAILED",
        finishedAt: new Date(),
        lastError: !source.info.isConfigured()
          ? `${source.info.name} is not configured. Add ${source.info.envVars.join(", ")} to the server environment and retry.`
          : `${source.info.name} is disabled in Settings → Data Sources.`,
      },
    });
    return;
  }

  await prisma.discoveryJob.update({ where: { id: jobId }, data: { status: "RUNNING", startedAt: job.startedAt ?? new Date(), lastError: null } });

  const params = discoverySchema.parse(job.params);
  const plan = job.plan as unknown as PlanUnit[];
  const searchCfg = await settings.search();
  const weights = await settings.scoring();
  let created = job.createdCount;

  const savePlan = (extra: Prisma.DiscoveryJobUpdateInput = {}) =>
    prisma.discoveryJob.update({
      where: { id: jobId },
      data: { plan: plan as unknown as Prisma.InputJsonValue, doneUnits: plan.filter((u) => u.status === "done" || u.status === "failed").length, ...extra },
    });

  for (const unit of plan) {
    if (unit.status === "done" || unit.status === "failed") continue;
    unit.status = "running";

    while (unit.pages < MAX_PAGES_PER_UNIT) {
      const status = await currentStatus(jobId);
      if (status !== "RUNNING") {
        unit.status = "pending";
        await savePlan();
        return; // paused or cancelled — state is saved, resume continues from here
      }
      if (created >= job.maxLeads) break;

      let page;
      try {
        page = await source.search(
          {
            industry: unit.industry,
            businessType: unit.businessType,
            keywords: [...params.keywords, ...(searchCfg.industryKeywords[unit.industry] ?? [])],
            country: params.country,
            state: params.state || undefined,
            city: unit.city,
            area: params.area || undefined,
            minRating: params.minRating ?? undefined,
            minHotelStars: params.minHotelStars ?? undefined,
          },
          unit.nextPageToken ?? undefined,
        );
      } catch (err) {
        unit.status = "failed";
        unit.error = (err as Error).message.slice(0, 500);
        await savePlan({ lastError: unit.error });
        // Bad credentials/quota affect every unit — stop the job instead of failing each one.
        if (err instanceof ProviderError && !err.retryable && [400, 401, 403].includes(err.status ?? 0)) {
          await prisma.discoveryJob.update({ where: { id: jobId }, data: { status: "FAILED", finishedAt: new Date() } });
          return;
        }
        break;
      }

      unit.pages++;
      unit.fetched += page.results.length;
      unit.nextPageToken = page.nextPageToken ?? null;
      const counters = { found: page.results.length, created: 0, updated: 0, duplicate: 0, filtered: 0, failed: 0 };

      for (const d of page.results) {
        if (created >= job.maxLeads) break;
        const reason = filterReason(d, params, unit.industry, weights, source.hasRatings, source.hasHotelStars);
        if (reason) {
          counters.filtered++;
          await prisma.discoveryJobResult.create({
            data: { jobId, status: "FILTERED", name: d.name, provider: d.provider, query: page.queryText, sourceUrl: d.sourceUrl, reason },
          });
          continue;
        }
        try {
          const r = await ingestDiscovered(d, { industry: unit.industry, jobId, userId: job.createdById });
          await prisma.discoveryJobResult.create({
            data: {
              jobId,
              businessId: r.businessId,
              status: r.status,
              name: d.name,
              provider: d.provider,
              query: page.queryText,
              sourceUrl: d.sourceUrl,
              reason: r.duplicateReason ? `Matched existing record by ${r.duplicateReason.replace("_", " + ")}` : null,
            },
          });
          if (r.status === "CREATED") {
            created++;
            counters.created++;
            if (searchCfg.autoAnalyzeWebsites || searchCfg.autoEnrichContacts)
              await enqueue("business.enrich", {
                businessId: r.businessId,
                analyze: searchCfg.autoAnalyzeWebsites,
                contacts: searchCfg.autoEnrichContacts,
              });
          } else if (r.status === "UPDATED") counters.updated++;
          else counters.duplicate++;
        } catch (err) {
          counters.failed++;
          await prisma.discoveryJobResult.create({
            data: {
              jobId,
              status: "FAILED",
              name: d.name,
              provider: d.provider,
              query: page.queryText,
              sourceUrl: d.sourceUrl,
              reason: (err as Error).message.slice(0, 500),
              rawData: { ...d, raw: undefined, industry: unit.industry } as unknown as Prisma.InputJsonValue,
            },
          });
        }
      }

      await savePlan({
        foundCount: { increment: counters.found },
        createdCount: { increment: counters.created },
        updatedCount: { increment: counters.updated },
        duplicateCount: { increment: counters.duplicate },
        filteredCount: { increment: counters.filtered },
        failedCount: { increment: counters.failed },
      });
      if (!unit.nextPageToken) break;
      // Google needs a short delay before a nextPageToken becomes valid.
      await new Promise((r) => setTimeout(r, 2000));
    }
    if (unit.status === "running") unit.status = "done";
    await savePlan();
    if (created >= job.maxLeads) break;
  }

  const final = await prisma.discoveryJob.findUnique({ where: { id: jobId } });
  if (final?.status === "RUNNING") {
    const allFailed = plan.length > 0 && plan.every((u) => u.status === "failed");
    await prisma.discoveryJob.update({
      where: { id: jobId },
      data: { status: allFailed ? "FAILED" : "COMPLETED", finishedAt: new Date() },
    });
  }
}

export async function setJobState(jobId: string, action: "pause" | "resume" | "cancel") {
  const job = await prisma.discoveryJob.findUniqueOrThrow({ where: { id: jobId } });
  if (action === "pause") {
    if (job.status !== "RUNNING" && job.status !== "QUEUED") throw new Error("Only queued or running jobs can be paused");
    return prisma.discoveryJob.update({ where: { id: jobId }, data: { status: "PAUSED" } });
  }
  if (action === "cancel") {
    if (["COMPLETED", "CANCELLED"].includes(job.status)) throw new Error("Job has already finished");
    return prisma.discoveryJob.update({ where: { id: jobId }, data: { status: "CANCELLED", finishedAt: new Date() } });
  }
  if (job.status !== "PAUSED" && job.status !== "FAILED") throw new Error("Only paused or failed jobs can be resumed");
  const updated = await prisma.discoveryJob.update({ where: { id: jobId }, data: { status: "QUEUED", finishedAt: null } });
  await enqueue("discovery.run", { jobId }, { maxAttempts: 1 });
  return updated;
}

/** Retry: re-ingest failed records and re-run failed query units. */
export async function retryFailed(jobId: string, userId: string) {
  const job = await prisma.discoveryJob.findUniqueOrThrow({ where: { id: jobId } });
  const failed = await prisma.discoveryJobResult.findMany({ where: { jobId, status: "FAILED", retried: false } });
  let recovered = 0;
  for (const f of failed) {
    const raw = f.rawData as (DiscoveredBusiness & { industry: IndustryKey }) | null;
    if (!raw) continue;
    try {
      const r = await ingestDiscovered(raw, { industry: raw.industry, jobId, userId });
      await prisma.$transaction([
        prisma.discoveryJobResult.update({ where: { id: f.id }, data: { retried: true } }),
        prisma.discoveryJobResult.create({
          data: { jobId, businessId: r.businessId, status: r.status, name: f.name, provider: f.provider, query: f.query, sourceUrl: f.sourceUrl, reason: "Retried" },
        }),
        prisma.discoveryJob.update({
          where: { id: jobId },
          data: { failedCount: { decrement: 1 }, ...(r.status === "CREATED" ? { createdCount: { increment: 1 } } : r.status === "UPDATED" ? { updatedCount: { increment: 1 } } : { duplicateCount: { increment: 1 } }) },
        }),
      ]);
      recovered++;
    } catch (err) {
      await prisma.discoveryJobResult.update({ where: { id: f.id }, data: { reason: `Retry failed: ${(err as Error).message}`.slice(0, 500) } });
    }
  }

  const plan = job.plan as unknown as PlanUnit[];
  const failedUnits = plan.filter((u) => u.status === "failed");
  for (const u of failedUnits) {
    u.status = "pending";
    u.error = null;
  }
  if (failedUnits.length) {
    await prisma.discoveryJob.update({
      where: { id: jobId },
      data: { plan: plan as unknown as Prisma.InputJsonValue, status: "QUEUED", finishedAt: null, lastError: null },
    });
    await enqueue("discovery.run", { jobId }, { maxAttempts: 1 });
  }
  return { recordsRetried: failed.length, recordsRecovered: recovered, unitsRequeued: failedUnits.length };
}
