import { route, json, clientIp } from "@/server/http";
import { saveMeeting, deleteMeeting } from "@/server/services/sales";
import { audit } from "@/server/audit";

export const PATCH = route<{ id: string }>({ permission: "leads.write" }, async ({ req, user, params }) => {
  const body = await req.json();
  const item = await saveMeeting(body, user.id, params.id);
  await audit({ userId: user.id, action: "meeting.update", entityType: "meeting", entityId: params.id, changes: body, ip: clientIp(req) });
  return json(item);
});

export const DELETE = route<{ id: string }>({ permission: "leads.write" }, async ({ req, user, params }) => {
  await deleteMeeting(params.id, user.id);
  await audit({ userId: user.id, action: "meeting.delete", entityType: "meeting", entityId: params.id, ip: clientIp(req) });
  return json({ ok: true });
});
