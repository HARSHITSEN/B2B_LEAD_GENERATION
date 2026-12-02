import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { LeadsHeaderActions, LeadsView } from "@/components/crm/leads-view";
import { requireUser } from "@/server/auth";

const VIEWS: Record<string, { title: string; description: string; status: string }> = {
  interested: {
    title: "Interested Clients",
    description: "Leads that showed interest — keep momentum with follow-ups, meetings and proposals.",
    status: "INTERESTED,MEETING_SCHEDULED,PROPOSAL_SENT,NEGOTIATION",
  },
  converted: { title: "Converted Clients", description: "Businesses that became Trivora clients.", status: "CONVERTED" },
  lost: { title: "Lost Leads", description: "Lost deals, not-interested leads and opt-outs.", status: "LOST,NOT_INTERESTED,DO_NOT_CONTACT" },
};

export async function generateMetadata({ params }: { params: Promise<{ view: string }> }): Promise<Metadata> {
  return { title: VIEWS[(await params).view]?.title ?? "CRM" };
}

export default async function CrmViewPage({ params, searchParams }: { params: Promise<{ view: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requireUser("leads.read");
  const view = VIEWS[(await params).view];
  if (!view) notFound();
  return (
    <>
      <PageHeader title={view.title} description={view.description} breadcrumbs={[{ label: "Sales CRM" }, { label: view.title }]} actions={<LeadsHeaderActions user={user} />} />
      <LeadsView searchParams={await searchParams} user={user} preset={{ status: view.status }} />
    </>
  );
}
