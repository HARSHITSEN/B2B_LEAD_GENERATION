import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { LeadsHeaderActions, LeadsView } from "@/components/crm/leads-view";
import { requireUser } from "@/server/auth";
import { prisma } from "@/server/db";

export const metadata: Metadata = { title: "All Leads" };

export default async function LeadsPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser("leads.read");
  const sp = await searchParams;
  const job = typeof sp.jobId === "string" ? await prisma.discoveryJob.findUnique({ where: { id: sp.jobId }, select: { name: true } }) : null;
  return (
    <>
      <PageHeader
        title="All Leads"
        description={job ? `Leads from discovery job “${job.name}”` : "Every business in the CRM. Search, filter, change status inline and act in bulk."}
        actions={<LeadsHeaderActions user={user} />}
      />
      <LeadsView searchParams={sp} user={user} />
    </>
  );
}
