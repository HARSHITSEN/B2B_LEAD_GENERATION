import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth";
import { prisma } from "@/server/db";
import { can } from "@/lib/permissions";
import { serialize } from "@/lib/serialize";
import { JobView } from "./job-view";

export const metadata: Metadata = { title: "Discovery job" };

export default async function JobPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("leads.read");
  const { id } = await params;
  const job = await prisma.discoveryJob.findUnique({ where: { id }, include: { createdBy: { select: { name: true } } } });
  if (!job) notFound();
  return <JobView initialJob={serialize(job)} canControl={can(user.role, "discovery.run")} />;
}
