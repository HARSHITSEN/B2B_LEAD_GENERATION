import { route, json, parseBody, clientIp } from "@/server/http";
import { companySchema, settings } from "@/server/services/settings";
import { audit } from "@/server/audit";

export const PUT = route({ permission: "settings.write" }, async ({ req, user }) => {
  const body = await parseBody(req, companySchema);
  await settings.setCompany(body);
  await audit({ userId: user.id, action: "settings.company", entityType: "app_setting", entityId: "company", changes: body, ip: clientIp(req) });
  return json({ ok: true });
});
