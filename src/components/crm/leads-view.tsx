// Server component: loads leads for the current URL filters and renders filters + table.
import Link from "next/link";
import { Plus, Radar, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LeadFilters } from "./lead-filters";
import { LeadsTable, type LeadRow } from "./leads-table";
import { listLeads, parseLeadQuery } from "@/server/services/leads";
import { prisma } from "@/server/db";
import type { SessionUser } from "@/server/auth";
import { can } from "@/lib/permissions";

export async function LeadsView({
  searchParams,
  user,
  preset = {},
}: {
  searchParams: Record<string, string | string[] | undefined>;
  user: SessionUser;
  preset?: { industry?: string; status?: string };
}) {
  const q = { ...parseLeadQuery(searchParams), ...(preset.industry ? { industry: preset.industry } : {}), ...(preset.status && !searchParams.status ? { status: preset.status } : {}) };
  const [data, employees] = await Promise.all([
    listLeads(q, user.employeeId),
    prisma.employee.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const rows = JSON.parse(JSON.stringify(data.rows)) as LeadRow[];
  return (
    <>
      <LeadFilters employees={employees} lockIndustry={!!preset.industry} lockStatus={!!preset.status} />
      <LeadsTable
        rows={rows}
        total={data.total}
        page={data.page}
        pageSize={data.pageSize}
        employees={employees}
        permissions={{
          write: can(user.role, "leads.write"),
          delete: can(user.role, "leads.delete"),
          assign: can(user.role, "leads.assign"),
          export: can(user.role, "leads.export"),
        }}
        emptyAction={
          <div className="flex gap-2">
            {can(user.role, "discovery.run") && (
              <Button asChild variant="primary">
                <Link href={`/discover${preset.industry ? `?industry=${preset.industry}` : ""}`}>
                  <Radar /> Discover leads
                </Link>
              </Button>
            )}
            {can(user.role, "leads.import") && (
              <Button asChild>
                <Link href="/import-export">
                  <Upload /> Import
                </Link>
              </Button>
            )}
          </div>
        }
      />
    </>
  );
}

export function LeadsHeaderActions({ user, industry }: { user: SessionUser; industry?: string }) {
  return (
    <>
      {can(user.role, "leads.export") && (
        <Button asChild>
          <Link href="/import-export">Import / Export</Link>
        </Button>
      )}
      {can(user.role, "discovery.run") && (
        <Button asChild>
          <Link href={`/discover${industry ? `?industry=${industry}` : ""}`}>
            <Radar /> Discover
          </Link>
        </Button>
      )}
      {can(user.role, "leads.write") && (
        <Button asChild variant="primary">
          <Link href={`/leads/new${industry ? `?industry=${industry}` : ""}`}>
            <Plus /> Add lead
          </Link>
        </Button>
      )}
    </>
  );
}
