// Meetings, project opportunities and proposals.
import { prisma } from "../db";
import { meetingSchema, opportunitySchema, proposalSchema } from "@/lib/validators";
import { SERVICE_LABELS } from "@/lib/constants";
import { logActivity } from "./activity";
import { changeStatus } from "./leads";
import { HttpError } from "../errors";

async function requireLead(id: string) {
  const lead = await prisma.lead.findFirst({ where: { id, deletedAt: null } });
  if (!lead) throw new HttpError(404, "Lead not found");
  return lead;
}

// ── Meetings ──
export async function saveMeeting(raw: unknown, userId: string, id?: string) {
  const input = meetingSchema.parse(raw);
  const lead = await requireLead(input.leadId);
  if (!id && lead.doNotContact) throw new HttpError(409, "This lead is marked Do Not Contact.");
  const data = { ...input, assignedEmployeeId: input.assignedEmployeeId ?? lead.assignedEmployeeId };
  const meeting = id ? await prisma.meeting.update({ where: { id }, data }) : await prisma.meeting.create({ data });
  await logActivity(prisma, {
    leadId: input.leadId,
    type: id ? "MEETING_UPDATED" : "MEETING_SCHEDULED",
    title: id ? `Meeting updated: ${input.title} (${input.status.toLowerCase()})` : `Meeting scheduled: ${input.title}`,
    description: input.outcome ?? input.agenda,
    userId,
    metadata: { meetingId: meeting.id, scheduledAt: input.scheduledAt.toISOString() },
  });
  if (!id && ["NEW_LEAD", "VERIFIED", "NOT_CONTACTED", "CONTACTED", "INTERESTED", "FOLLOW_UP_REQUIRED"].includes(lead.status))
    await changeStatus(lead.id, "MEETING_SCHEDULED", userId);
  return meeting;
}

export async function deleteMeeting(id: string, userId: string) {
  const m = await prisma.meeting.delete({ where: { id } });
  await logActivity(prisma, { leadId: m.leadId, type: "MEETING_UPDATED", title: `Meeting removed: ${m.title}`, userId });
}

// ── Opportunities ──
export async function saveOpportunity(raw: unknown, userId: string, id?: string) {
  const input = opportunitySchema.parse(raw);
  await requireLead(input.leadId);
  const opp = id ? await prisma.projectOpportunity.update({ where: { id }, data: input }) : await prisma.projectOpportunity.create({ data: input });
  await logActivity(prisma, {
    leadId: input.leadId,
    type: "OPPORTUNITY_UPDATED",
    title: `${id ? "Opportunity updated" : "Opportunity added"}: ${input.projectName} (${SERVICE_LABELS[input.serviceType]})`,
    userId,
    metadata: { opportunityId: opp.id, status: input.status },
  });
  // Keep the lead's interested services in sync with its opportunities.
  const all = await prisma.projectOpportunity.findMany({ where: { leadId: input.leadId }, select: { serviceType: true } });
  const lead = await prisma.lead.findUniqueOrThrow({ where: { id: input.leadId }, select: { interestedServices: true } });
  const services = [...new Set([...lead.interestedServices, ...all.map((o) => o.serviceType)])];
  await prisma.lead.update({ where: { id: input.leadId }, data: { interestedServices: services } });
  if (input.status === "WON") {
    const l = await prisma.lead.findUniqueOrThrow({ where: { id: input.leadId } });
    if (l.status !== "CONVERTED") await changeStatus(input.leadId, "CONVERTED", userId, `Opportunity won: ${input.projectName}`);
  }
  return opp;
}

export async function deleteOpportunity(id: string, userId: string) {
  const o = await prisma.projectOpportunity.delete({ where: { id } });
  await logActivity(prisma, { leadId: o.leadId, type: "OPPORTUNITY_UPDATED", title: `Opportunity removed: ${o.projectName}`, userId });
}

// ── Proposals ──
export async function saveProposal(raw: unknown, userId: string, id?: string) {
  const input = proposalSchema.parse(raw);
  const lead = await requireLead(input.leadId);
  const before = id ? await prisma.proposal.findUnique({ where: { id } }) : null;
  const data = { ...input, sentAt: input.sentAt ?? (input.status === "SENT" && !before?.sentAt ? new Date() : before?.sentAt ?? null) };
  const p = id ? await prisma.proposal.update({ where: { id }, data }) : await prisma.proposal.create({ data });
  const justSent = input.status === "SENT" && before?.status !== "SENT";
  await logActivity(prisma, {
    leadId: input.leadId,
    type: justSent ? "PROPOSAL_SENT" : "PROPOSAL_UPDATED",
    title: justSent ? `Proposal sent: ${input.title}` : `Proposal ${id ? "updated" : "drafted"}: ${input.title} (${input.status.toLowerCase()})`,
    userId,
    metadata: { proposalId: p.id, amount: input.amount },
  });
  if (input.opportunityId && justSent)
    await prisma.projectOpportunity.update({ where: { id: input.opportunityId }, data: { status: "PROPOSAL", proposalDate: data.sentAt, quotedAmount: input.amount ?? undefined } });
  if (justSent && ["NEW_LEAD", "VERIFIED", "NOT_CONTACTED", "CONTACTED", "INTERESTED", "MEETING_SCHEDULED", "FOLLOW_UP_REQUIRED"].includes(lead.status))
    await changeStatus(lead.id, "PROPOSAL_SENT", userId);
  return p;
}

export async function deleteProposal(id: string, userId: string) {
  const p = await prisma.proposal.delete({ where: { id } });
  await logActivity(prisma, { leadId: p.leadId, type: "PROPOSAL_UPDATED", title: `Proposal removed: ${p.title}`, userId });
}
