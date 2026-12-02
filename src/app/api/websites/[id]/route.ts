// Confirm or reject a candidate website found by web search.
import { z } from "zod";
import { route, json, parseBody, clientIp } from "@/server/http";
import { prisma } from "@/server/db";
import { recomputeScore } from "@/server/services/business";
import { audit } from "@/server/audit";
import { enqueue } from "@/server/jobs/queue";

export const PATCH = route<{ id: string }>({ permission: "leads.write" }, async ({ req, user, params }) => {
  const { verification } = await parseBody(req, z.object({ verification: z.enum(["VERIFIED", "REJECTED"]) }));
  const site = await prisma.businessWebsite.update({ where: { id: params.id }, data: { verification } });
  if (verification === "VERIFIED") {
    await prisma.business.update({ where: { id: site.businessId }, data: { websiteUrl: site.url } });
    // Now that it's confirmed official, crawl it for public contacts.
    await enqueue("business.enrich", { businessId: site.businessId, analyze: false, contacts: true, userId: user.id });
  } else {
    const b = await prisma.business.findUniqueOrThrow({ where: { id: site.businessId } });
    if (b.websiteUrl === site.url) await prisma.business.update({ where: { id: b.id }, data: { websiteUrl: null, websiteStatus: "UNKNOWN" } });
  }
  await audit({ userId: user.id, action: `website.${verification.toLowerCase()}`, entityType: "business_website", entityId: params.id, ip: clientIp(req) });
  await recomputeScore(site.businessId);
  return json(site);
});
