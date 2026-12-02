import { route, json, clientIp } from "@/server/http";
import { contactSchema } from "@/lib/validators";
import { prisma } from "@/server/db";
import { normalizePhone } from "@/lib/normalize";
import { recomputeScore } from "@/server/services/business";
import { audit } from "@/server/audit";

export const PATCH = route<{ id: string }>({ permission: "leads.write" }, async ({ req, user, params }) => {
  const existing = await prisma.businessContact.findUniqueOrThrow({ where: { id: params.id } });
  const raw = await req.json();
  const c = contactSchema.parse({ ...existing, ...raw });
  const contact = await prisma.businessContact.update({
    where: { id: params.id },
    data: {
      ...c,
      normalizedPhone: normalizePhone(c.phone),
      phoneVerification: c.phone ? c.phoneVerification : "UNAVAILABLE",
      emailVerification: c.email ? c.emailVerification : "UNAVAILABLE",
    },
  });
  if (c.isPrimary) await prisma.businessContact.updateMany({ where: { businessId: existing.businessId, id: { not: contact.id } }, data: { isPrimary: false } });
  await audit({ userId: user.id, action: "contact.update", entityType: "business_contact", entityId: params.id, changes: raw, ip: clientIp(req) });
  await recomputeScore(existing.businessId);
  return json(contact);
});

export const DELETE = route<{ id: string }>({ permission: "leads.write" }, async ({ req, user, params }) => {
  const c = await prisma.businessContact.delete({ where: { id: params.id } });
  await audit({ userId: user.id, action: "contact.delete", entityType: "business_contact", entityId: params.id, changes: { name: c.name, phone: c.phone, email: c.email }, ip: clientIp(req) });
  await recomputeScore(c.businessId);
  return json({ ok: true });
});
