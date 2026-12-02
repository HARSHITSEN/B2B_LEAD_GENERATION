import { route, json, notFound, clientIp } from "@/server/http";
import { getLeadDetail, softDeleteLeads, updateLead } from "@/server/services/leads";
import { audit, diff } from "@/server/audit";
import { prisma } from "@/server/db";

export const GET = route<{ id: string }>({ permission: "leads.read" }, async ({ params }) => {
  const lead = await getLeadDetail(params.id);
  if (!lead) throw notFound("Lead");
  return json(lead);
});

export const PATCH = route<{ id: string }>({ permission: "leads.write" }, async ({ req, user, params }) => {
  const before = await prisma.lead.findUnique({ where: { id: params.id }, include: { business: true } });
  if (!before) throw notFound("Lead");
  const body = await req.json();
  const updated = await updateLead(params.id, body, user.id);
  await audit({
    userId: user.id,
    action: "lead.update",
    entityType: "lead",
    entityId: params.id,
    changes: diff({ ...before.business, ...before } as Record<string, unknown>, body),
    ip: clientIp(req),
  });
  return json(updated);
});

export const DELETE = route<{ id: string }>({ permission: "leads.delete" }, async ({ req, user, params }) => {
  const n = await softDeleteLeads([params.id], user.id);
  if (!n) throw notFound("Lead");
  await audit({ userId: user.id, action: "lead.delete", entityType: "lead", entityId: params.id, ip: clientIp(req) });
  return json({ deleted: n });
});
