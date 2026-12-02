import { route, json, clientIp } from "@/server/http";
import { createFollowUp } from "@/server/services/followups";
import { audit } from "@/server/audit";

export const POST = route({ permission: "leads.write" }, async ({ req, user }) => {
  const fu = await createFollowUp(await req.json(), user.id);
  await audit({ userId: user.id, action: "followup.create", entityType: "follow_up", entityId: fu.id, ip: clientIp(req) });
  return json(fu, { status: 201 });
});
