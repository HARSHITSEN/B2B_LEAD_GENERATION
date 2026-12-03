// Lead CRUD, querying (filters/sort/pagination), status transitions and bulk actions.
import { prisma } from "../db";
import type { Prisma, LeadStatus } from "@/generated/prisma/client";
import { leadCreateSchema, leadUpdateSchema, type LeadCreateInput } from "@/lib/validators";
import { CONTACTED_STATUSES, INDUSTRY_CONFIG, LEAD_STATUS_META, type IndustryKey, type LeadStatusKey } from "@/lib/constants";
import { businessIdentityKey, normalizeName, normalizePhone, normalizeUrl } from "@/lib/normalize";
import { findDuplicate, recomputeScore, addWebsite } from "./business";
import { logActivity } from "./activity";
import { HttpError } from "../errors";

// ─────────────────────────────── Query ───────────────────────────────

export interface LeadQuery {
  q?: string;
  industry?: string;
  status?: string; // comma-separated
  websiteStatus?: string; // comma-separated
  priority?: string;
  city?: string;
  assigned?: string; // employee id | "me" | "unassigned"
  minScore?: number;
  minRating?: number;
  minReviews?: number;
  hasPhone?: boolean;
  hasEmail?: boolean;
  hasDecisionMaker?: boolean;
  followUpDue?: boolean;
  jobId?: string;
  sort?: string; // field:dir
  page?: number;
  pageSize?: number;
}

const SORTS: Record<string, (dir: "asc" | "desc") => Prisma.LeadOrderByWithRelationInput> = {
  score: (d) => ({ score: d }),
  created: (d) => ({ createdAt: d }),
  name: (d) => ({ business: { name: d } }),
  rating: (d) => ({ business: { rating: { sort: d, nulls: "last" } } }),
  reviews: (d) => ({ business: { reviewCount: { sort: d, nulls: "last" } } }),
  followup: (d) => ({ nextFollowUpAt: { sort: d, nulls: "last" } }),
  contacted: (d) => ({ lastContactedAt: { sort: d, nulls: "last" } }),
  city: (d) => ({ business: { city: d } }),
  budget: (d) => ({ estimatedBudget: { sort: d, nulls: "last" } }),
};

export function parseLeadQuery(sp: Record<string, string | string[] | undefined> | URLSearchParams): LeadQuery {
  const get = (k: string) => {
    const v = sp instanceof URLSearchParams ? sp.get(k) : sp[k];
    return (Array.isArray(v) ? v[0] : v) || undefined;
  };
  const num = (k: string) => (get(k) != null && get(k) !== "" ? Number(get(k)) : undefined);
  const bool = (k: string) => (get(k) === "1" || get(k) === "true" ? true : undefined);
  return {
    q: get("q"),
    industry: get("industry"),
    status: get("status"),
    websiteStatus: get("website"),
    priority: get("priority"),
    city: get("city"),
    assigned: get("assigned"),
    minScore: num("minScore"),
    minRating: num("minRating"),
    minReviews: num("minReviews"),
    hasPhone: bool("hasPhone"),
    hasEmail: bool("hasEmail"),
    hasDecisionMaker: bool("hasDM"),
    followUpDue: bool("due"),
    jobId: get("jobId"),
    sort: get("sort"),
    page: num("page"),
    pageSize: num("pageSize"),
  };
}

export function buildLeadWhere(q: LeadQuery, userEmployeeId?: string | null): Prisma.LeadWhereInput {
  const and: Prisma.LeadWhereInput[] = [{ deletedAt: null }, { business: { deletedAt: null } }];
  if (q.q) {
    const term = q.q.trim();
    const digits = term.replace(/\D/g, "");
    const or: Prisma.LeadWhereInput[] = [
      { business: { name: { contains: term, mode: "insensitive" } } },
      { business: { city: { contains: term, mode: "insensitive" } } },
      { business: { email: { contains: term, mode: "insensitive" } } },
      { business: { websiteUrl: { contains: term, mode: "insensitive" } } },
      { business: { category: { contains: term, mode: "insensitive" } } },
      { business: { contacts: { some: { name: { contains: term, mode: "insensitive" } } } } },
      { business: { contacts: { some: { email: { contains: term, mode: "insensitive" } } } } },
    ];
    const ind = Object.values(INDUSTRY_CONFIG).find((i) => i.label.toLowerCase().includes(term.toLowerCase()) || i.plural.toLowerCase().includes(term.toLowerCase()));
    if (ind) or.push({ business: { industry: ind.key } });
    if (digits.length >= 4) {
      or.push({ business: { normalizedPhone: { contains: digits } } });
      or.push({ business: { contacts: { some: { normalizedPhone: { contains: digits } } } } });
    }
    const num = term.match(/^TRV-?0*(\d+)$/i);
    if (num) or.push({ number: Number(num[1]) });
    and.push({ OR: or });
  }
  if (q.industry) and.push({ business: { industry: q.industry as IndustryKey } });
  if (q.status) and.push({ status: { in: q.status.split(",") as LeadStatus[] } });
  if (q.websiteStatus) and.push({ business: { websiteStatus: { in: q.websiteStatus.split(",") as never } } });
  if (q.priority) and.push({ priority: { in: q.priority.split(",") as never } });
  if (q.city) and.push({ business: { city: { equals: q.city, mode: "insensitive" } } });
  if (q.assigned === "unassigned") and.push({ assignedEmployeeId: null });
  else if (q.assigned === "me") and.push({ assignedEmployeeId: userEmployeeId ?? "__none__" });
  else if (q.assigned) and.push({ assignedEmployeeId: q.assigned });
  if (q.minScore != null && !Number.isNaN(q.minScore)) and.push({ score: { gte: q.minScore } });
  if (q.minRating != null && !Number.isNaN(q.minRating)) and.push({ business: { rating: { gte: q.minRating } } });
  if (q.minReviews != null && !Number.isNaN(q.minReviews)) and.push({ business: { reviewCount: { gte: q.minReviews } } });
  if (q.hasPhone) and.push({ OR: [{ business: { normalizedPhone: { not: null } } }, { business: { contacts: { some: { normalizedPhone: { not: null } } } } }] });
  if (q.hasEmail) and.push({ OR: [{ business: { email: { not: null } } }, { business: { contacts: { some: { email: { not: null } } } } }] });
  if (q.hasDecisionMaker) and.push({ business: { contacts: { some: { role: "DECISION_MAKER", name: { not: null } } } } });
  if (q.followUpDue) and.push({ nextFollowUpAt: { lte: endOfToday() } }, { status: { notIn: ["CONVERTED", "LOST", "DO_NOT_CONTACT", "NOT_INTERESTED"] } });
  if (q.jobId) and.push({ business: { sources: { some: { jobId: q.jobId } } } });
  return { AND: and };
}

export function endOfToday() {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d;
}

export const leadListInclude = {
  business: {
    select: {
      id: true,
      name: true,
      industry: true,
      category: true,
      city: true,
      state: true,
      phone: true,
      normalizedPhone: true,
      email: true,
      websiteUrl: true,
      websiteStatus: true,
      rating: true,
      reviewCount: true,
      contacts: {
        where: { role: "DECISION_MAKER" as const, name: { not: null } },
        select: { name: true, designation: true },
        take: 1,
      },
    },
  },
  assignedEmployee: { select: { id: true, name: true } },
} satisfies Prisma.LeadInclude;

export async function listLeads(q: LeadQuery, userEmployeeId?: string | null) {
  const where = buildLeadWhere(q, userEmployeeId);
  const pageSize = Math.min(Math.max(q.pageSize ?? 25, 5), 200);
  const page = Math.max(q.page ?? 1, 1);
  const [field, dir] = (q.sort ?? "score:desc").split(":");
  const orderBy = (SORTS[field] ?? SORTS.score)(dir === "asc" ? "asc" : "desc");
  const [total, rows] = await prisma.$transaction([
    prisma.lead.count({ where }),
    prisma.lead.findMany({ where, include: leadListInclude, orderBy: [orderBy, { id: "asc" }], skip: (page - 1) * pageSize, take: pageSize }),
  ]);
  return { total, page, pageSize, rows };
}
export type LeadListRow = Awaited<ReturnType<typeof listLeads>>["rows"][number];

// ─────────────────────────────── Create / update ───────────────────────────────

export async function createLead(
  raw: LeadCreateInput,
  userId: string,
  opts: { allowDuplicate?: boolean; activity?: { type: "LEAD_CREATED" | "IMPORTED"; title: string } } = {},
) {
  const input = leadCreateSchema.parse(raw);
  const phone = normalizePhone(input.phone);
  if (!opts.allowDuplicate) {
    const dup = await findDuplicate({ phone: input.phone, name: input.name, city: input.city, pincode: input.pincode });
    if (dup) {
      const lead = await prisma.lead.findUnique({ where: { businessId: dup.businessId }, select: { id: true } });
      throw new HttpError(409, "A matching business already exists", { leadId: lead?.id, reason: dup.reason });
    }
  }
  const website = normalizeUrl(input.websiteUrl);
  const lead = await prisma.$transaction(async (tx) => {
    const business = await tx.business.create({
      data: {
        name: input.name,
        normalizedName: normalizeName(input.name),
        identityKey: businessIdentityKey(input.name, input.city, input.pincode),
        industry: input.industry,
        category: input.category,
        address: input.address,
        area: input.area,
        city: input.city,
        state: input.state,
        country: input.country,
        pincode: input.pincode,
        googleMapsUrl: input.googleMapsUrl,
        rating: input.rating,
        reviewCount: input.reviewCount,
        businessSize: input.businessSize,
        phone: input.phone,
        normalizedPhone: phone,
        email: input.email,
        websiteUrl: website,
      },
    });
    const source = input.leadSource ?? "manual";
    await tx.businessSource.create({
      data: { businessId: business.id, provider: source, sourceUrl: input.sourceUrl ?? "manual-entry" },
    });
    if (website) await addWebsite(tx, business.id, website, source, input.sourceUrl, "VERIFIED");
    if (phone)
      await tx.businessContact.create({
        data: { businessId: business.id, role: "BUSINESS_RECEPTION", designation: "Business line", phone: input.phone, normalizedPhone: phone, source, sourceUrl: input.sourceUrl, isPrimary: true, emailVerification: "UNAVAILABLE", confidence: 80 },
      });
    if (input.contactName || input.contactPhone || input.contactEmail) {
      const cp = normalizePhone(input.contactPhone);
      await tx.businessContact.create({
        data: {
          businessId: business.id,
          role: "DECISION_MAKER",
          name: input.contactName,
          designation: input.contactDesignation,
          phone: input.contactPhone,
          normalizedPhone: cp,
          isBusinessLine: false,
          phoneVerification: cp ? "UNVERIFIED" : "UNAVAILABLE",
          email: input.contactEmail,
          emailVerification: input.contactEmail ? "UNVERIFIED" : "UNAVAILABLE",
          source,
          sourceUrl: input.sourceUrl,
          confidence: 70,
        },
      });
    }
    const lead = await tx.lead.create({
      data: {
        businessId: business.id,
        status: input.status,
        priority: input.priority,
        estimatedBudget: input.estimatedBudget ?? INDUSTRY_CONFIG[input.industry].defaultBudget,
        interestedServices: input.interestedServices,
        assignedEmployeeId: input.assignedEmployeeId,
        nextFollowUpAt: input.nextFollowUpAt,
        leadSource: source,
        sourceUrl: input.sourceUrl,
      },
    });
    await logActivity(tx, { leadId: lead.id, type: opts.activity?.type ?? "LEAD_CREATED", title: opts.activity?.title ?? "Lead created manually", userId });
    if (input.notes) await tx.note.create({ data: { leadId: lead.id, content: input.notes, userId } });
    return lead;
  });
  await recomputeScore(lead.businessId);
  return lead;
}

export async function updateLead(id: string, raw: unknown, userId: string) {
  const input = leadUpdateSchema.parse(raw);
  const lead = await prisma.lead.findFirst({ where: { id, deletedAt: null }, include: { business: true } });
  if (!lead) throw new HttpError(404, "Lead not found");
  const b = lead.business;
  const businessData: Prisma.BusinessUpdateInput = {};
  const set = <K extends keyof typeof input>(k: K, target: string = k as string) => {
    if (input[k] !== undefined) (businessData as Record<string, unknown>)[target] = input[k];
  };
  for (const k of ["name", "industry", "category", "address", "area", "city", "state", "country", "pincode", "googleMapsUrl", "rating", "reviewCount", "businessSize", "email", "websiteStatus"] as const) set(k);
  if (input.phone !== undefined) {
    businessData.phone = input.phone;
    businessData.normalizedPhone = normalizePhone(input.phone);
  }
  if (input.websiteUrl !== undefined) businessData.websiteUrl = normalizeUrl(input.websiteUrl);
  if (input.name || input.city !== undefined || input.pincode !== undefined) {
    const name = input.name ?? b.name;
    businessData.normalizedName = normalizeName(name);
    businessData.identityKey = businessIdentityKey(name, input.city ?? b.city, input.pincode !== undefined ? input.pincode : b.pincode);
  }

  const leadData: Prisma.LeadUpdateInput = {};
  if (input.priority) leadData.priority = input.priority;
  if (input.estimatedBudget !== undefined) leadData.estimatedBudget = input.estimatedBudget;
  if (input.interestedServices) leadData.interestedServices = input.interestedServices;
  if (input.assignedEmployeeId !== undefined)
    leadData.assignedEmployee = input.assignedEmployeeId ? { connect: { id: input.assignedEmployeeId } } : { disconnect: true };
  if (input.nextFollowUpAt !== undefined) leadData.nextFollowUpAt = input.nextFollowUpAt;
  if (input.leadSource !== undefined) leadData.leadSource = input.leadSource;
  if (input.sourceUrl !== undefined) leadData.sourceUrl = input.sourceUrl;
  if (input.lostReason !== undefined) leadData.lostReason = input.lostReason;

  await prisma.$transaction(async (tx) => {
    if (Object.keys(businessData).length) await tx.business.update({ where: { id: b.id }, data: businessData });
    if (input.websiteUrl) await addWebsite(tx, b.id, normalizeUrl(input.websiteUrl)!, "manual", null, "VERIFIED");
    if (input.websiteStatus && input.websiteStatus !== b.websiteStatus) {
      await tx.websiteAnalysis.create({
        data: {
          businessId: b.id,
          url: normalizeUrl(input.websiteUrl ?? b.websiteUrl),
          status: input.websiteStatus,
          exists: input.websiteStatus === "NO_WEBSITE" ? "NO" : input.websiteStatus === "UNKNOWN" ? "UNKNOWN" : "YES",
          isManual: true,
          notes: "Manually set while editing the lead",
        },
      });
    }
    if (Object.keys(leadData).length) await tx.lead.update({ where: { id }, data: leadData });
    if (input.assignedEmployeeId !== undefined && input.assignedEmployeeId !== lead.assignedEmployeeId) {
      const emp = input.assignedEmployeeId ? await tx.employee.findUnique({ where: { id: input.assignedEmployeeId } }) : null;
      await logActivity(tx, { leadId: id, type: "ASSIGNED", title: emp ? `Assigned to ${emp.name}` : "Unassigned", userId });
    }
    await logActivity(tx, { leadId: id, type: "LEAD_UPDATED", title: "Lead details updated", userId, metadata: { fields: [...Object.keys(businessData), ...Object.keys(leadData)] } });
  });
  if (input.status && input.status !== lead.status) await changeStatus(id, input.status, userId);
  await recomputeScore(b.id);
  return prisma.lead.findUniqueOrThrow({ where: { id } });
}

// ─────────────────────────────── Status ───────────────────────────────

const STATUS_ACTIVITY: Partial<Record<LeadStatusKey, Prisma.ActivityCreateInput["type"]>> = {
  VERIFIED: "LEAD_VERIFIED",
  CONTACTED: "CONTACTED",
  INTERESTED: "INTERESTED",
  MEETING_SCHEDULED: "MEETING_SCHEDULED",
  PROPOSAL_SENT: "PROPOSAL_SENT",
  CONVERTED: "CONVERTED",
  LOST: "LOST",
  DO_NOT_CONTACT: "DO_NOT_CONTACT",
};

export async function changeStatus(id: string, status: LeadStatusKey, userId: string | null, reason?: string | null) {
  const lead = await prisma.lead.findFirst({ where: { id, deletedAt: null } });
  if (!lead) throw new HttpError(404, "Lead not found");
  if (lead.status === status) return lead;
  if (lead.doNotContact && status !== "DO_NOT_CONTACT" && CONTACTED_STATUSES.includes(status))
    throw new HttpError(409, "This lead is marked Do Not Contact. Remove the opt-out before contacting.");

  const now = new Date();
  const data: Prisma.LeadUpdateInput = { status };
  const isContact = CONTACTED_STATUSES.includes(status) && !["LOST", "NOT_INTERESTED"].includes(status);
  if (status === "VERIFIED" || (!lead.verifiedAt && isContact)) data.verifiedAt = lead.verifiedAt ?? now;
  if (isContact) {
    data.lastContactedAt = now;
    if (!lead.firstContactedAt) data.firstContactedAt = now;
  }
  if (status === "CONVERTED") data.convertedAt = now;
  if (status === "LOST") {
    data.lostAt = now;
    if (reason) data.lostReason = reason;
  }
  if (status === "DO_NOT_CONTACT") {
    data.doNotContact = true;
    data.doNotContactReason = reason ?? "Opted out";
    data.nextFollowUpAt = null;
  } else if (lead.doNotContact) {
    data.doNotContact = false;
    data.doNotContactReason = null;
  }

  return prisma.$transaction(async (tx) => {
    const updated = await tx.lead.update({ where: { id }, data });
    if (isContact && !lead.firstContactedAt)
      await logActivity(tx, { leadId: id, type: "FIRST_CONTACT", title: "First contact made", userId });
    await logActivity(tx, {
      leadId: id,
      type: STATUS_ACTIVITY[status] ?? "STATUS_CHANGED",
      title: `Status: ${LEAD_STATUS_META[lead.status].label} → ${LEAD_STATUS_META[status].label}`,
      description: reason ?? null,
      userId,
      metadata: { from: lead.status, to: status },
    });
    if (status === "DO_NOT_CONTACT") {
      // Opt-out: cancel any pending follow-ups so nobody reaches out again.
      await tx.followUp.updateMany({ where: { leadId: id, status: "PENDING" }, data: { status: "CANCELLED", summary: "Cancelled — lead opted out (Do Not Contact)" } });
    }
    return updated;
  });
}

// ─────────────────────────────── Delete / bulk ───────────────────────────────

export async function softDeleteLeads(ids: string[], _userId: string) {
  const now = new Date();
  const leads = await prisma.lead.findMany({ where: { id: { in: ids }, deletedAt: null }, select: { id: true, businessId: true } });
  await prisma.$transaction([
    prisma.lead.updateMany({ where: { id: { in: leads.map((l) => l.id) } }, data: { deletedAt: now } }),
    prisma.business.updateMany({ where: { id: { in: leads.map((l) => l.businessId) } }, data: { deletedAt: now } }),
  ]);
  return leads.length;
}

export async function restoreLead(id: string) {
  const lead = await prisma.lead.findUniqueOrThrow({ where: { id } });
  await prisma.$transaction([
    prisma.lead.update({ where: { id }, data: { deletedAt: null } }),
    prisma.business.update({ where: { id: lead.businessId }, data: { deletedAt: null } }),
  ]);
}

export async function bulkAssign(ids: string[], employeeId: string | null, userId: string) {
  const emp = employeeId ? await prisma.employee.findUnique({ where: { id: employeeId } }) : null;
  if (employeeId && !emp) throw new HttpError(404, "Employee not found");
  await prisma.$transaction([
    prisma.lead.updateMany({ where: { id: { in: ids }, deletedAt: null }, data: { assignedEmployeeId: employeeId } }),
    prisma.activity.createMany({
      data: ids.map((leadId) => ({ leadId, type: "ASSIGNED" as const, title: emp ? `Assigned to ${emp.name}` : "Unassigned", userId })),
    }),
  ]);
  return ids.length;
}

export async function bulkStatus(ids: string[], status: LeadStatusKey, userId: string) {
  let ok = 0;
  const errors: string[] = [];
  for (const id of ids) {
    try {
      await changeStatus(id, status, userId);
      ok++;
    } catch (e) {
      errors.push((e as Error).message);
    }
  }
  return { updated: ok, skipped: ids.length - ok, errors: [...new Set(errors)] };
}

// ─────────────────────────────── Detail ───────────────────────────────

export async function getLeadDetail(id: string) {
  return prisma.lead.findFirst({
    where: { id, deletedAt: null },
    include: {
      business: {
        include: {
          contacts: { orderBy: [{ isPrimary: "desc" }, { role: "asc" }, { confidence: "desc" }] },
          sources: { orderBy: { discoveredAt: "desc" }, select: { id: true, provider: true, sourceUrl: true, discoveredAt: true, externalId: true, jobId: true } },
          websites: { orderBy: { createdAt: "asc" } },
          analyses: { orderBy: { checkedAt: "desc" }, take: 10 },
        },
      },
      assignedEmployee: true,
      followUps: { orderBy: { scheduledAt: "desc" }, include: { assignedEmployee: { select: { id: true, name: true } }, createdBy: { select: { name: true } } } },
      activities: { orderBy: { createdAt: "desc" }, take: 200, include: { user: { select: { name: true } } } },
      notes: { orderBy: { createdAt: "desc" }, include: { user: { select: { name: true } } } },
      meetings: { orderBy: { scheduledAt: "desc" }, include: { assignedEmployee: { select: { id: true, name: true } } } },
      opportunities: { orderBy: { createdAt: "desc" } },
      proposals: { orderBy: { createdAt: "desc" } },
    },
  });
}
export type LeadDetail = NonNullable<Awaited<ReturnType<typeof getLeadDetail>>>;
