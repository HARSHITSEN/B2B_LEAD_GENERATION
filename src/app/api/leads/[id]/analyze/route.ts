// Run website analysis now (synchronously) for one lead.
import { route, json, notFound } from "@/server/http";
import { prisma } from "@/server/db";
import { analyzeBusinessWebsite, enrichBusinessContacts } from "@/server/services/enrichment";

export const maxDuration = 120;

export const POST = route<{ id: string }>({ permission: "leads.write", limit: 20 }, async ({ user, params }) => {
  const lead = await prisma.lead.findFirst({ where: { id: params.id, deletedAt: null } });
  if (!lead) throw notFound("Lead");
  const r = await analyzeBusinessWebsite(lead.businessId, { userId: user.id, discover: true });
  let contactsAdded = 0;
  if ("analysis" in r && r.url) {
    const c = await enrichBusinessContacts(lead.businessId, { homeHtml: r.html, url: r.url, userId: user.id });
    contactsAdded = c.added;
  }
  return json({ status: "analysis" in r && r.analysis ? r.analysis.status : null, contactsAdded });
});
