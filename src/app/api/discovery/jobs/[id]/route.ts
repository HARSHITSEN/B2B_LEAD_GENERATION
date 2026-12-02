import { route, json, notFound } from "@/server/http";
import { prisma } from "@/server/db";

// Polled by the job page for live progress.
export const GET = route<{ id: string }>({ permission: "leads.read", limit: 600 }, async ({ req, params }) => {
  const job = await prisma.discoveryJob.findUnique({ where: { id: params.id } });
  if (!job) throw notFound("Discovery job");
  const sp = new URL(req.url).searchParams;
  const status = sp.get("results");
  const results = await prisma.discoveryJobResult.findMany({
    where: { jobId: job.id, ...(status ? { status: status as never } : {}) },
    orderBy: { createdAt: "desc" },
    take: 100,
    select: { id: true, status: true, name: true, provider: true, query: true, sourceUrl: true, reason: true, businessId: true, retried: true, createdAt: true, business: { select: { lead: { select: { id: true } } } } },
  });
  return json({ job, results });
});
