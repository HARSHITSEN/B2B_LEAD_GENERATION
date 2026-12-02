// Dashboard & report analytics — every figure is computed live from the database.
import { prisma } from "../db";
import { Prisma } from "@/generated/prisma/client";
import { CONTACTED_STATUSES, INDUSTRY_CONFIG, OPEN_PIPELINE_STATUSES, type IndustryKey, type LeadStatusKey } from "@/lib/constants";
import { endOfToday } from "./leads";

const activeLead = { deletedAt: null, business: { deletedAt: null } } satisfies Prisma.LeadWhereInput;

export async function dashboardStats() {
  const byStatus = await prisma.lead.groupBy({ by: ["status"], where: activeLead, _count: true });
  const s = (keys: LeadStatusKey[]) => byStatus.filter((r) => keys.includes(r.status as LeadStatusKey)).reduce((a, r) => a + r._count, 0);
  const byWebsite = await prisma.business.groupBy({ by: ["websiteStatus"], where: { deletedAt: null, lead: { deletedAt: null } }, _count: true });
  const w = (k: string) => byWebsite.find((r) => r.websiteStatus === k)?._count ?? 0;

  const [total, verified, decisionMakers, followUpsDue, meetingsScheduled, pipeline] = await Promise.all([
    prisma.lead.count({ where: activeLead }),
    prisma.lead.count({ where: { ...activeLead, verifiedAt: { not: null } } }),
    prisma.business.count({ where: { deletedAt: null, lead: { deletedAt: null }, contacts: { some: { role: "DECISION_MAKER", name: { not: null } } } } }),
    prisma.followUp.count({ where: { status: "PENDING", scheduledAt: { lte: endOfToday() }, lead: { deletedAt: null } } }),
    prisma.meeting.count({ where: { status: "SCHEDULED", scheduledAt: { gte: new Date() }, lead: { deletedAt: null } } }),
    pipelineValue(),
  ]);

  return {
    totalBusinesses: total,
    verifiedLeads: verified,
    noWebsite: w("NO_WEBSITE"),
    outdatedWebsite: w("NEEDS_IMPROVEMENT") + w("WEBSITE_UNAVAILABLE"),
    existingWebsite: w("GOOD_WEBSITE") + w("NEEDS_IMPROVEMENT") + w("WEBSITE_UNAVAILABLE"),
    websiteUnknown: w("UNKNOWN"),
    decisionMakers,
    notContacted: s(["NEW_LEAD", "VERIFIED", "NOT_CONTACTED"]),
    contacted: s(CONTACTED_STATUSES),
    interested: s(["INTERESTED"]),
    followUpsDue,
    meetingsScheduled,
    converted: s(["CONVERTED"]),
    lost: s(["LOST", "NOT_INTERESTED"]),
    doNotContact: s(["DO_NOT_CONTACT"]),
    pipelineValue: pipeline.total,
    pipelineLeads: pipeline.leads,
  };
}

/**
 * Pipeline value = for each open-pipeline lead, the sum of its open opportunities
 * (quoted amount, else estimated budget); leads without opportunities count their estimated budget.
 */
export async function pipelineValue(): Promise<{ total: number; leads: number }> {
  const statuses = Prisma.join(OPEN_PIPELINE_STATUSES.map((st) => Prisma.sql`${st}::"LeadStatus"`));
  const rows = await prisma.$queryRaw<{ total: bigint | null; leads: bigint }[]>`
    SELECT COALESCE(SUM(v), 0)::bigint AS total, COUNT(*)::bigint AS leads FROM (
      SELECT l.id,
        COALESCE(
          (SELECT SUM(COALESCE(o."quotedAmount", o."estimatedBudget", 0)) FROM project_opportunities o
             WHERE o."leadId" = l.id AND o.status NOT IN ('WON','LOST')),
          l."estimatedBudget", 0) AS v
      FROM leads l JOIN businesses b ON b.id = l."businessId"
      WHERE l."deletedAt" IS NULL AND b."deletedAt" IS NULL AND l.status IN (${statuses})
    ) t`;
  return { total: Number(rows[0]?.total ?? 0), leads: Number(rows[0]?.leads ?? 0) };
}

export async function leadsOverTime(days = 30) {
  const rows = await prisma.$queryRaw<{ day: Date; count: bigint }[]>`
    SELECT date_trunc('day', l."createdAt") AS day, COUNT(*)::bigint AS count
    FROM leads l JOIN businesses b ON b.id = l."businessId"
    WHERE l."deletedAt" IS NULL AND b."deletedAt" IS NULL AND l."createdAt" >= now() - (${days} || ' days')::interval
    GROUP BY 1 ORDER BY 1`;
  const map = new Map(rows.map((r) => [r.day.toISOString().slice(0, 10), Number(r.count)]));
  const out: { date: string; leads: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() - i);
    const key = d.toISOString().slice(0, 10);
    out.push({ date: key, leads: map.get(key) ?? 0 });
  }
  return out;
}

export async function leadsByIndustry() {
  const rows = await prisma.business.groupBy({ by: ["industry"], where: { deletedAt: null, lead: { deletedAt: null } }, _count: true });
  return rows
    .map((r) => ({ key: r.industry, label: INDUSTRY_CONFIG[r.industry as IndustryKey].plural, count: r._count }))
    .sort((a, b) => b.count - a.count);
}

export async function leadsByCity(limit = 10) {
  const rows = await prisma.$queryRaw<{ city: string; count: bigint }[]>`
    SELECT initcap(lower(trim(b.city))) AS city, COUNT(*)::bigint AS count
    FROM businesses b JOIN leads l ON l."businessId" = b.id
    WHERE b."deletedAt" IS NULL AND l."deletedAt" IS NULL AND b.city IS NOT NULL AND trim(b.city) <> ''
    GROUP BY 1 ORDER BY 2 DESC LIMIT ${limit}`;
  return rows.map((r) => ({ city: r.city, count: Number(r.count) }));
}

export async function websiteDistribution() {
  const rows = await prisma.business.groupBy({ by: ["websiteStatus"], where: { deletedAt: null, lead: { deletedAt: null } }, _count: true });
  const order = ["NO_WEBSITE", "WEBSITE_UNAVAILABLE", "NEEDS_IMPROVEMENT", "GOOD_WEBSITE", "UNKNOWN"] as const;
  return order.map((k) => ({ key: k, count: rows.find((r) => r.websiteStatus === k)?._count ?? 0 }));
}

/** Funnel: a lead counts at a stage if its current status is at/after it, or its history shows it got there. */
export async function conversionFunnel() {
  const stages: { label: string; statuses: LeadStatusKey[]; activity: string[] }[] = [
    { label: "Discovered", statuses: [], activity: [] },
    { label: "Contacted", statuses: CONTACTED_STATUSES, activity: ["FIRST_CONTACT", "CONTACTED", "FOLLOW_UP_COMPLETED"] },
    { label: "Interested", statuses: ["INTERESTED", "MEETING_SCHEDULED", "PROPOSAL_SENT", "NEGOTIATION", "CONVERTED"], activity: ["INTERESTED"] },
    { label: "Meeting", statuses: ["MEETING_SCHEDULED", "PROPOSAL_SENT", "NEGOTIATION", "CONVERTED"], activity: ["MEETING_SCHEDULED"] },
    { label: "Proposal", statuses: ["PROPOSAL_SENT", "NEGOTIATION", "CONVERTED"], activity: ["PROPOSAL_SENT"] },
    { label: "Converted", statuses: ["CONVERTED"], activity: ["CONVERTED"] },
  ];
  const out: { stage: string; count: number }[] = [];
  for (const st of stages) {
    if (!st.statuses.length) {
      out.push({ stage: st.label, count: await prisma.lead.count({ where: activeLead }) });
      continue;
    }
    const count = await prisma.lead.count({
      where: {
        ...activeLead,
        OR: [{ status: { in: st.statuses } }, { activities: { some: { type: { in: st.activity as never } } } }],
      },
    });
    out.push({ stage: st.label, count });
  }
  return out;
}

/** Follow-up outcomes per week (by scheduled date) for the last N weeks. */
export async function followUpPerformance(weeks = 8) {
  const rows = await prisma.$queryRaw<{ week: Date; completed: bigint; closed: bigint; overdue: bigint; upcoming: bigint }[]>`
    SELECT date_trunc('week', f."scheduledAt") AS week,
      COUNT(*) FILTER (WHERE f.status = 'COMPLETED')::bigint AS completed,
      COUNT(*) FILTER (WHERE f.status IN ('RESCHEDULED','CANCELLED'))::bigint AS closed,
      COUNT(*) FILTER (WHERE f.status = 'PENDING' AND f."scheduledAt" < date_trunc('day', now()))::bigint AS overdue,
      COUNT(*) FILTER (WHERE f.status = 'PENDING' AND f."scheduledAt" >= date_trunc('day', now()))::bigint AS upcoming
    FROM follow_ups f JOIN leads l ON l.id = f."leadId"
    WHERE l."deletedAt" IS NULL AND f."scheduledAt" >= date_trunc('week', now()) - (${weeks - 1} || ' weeks')::interval
      AND f."scheduledAt" < date_trunc('week', now()) + interval '1 week'
    GROUP BY 1 ORDER BY 1`;
  const map = new Map(rows.map((r) => [r.week.toISOString().slice(0, 10), r]));
  const out: { week: string; completed: number; rescheduledOrCancelled: number; overdue: number; upcoming: number }[] = [];
  const monday = new Date();
  monday.setUTCHours(0, 0, 0, 0);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  for (let i = weeks - 1; i >= 0; i--) {
    const d = new Date(monday);
    d.setUTCDate(d.getUTCDate() - i * 7);
    const key = d.toISOString().slice(0, 10);
    const r = map.get(key);
    out.push({
      week: key,
      completed: Number(r?.completed ?? 0),
      rescheduledOrCancelled: Number(r?.closed ?? 0),
      overdue: Number(r?.overdue ?? 0),
      upcoming: Number(r?.upcoming ?? 0),
    });
  }
  return out;
}

export async function pipelineByStage() {
  const stages: LeadStatusKey[] = ["INTERESTED", "MEETING_SCHEDULED", "PROPOSAL_SENT", "NEGOTIATION", "FOLLOW_UP_REQUIRED", "CONVERTED"];
  const rows = await prisma.$queryRaw<{ status: string; leads: bigint; value: bigint | null }[]>`
    SELECT l.status::text AS status, COUNT(*)::bigint AS leads,
      SUM(COALESCE(
        CASE WHEN l.status = 'CONVERTED'
          THEN (SELECT SUM(COALESCE(o."finalDealAmount", o."quotedAmount", o."estimatedBudget", 0)) FROM project_opportunities o WHERE o."leadId" = l.id AND o.status = 'WON')
          ELSE (SELECT SUM(COALESCE(o."quotedAmount", o."estimatedBudget", 0)) FROM project_opportunities o WHERE o."leadId" = l.id AND o.status NOT IN ('WON','LOST'))
        END, l."estimatedBudget", 0))::bigint AS value
    FROM leads l JOIN businesses b ON b.id = l."businessId"
    WHERE l."deletedAt" IS NULL AND b."deletedAt" IS NULL
    GROUP BY 1`;
  return stages.map((st) => {
    const r = rows.find((x) => x.status === st);
    return { status: st, leads: Number(r?.leads ?? 0), value: Number(r?.value ?? 0) };
  });
}

export async function employeePerformance() {
  const employees = await prisma.employee.findMany({ where: { isActive: true }, orderBy: { name: "asc" } });
  const [assigned, converted, fuDone, fuPending, won] = await Promise.all([
    prisma.lead.groupBy({ by: ["assignedEmployeeId"], where: activeLead, _count: true }),
    prisma.lead.groupBy({ by: ["assignedEmployeeId"], where: { ...activeLead, status: "CONVERTED" }, _count: true }),
    prisma.followUp.groupBy({ by: ["assignedEmployeeId"], where: { status: "COMPLETED", lead: { deletedAt: null } }, _count: true }),
    prisma.followUp.groupBy({ by: ["assignedEmployeeId"], where: { status: "PENDING", scheduledAt: { lt: new Date() }, lead: { deletedAt: null } }, _count: true }),
    prisma.$queryRaw<{ emp: string | null; total: bigint }[]>`
      SELECT l."assignedEmployeeId" AS emp, SUM(COALESCE(o."finalDealAmount", o."quotedAmount", 0))::bigint AS total
      FROM project_opportunities o JOIN leads l ON l.id = o."leadId"
      WHERE o.status = 'WON' AND l."deletedAt" IS NULL GROUP BY 1`,
  ]);
  const get = (arr: { assignedEmployeeId: string | null; _count: number }[], id: string) => arr.find((a) => a.assignedEmployeeId === id)?._count ?? 0;
  return employees.map((e) => ({
    id: e.id,
    name: e.name,
    designation: e.designation,
    assigned: get(assigned, e.id),
    converted: get(converted, e.id),
    followUpsCompleted: get(fuDone, e.id),
    followUpsOverdue: get(fuPending, e.id),
    revenue: Number(won.find((w) => w.emp === e.id)?.total ?? 0),
  }));
}

export async function revenueSummary() {
  const rows = await prisma.$queryRaw<{ won: bigint | null; deals: bigint }[]>`
    SELECT SUM(COALESCE(o."finalDealAmount", o."quotedAmount", 0))::bigint AS won, COUNT(*)::bigint AS deals
    FROM project_opportunities o JOIN leads l ON l.id = o."leadId"
    WHERE o.status = 'WON' AND l."deletedAt" IS NULL`;
  const byService = await prisma.$queryRaw<{ service: string; count: bigint; value: bigint | null }[]>`
    SELECT o."serviceType"::text AS service, COUNT(*)::bigint AS count, SUM(COALESCE(o."finalDealAmount", o."quotedAmount", o."estimatedBudget", 0))::bigint AS value
    FROM project_opportunities o JOIN leads l ON l.id = o."leadId"
    WHERE l."deletedAt" IS NULL GROUP BY 1 ORDER BY 3 DESC NULLS LAST`;
  return {
    wonValue: Number(rows[0]?.won ?? 0),
    wonDeals: Number(rows[0]?.deals ?? 0),
    byService: byService.map((r) => ({ service: r.service, count: Number(r.count), value: Number(r.value ?? 0) })),
  };
}
