import { route, json, parseBody, notFound, clientIp } from "@/server/http";
import { contactSchema } from "@/lib/validators";
import { prisma } from "@/server/db";
import { normalizePhone } from "@/lib/normalize";
import { logActivity } from "@/server/services/activity";
import { recomputeScore } from "@/server/services/business";
import { enrichBusinessContacts } from "@/server/services/enrichment";
import { audit } from "@/server/audit";

export const POST = route<{ id: string }>({ permission: "leads.write" }, async ({ req, user, params }) => {
  const lead = await prisma.lead.findFirst({ where: { id: params.id, deletedAt: null } });
  if (!lead) throw notFound("Lead");
  const url = new URL(req.url);
  // ?discover=1 → crawl the verified official website for public contacts
  if (url.searchParams.get("discover") === "1") {
    const r = await enrichBusinessContacts(lead.businessId, { userId: user.id });
    return json(r);
  }
  const c = await parseBody(req, contactSchema);
  const phone = normalizePhone(c.phone);
  const contact = await prisma.businessContact.create({
    data: {
      ...c,
      businessId: lead.businessId,
      normalizedPhone: phone,
      phoneVerification: c.phone ? c.phoneVerification : "UNAVAILABLE",
      emailVerification: c.email ? c.emailVerification : "UNAVAILABLE",
      source: c.source || "manual",
    },
  });
  if (c.isPrimary) await prisma.businessContact.updateMany({ where: { businessId: lead.businessId, id: { not: contact.id } }, data: { isPrimary: false } });
  await logActivity(prisma, { leadId: lead.id, type: "CONTACT_ADDED", title: `Contact added${c.name ? `: ${c.name}` : ""}`, userId: user.id });
  await audit({ userId: user.id, action: "contact.create", entityType: "business_contact", entityId: contact.id, ip: clientIp(req) });
  await recomputeScore(lead.businessId);
  return json(contact, { status: 201 });
});
