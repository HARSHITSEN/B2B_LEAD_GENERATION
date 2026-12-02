import { route, json, parseBody, clientIp } from "@/server/http";
import { searchConfigSchema, settings } from "@/server/services/settings";
import { audit } from "@/server/audit";

export const PUT = route({ permission: "settings.write" }, async ({ req, user }) => {
  const body = await parseBody(req, searchConfigSchema);
  await settings.setSearch(body);
  await audit({ userId: user.id, action: "settings.search", entityType: "app_setting", entityId: "search_config", changes: body, ip: clientIp(req) });
  return json({ ok: true });
});
