import { route, json, parseBody, clientIp } from "@/server/http";
import { changeStatus } from "@/server/services/leads";
import { leadStatusSchema } from "@/lib/validators";
import { audit } from "@/server/audit";

export const POST = route<{ id: string }>({ permission: "leads.write" }, async ({ req, user, params }) => {
  const { status, reason } = await parseBody(req, leadStatusSchema);
  const lead = await changeStatus(params.id, status, user.id, reason);
  await audit({ userId: user.id, action: "lead.status", entityType: "lead", entityId: params.id, changes: { status, reason }, ip: clientIp(req) });
  return json({ id: lead.id, status: lead.status });
});
