import { route, json, clientIp } from "@/server/http";
import { restoreLead } from "@/server/services/leads";
import { audit } from "@/server/audit";

export const POST = route<{ id: string }>({ permission: "leads.delete" }, async ({ req, user, params }) => {
  await restoreLead(params.id);
  await audit({ userId: user.id, action: "lead.restore", entityType: "lead", entityId: params.id, ip: clientIp(req) });
  return json({ ok: true });
});
