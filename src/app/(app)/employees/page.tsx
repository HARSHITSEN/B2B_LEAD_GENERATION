import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { requireUser } from "@/server/auth";
import { prisma } from "@/server/db";
import { employeePerformance } from "@/server/services/analytics";
import { EmployeesView } from "./employees-view";

export const metadata: Metadata = { title: "Employees" };

export default async function EmployeesPage() {
  await requireUser("employees.manage");
  const [employees, perf] = await Promise.all([
    prisma.employee.findMany({ orderBy: [{ isActive: "desc" }, { name: "asc" }], include: { user: { select: { email: true, role: { select: { name: true } } } } } }),
    employeePerformance(),
  ]);
  const perfById = new Map(perf.map((p) => [p.id, p]));
  const rows = employees.map((e) => {
    const p = perfById.get(e.id);
    return {
      id: e.id,
      name: e.name,
      email: e.email,
      phone: e.phone,
      designation: e.designation,
      isActive: e.isActive,
      login: e.user ? `${e.user.role.name.replace(/_/g, " ").toLowerCase()}` : null,
      assigned: p?.assigned ?? 0,
      converted: p?.converted ?? 0,
      followUpsCompleted: p?.followUpsCompleted ?? 0,
      followUpsOverdue: p?.followUpsOverdue ?? 0,
      revenue: p?.revenue ?? 0,
    };
  });
  return (
    <>
      <PageHeader title="Employees" description="Sales team members who can be assigned leads, follow-ups and meetings." breadcrumbs={[{ label: "Management" }, { label: "Employees" }]} />
      <EmployeesView rows={rows} />
    </>
  );
}
