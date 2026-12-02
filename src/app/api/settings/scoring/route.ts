import { route, json, parseBody, clientIp } from "@/server/http";
import { scoringSchema, settings } from "@/server/services/settings";
import { enqueue } from "@/server/jobs/queue";
import { audit } from "@/server/audit";

export const PUT = route({ permission: "settings.write" }, async ({ req, user }) => {
  const body = await parseBody(req, scoringSchema);
  await settings.setScoring(body);
  await enqueue("business.rescore-all", {}, { maxAttempts: 1 });
  await audit({ userId: user.id, action: "settings.scoring", entityType: "app_setting", entityId: "lead_scoring", changes: body, ip: clientIp(req) });
  return json({ ok: true });
});
