import { route, json, clientIp } from "@/server/http";
import { saveOpportunity, deleteOpportunity } from "@/server/services/sales";
import { audit } from "@/server/audit";

export const PATCH = route<{ id: string }>({ permission: "leads.write" }, async ({ req, user, params }) => {
  const body = await req.json();
  const item = await saveOpportunity(body, user.id, params.id);
  await audit({ userId: user.id, action: "opportunity.update", entityType: "opportunity", entityId: params.id, changes: body, ip: clientIp(req) });
  return json(item);
});

export const DELETE = route<{ id: string }>({ permission: "leads.write" }, async ({ req, user, params }) => {
  await deleteOpportunity(params.id, user.id);
  await audit({ userId: user.id, action: "opportunity.delete", entityType: "opportunity", entityId: params.id, ip: clientIp(req) });
  return json({ ok: true });
});
