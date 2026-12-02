// Manual website verification / correction.
import { route, json, parseBody, notFound, clientIp } from "@/server/http";
import { websiteManualSchema } from "@/lib/validators";
import { prisma } from "@/server/db";
import { normalizeUrl } from "@/lib/normalize";
import { addWebsite, recomputeScore } from "@/server/services/business";
import { logActivity } from "@/server/services/activity";
import { WEBSITE_STATUS_META } from "@/lib/constants";
import { audit } from "@/server/audit";

export const POST = route<{ id: string }>({ permission: "leads.write" }, async ({ req, user, params }) => {
  const lead = await prisma.lead.findFirst({ where: { id: params.id, deletedAt: null } });
  if (!lead) throw notFound("Lead");
  const input = await parseBody(req, websiteManualSchema);
  const url = normalizeUrl(input.websiteUrl);
  const site = url ? await addWebsite(prisma, lead.businessId, url, "manual", null, "VERIFIED") : null;
  await prisma.websiteAnalysis.create({
    data: {
      businessId: lead.businessId,
      websiteId: site?.id,
      url,
      status: input.status,
      exists: input.status === "NO_WEBSITE" ? "NO" : input.status === "UNKNOWN" ? "UNKNOWN" : "YES",
      ssl: input.ssl,
      mobileResponsive: input.mobileResponsive,
      hasOnlineBooking: input.hasOnlineBooking,
      hasMobileApp: input.hasMobileApp,
      isManual: true,
      notes: input.notes ?? `Manually verified by ${user.name}`,
    },
  });
  await prisma.business.update({
    where: { id: lead.businessId },
    data: {
      websiteStatus: input.status,
      websiteUrl: input.status === "NO_WEBSITE" ? null : url ?? undefined,
      hasOnlineBooking: input.hasOnlineBooking,
      hasMobileApp: input.hasMobileApp,
    },
  });
  await logActivity(prisma, { leadId: lead.id, type: "WEBSITE_ANALYZED", title: `Website manually verified: ${WEBSITE_STATUS_META[input.status].label}`, description: input.notes, userId: user.id });
  await audit({ userId: user.id, action: "website.manual_verify", entityType: "lead", entityId: lead.id, changes: input, ip: clientIp(req) });
  await recomputeScore(lead.businessId);
  return json({ ok: true });
});
