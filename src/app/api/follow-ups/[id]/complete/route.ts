import { route, json, clientIp } from "@/server/http";
import { completeFollowUp } from "@/server/services/followups";
import { audit } from "@/server/audit";

export const POST = route<{ id: string }>({ permission: "leads.write" }, async ({ req, user, params }) => {
  const body = await req.json();
  await completeFollowUp(params.id, body, user.id);
  await audit({ userId: user.id, action: "followup.close", entityType: "follow_up", entityId: params.id, changes: { status: body?.status }, ip: clientIp(req) });
  return json({ ok: true });
});
