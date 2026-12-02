import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { Card } from "@/components/ui/card";
import { LeadForm } from "@/components/crm/lead-form";
import { requireUser } from "@/server/auth";
import { prisma } from "@/server/db";
import { INDUSTRIES, type IndustryKey } from "@/lib/constants";

export const metadata: Metadata = { title: "Add lead" };

export default async function NewLeadPage({ searchParams }: { searchParams: Promise<{ industry?: string }> }) {
  const user = await requireUser("leads.write");
  const { industry } = await searchParams;
  const employees = await prisma.employee.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  const ind = INDUSTRIES.includes(industry as IndustryKey) ? (industry as IndustryKey) : undefined;
  return (
    <>
      <PageHeader title="Add lead" description="Manually add a business. Duplicates are detected by phone number and business name + city." breadcrumbs={[{ label: "All Leads", href: "/leads" }, { label: "Add lead" }]} />
      <Card className="p-5">
        <LeadForm mode="create" employees={employees} initial={{ ...(ind ? { industry: ind } : {}), assignedEmployeeId: user.employeeId ?? "" }} />
      </Card>
    </>
  );
}
