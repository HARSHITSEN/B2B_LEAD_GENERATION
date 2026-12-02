import { route, json, clientIp } from "@/server/http";
import { saveOpportunity } from "@/server/services/sales";
import { audit } from "@/server/audit";

export const POST = route({ permission: "leads.write" }, async ({ req, user }) => {
  const item = await saveOpportunity(await req.json(), user.id);
  await audit({ userId: user.id, action: "opportunity.create", entityType: "opportunity", entityId: item.id, ip: clientIp(req) });
  return json(item, { status: 201 });
});
