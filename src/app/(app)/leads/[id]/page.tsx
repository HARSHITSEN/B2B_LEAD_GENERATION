import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth";
import { prisma } from "@/server/db";
import { getLeadDetail } from "@/server/services/leads";
import { anthropicInfo } from "@/server/providers/registry";
import { serialize } from "@/lib/serialize";
import { can } from "@/lib/permissions";
import { LeadDetailView } from "./lead-detail";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const lead = await prisma.lead.findUnique({ where: { id: (await params).id }, select: { business: { select: { name: true } } } });
  return { title: lead?.business.name ?? "Lead" };
}

export default async function LeadPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser("leads.read");
  const { id } = await params;
  const lead = await getLeadDetail(id);
  if (!lead) notFound();
  const employees = await prisma.employee.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  return (
    <LeadDetailView
      lead={serialize(lead)}
      employees={employees}
      aiConfigured={anthropicInfo.isConfigured()}
      permissions={{
        write: can(user.role, "leads.write"),
        delete: can(user.role, "leads.delete"),
        assign: can(user.role, "leads.assign"),
        ai: can(user.role, "ai.use"),
      }}
    />
  );
}
