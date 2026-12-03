// Follow-ups: every record is kept forever. Completing one never edits the plan — it records the
// outcome on that row and (optionally) creates a NEW linked follow-up for the next step.
import { prisma } from "../db";
import type { Prisma } from "@/generated/prisma/client";
import { followUpCompleteSchema, followUpCreateSchema } from "@/lib/validators";
import { FOLLOW_UP_CHANNEL_LABELS } from "@/lib/constants";
import { logActivity } from "./activity";
import { changeStatus, endOfToday } from "./leads";
import { HttpError } from "../errors";

export async function createFollowUp(raw: unknown, userId: string, previousId?: string) {
  const input = followUpCreateSchema.parse(raw);
  const lead = await prisma.lead.findFirst({ where: { id: input.leadId, deletedAt: null } });
  if (!lead) throw new HttpError(404, "Lead not found");
  if (lead.doNotContact) throw new HttpError(409, "This lead is marked Do Not Contact — follow-ups cannot be scheduled.");
  return prisma.$transaction(async (tx) => {
    const fu = await tx.followUp.create({
      data: {
        leadId: input.leadId,
        scheduledAt: input.scheduledAt,
        contactPerson: input.contactPerson,
        channel: input.channel,
        summary: input.summary,
        assignedEmployeeId: input.assignedEmployeeId ?? lead.assignedEmployeeId,
        createdById: userId,
        previousId: previousId ?? null,
      },
    });
    await syncNextFollowUp(tx, input.leadId);
    await logActivity(tx, {
      leadId: input.leadId,
      type: "FOLLOW_UP_SCHEDULED",
      title: `Follow-up scheduled (${FOLLOW_UP_CHANNEL_LABELS[input.channel]})`,
      description: input.summary,
      userId,
      metadata: { followUpId: fu.id, scheduledAt: input.scheduledAt.toISOString() },
    });
    return fu;
  });
}

export async function completeFollowUp(id: string, raw: unknown, userId: string) {
  const input = followUpCompleteSchema.parse(raw);
  const fu = await prisma.followUp.findUnique({ where: { id }, include: { lead: true } });
  if (!fu) throw new HttpError(404, "Follow-up not found");
  if (fu.status !== "PENDING") throw new HttpError(409, "This follow-up has already been closed. Schedule a new one instead.");
  if (input.next && fu.lead.doNotContact) throw new HttpError(409, "Lead is marked Do Not Contact — cannot schedule another follow-up.");

  await prisma.$transaction(async (tx) => {
    await tx.followUp.update({
      where: { id },
      data: {
        status: input.status,
        summary: input.summary ?? fu.summary,
        clientResponse: input.clientResponse,
        nextFollowUpAt: input.next?.scheduledAt ?? null,
        completedAt: new Date(),
      },
    });
    if (input.status === "COMPLETED") {
      await tx.lead.update({ where: { id: fu.leadId }, data: { lastContactedAt: new Date(), firstContactedAt: fu.lead.firstContactedAt ?? new Date() } });
      if (!fu.lead.firstContactedAt)
        await logActivity(tx, { leadId: fu.leadId, type: "FIRST_CONTACT", title: `First contact made (${FOLLOW_UP_CHANNEL_LABELS[fu.channel]})`, userId });
      await logActivity(tx, {
        leadId: fu.leadId,
        type: "FOLLOW_UP_COMPLETED",
        title: `Follow-up completed (${FOLLOW_UP_CHANNEL_LABELS[fu.channel]})`,
        description: [input.summary, input.clientResponse && `Client response: ${input.clientResponse}`].filter(Boolean).join("\n") || null,
        userId,
        metadata: { followUpId: id },
      });
    } else {
      await logActivity(tx, { leadId: fu.leadId, type: "STATUS_CHANGED", title: `Follow-up ${input.status.toLowerCase()}`, description: input.summary, userId, metadata: { followUpId: id } });
    }
  });

  if (input.next) {
    await createFollowUp(
      {
        leadId: fu.leadId,
        scheduledAt: input.next.scheduledAt,
        channel: input.next.channel,
        contactPerson: input.next.contactPerson ?? fu.contactPerson,
        summary: input.next.summary,
        assignedEmployeeId: fu.assignedEmployeeId,
      },
      userId,
      id,
    );
  } else {
    await syncNextFollowUp(prisma, fu.leadId);
  }
  if (input.leadStatus && input.leadStatus !== fu.lead.status) await changeStatus(fu.leadId, input.leadStatus, userId);
}

/** Keep lead.nextFollowUpAt equal to the earliest pending follow-up. */
export async function syncNextFollowUp(tx: Prisma.TransactionClient | typeof prisma, leadId: string) {
  const next = await tx.followUp.findFirst({ where: { leadId, status: "PENDING" }, orderBy: { scheduledAt: "asc" } });
  await tx.lead.update({ where: { id: leadId }, data: { nextFollowUpAt: next?.scheduledAt ?? null } });
}

export type FollowUpView = "today" | "upcoming" | "overdue" | "completed" | "all";

export function followUpWhere(view: FollowUpView, employeeId?: string | null): Prisma.FollowUpWhereInput {
  const startToday = new Date();
  startToday.setHours(0, 0, 0, 0);
  const base: Prisma.FollowUpWhereInput = { lead: { deletedAt: null } };
  if (employeeId) base.assignedEmployeeId = employeeId;
  switch (view) {
    case "today":
      return { ...base, status: "PENDING", scheduledAt: { gte: startToday, lte: endOfToday() } };
    case "upcoming":
      return { ...base, status: "PENDING", scheduledAt: { gt: endOfToday() } };
    case "overdue":
      return { ...base, status: "PENDING", scheduledAt: { lt: startToday } };
    case "completed":
      return { ...base, status: { in: ["COMPLETED", "RESCHEDULED", "CANCELLED"] } };
    default:
      return base;
  }
}

export async function followUpCounts(employeeId?: string | null) {
  const [today, upcoming, overdue, completed] = await prisma.$transaction([
    prisma.followUp.count({ where: followUpWhere("today", employeeId) }),
    prisma.followUp.count({ where: followUpWhere("upcoming", employeeId) }),
    prisma.followUp.count({ where: followUpWhere("overdue", employeeId) }),
    prisma.followUp.count({ where: followUpWhere("completed", employeeId) }),
  ]);
  return { today, upcoming, overdue, completed };
}

/** Scheduled job: create one notification per due/overdue follow-up (idempotent via dedupeKey). */
export async function scanFollowUpReminders() {
  const due = await prisma.followUp.findMany({
    where: { status: "PENDING", scheduledAt: { lte: endOfToday() }, lead: { deletedAt: null } },
    include: { lead: { include: { business: { select: { name: true } } } }, assignedEmployee: { select: { userId: true } } },
    take: 1000,
  });
  let created = 0;
  for (const f of due) {
    const day = f.scheduledAt.toISOString().slice(0, 10);
    const overdue = f.scheduledAt < new Date(new Date().setHours(0, 0, 0, 0));
    const key = `followup:${f.id}:${overdue ? "overdue" : "due"}:${day}`;
    try {
      await prisma.notification.create({
        data: {
          userId: f.assignedEmployee?.userId ?? f.createdById ?? null,
          type: overdue ? "followup_overdue" : "followup_due",
          title: `${overdue ? "Overdue" : "Due today"}: follow up with ${f.lead.business.name}`,
          body: `${FOLLOW_UP_CHANNEL_LABELS[f.channel]}${f.contactPerson ? ` · ${f.contactPerson}` : ""}`,
          link: `/leads/${f.leadId}?tab=followups`,
          dedupeKey: key,
        },
      });
      created++;
    } catch (e) {
      if ((e as { code?: string }).code !== "P2002") throw e; // already notified
    }
  }
  return created;
}
