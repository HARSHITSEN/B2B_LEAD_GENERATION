import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { requireUser } from "@/server/auth";
import { prisma } from "@/server/db";
import { can } from "@/lib/permissions";
import { ImportWizard } from "./import-wizard";
import { ExportPanel } from "./export-panel";

export const metadata: Metadata = { title: "Import / Export" };

export default async function ImportExportPage() {
  const user = await requireUser("leads.export");
  const employees = await prisma.employee.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } });
  const recent = await prisma.auditLog.findMany({
    where: { action: { in: ["leads.import", "leads.export"] } },
    orderBy: { createdAt: "desc" },
    take: 10,
    include: { user: { select: { name: true } } },
  });
  return (
    <>
      <PageHeader title="Import / Export" description="Bring in lead lists from CSV or Excel with duplicate checks, and export any filtered list." breadcrumbs={[{ label: "Management" }, { label: "Import / Export" }]} />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        {can(user.role, "leads.import") ? (
          <ImportWizard employees={employees} />
        ) : (
          <div className="rounded-xl border border-border bg-surface p-6 text-[13px] text-fg-3">Your role can export leads but not import them.</div>
        )}
        <ExportPanel
          recent={recent.map((r) => ({
            id: r.id,
            action: r.action,
            at: r.createdAt.toISOString(),
            user: r.user?.name ?? "System",
            entity: r.entityId,
            changes: r.changes as Record<string, unknown> | null,
          }))}
        />
      </div>
    </>
  );
}
