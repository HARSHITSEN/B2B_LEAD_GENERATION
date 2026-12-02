import { route, json, clientIp } from "@/server/http";
import { saveProposal, deleteProposal } from "@/server/services/sales";
import { audit } from "@/server/audit";

export const PATCH = route<{ id: string }>({ permission: "leads.write" }, async ({ req, user, params }) => {
  const body = await req.json();
  const item = await saveProposal(body, user.id, params.id);
  await audit({ userId: user.id, action: "proposal.update", entityType: "proposal", entityId: params.id, changes: body, ip: clientIp(req) });
  return json(item);
});

export const DELETE = route<{ id: string }>({ permission: "leads.write" }, async ({ req, user, params }) => {
  await deleteProposal(params.id, user.id);
  await audit({ userId: user.id, action: "proposal.delete", entityType: "proposal", entityId: params.id, ip: clientIp(req) });
  return json({ ok: true });
});
