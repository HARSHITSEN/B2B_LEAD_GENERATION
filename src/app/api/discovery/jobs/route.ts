import { route, json, clientIp } from "@/server/http";
import { createDiscoveryJob } from "@/server/services/discovery";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit";

export const GET = route({ permission: "leads.read" }, async () => {
  const jobs = await prisma.discoveryJob.findMany({ orderBy: { createdAt: "desc" }, take: 50, include: { createdBy: { select: { name: true } } } });
  return json(jobs.map(({ plan: _plan, ...j }) => j));
});

export const POST = route({ permission: "discovery.run", limit: 20 }, async ({ req, user }) => {
  const job = await createDiscoveryJob(await req.json(), user.id);
  await audit({ userId: user.id, action: "discovery.create", entityType: "discovery_job", entityId: job.id, changes: job.params as object, ip: clientIp(req) });
  return json({ id: job.id }, { status: 201 });
});
