import { route, json, parseBody, clientIp } from "@/server/http";
import { createLead, listLeads, parseLeadQuery } from "@/server/services/leads";
import { leadCreateSchema } from "@/lib/validators";
import { audit } from "@/server/audit";

export const GET = route({ permission: "leads.read" }, async ({ req, user }) => {
  const q = parseLeadQuery(new URL(req.url).searchParams);
  return json(await listLeads(q, user.employeeId));
});

export const POST = route({ permission: "leads.write", limit: 60 }, async ({ req, user }) => {
  const body = await parseBody(req, leadCreateSchema);
  const allowDuplicate = new URL(req.url).searchParams.get("allowDuplicate") === "1";
  const lead = await createLead(body, user.id, { allowDuplicate });
  await audit({ userId: user.id, action: "lead.create", entityType: "lead", entityId: lead.id, ip: clientIp(req) });
  return json({ id: lead.id }, { status: 201 });
});
