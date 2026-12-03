import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { requireUser } from "@/server/auth";
import { prisma } from "@/server/db";
import { conversionFunnel, employeePerformance, leadsOverTime, pipelineValue, revenueSummary } from "@/server/services/analytics";
import { INDUSTRY_CONFIG, SERVICE_LABELS, type IndustryKey, type ServiceKey } from "@/lib/constants";
import { formatCompactINR, formatINR, formatNumber } from "@/lib/utils";
import { ReportCharts } from "./report-charts";

export const metadata: Metadata = { title: "Reports" };

export default async function ReportsPage() {
  await requireUser("reports.read");
  const [employees, revenue, funnel, overTime, pipeline, byIndustry, bySource] = await Promise.all([
    employeePerformance(),
    revenueSummary(),
    conversionFunnel(),
    leadsOverTime(90),
    pipelineValue(),
    prisma.$queryRaw<{ industry: string; total: bigint; contacted: bigint; interested: bigint; converted: bigint }[]>`
      SELECT b.industry::text AS industry, COUNT(*)::bigint AS total,
        COUNT(*) FILTER (WHERE l."firstContactedAt" IS NOT NULL)::bigint AS contacted,
        COUNT(*) FILTER (WHERE l.status IN ('INTERESTED','MEETING_SCHEDULED','PROPOSAL_SENT','NEGOTIATION','CONVERTED'))::bigint AS interested,
        COUNT(*) FILTER (WHERE l.status = 'CONVERTED')::bigint AS converted
      FROM leads l JOIN businesses b ON b.id = l."businessId"
      WHERE l."deletedAt" IS NULL AND b."deletedAt" IS NULL
      GROUP BY 1 ORDER BY 2 DESC`,
    prisma.$queryRaw<{ source: string; total: bigint; converted: bigint }[]>`
      SELECT COALESCE(NULLIF(split_part(l."leadSource", ':', 1), ''), 'unknown') AS source, COUNT(*)::bigint AS total,
        COUNT(*) FILTER (WHERE l.status = 'CONVERTED')::bigint AS converted
      FROM leads l WHERE l."deletedAt" IS NULL GROUP BY 1 ORDER BY 2 DESC LIMIT 12`,
  ]);
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
  const industries = byIndustry.map((r) => ({
    label: INDUSTRY_CONFIG[r.industry as IndustryKey]?.plural ?? r.industry,
    total: Number(r.total),
    contacted: Number(r.contacted),
    interested: Number(r.interested),
    converted: Number(r.converted),
  }));
  const sources = bySource.map((r) => ({ source: r.source.replace(/_/g, " "), total: Number(r.total), converted: Number(r.converted) }));

  return (
    <>
      <PageHeader title="Reports" description="Team performance, revenue and conversion — calculated live from CRM data." breadcrumbs={[{ label: "Management" }, { label: "Reports" }]} />

      <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {[
          ["Won revenue", formatCompactINR(revenue.wonValue), `${revenue.wonDeals} won opportunities`],
          ["Open pipeline", formatCompactINR(pipeline.total), `${formatNumber(pipeline.leads)} leads in active stages`],
          ["Leads (90 days)", formatNumber(overTime.reduce((a, d) => a + d.leads, 0)), "New leads added"],
          ["Overall conversion", pct(industries.reduce((a, r) => a + r.converted, 0), industries.reduce((a, r) => a + r.total, 0)), "Converted ÷ all leads"],
        ].map(([l, v, h]) => (
          <Card key={l} className="px-4 py-3.5">
            <p className="text-xs text-fg-3">{l}</p>
            <p className="mt-1 text-[22px] font-semibold tabular-nums">{v}</p>
            <p className="text-[11px] text-fg-3">{h}</p>
          </Card>
        ))}
      </div>

      <ReportCharts
        overTime={overTime}
        funnel={funnel}
        employees={employees.map((e) => ({ name: e.name, converted: e.converted, revenue: e.revenue }))}
        services={revenue.byService.map((s) => ({ label: SERVICE_LABELS[s.service as ServiceKey] ?? s.service, value: s.value, count: s.count }))}
      />

      <div className="mt-4 grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title="Employee performance" />
          <div className="overflow-x-auto border-t border-border">
            <table className="w-full text-[13px]">
              <thead className="bg-surface-2 text-left text-xs text-fg-3">
                <tr>
                  <th className="px-4 py-2 font-medium">Employee</th>
                  <th className="px-4 py-2 text-right font-medium">Leads</th>
                  <th className="px-4 py-2 text-right font-medium">Converted</th>
                  <th className="px-4 py-2 text-right font-medium">Rate</th>
                  <th className="px-4 py-2 text-right font-medium">Follow-ups done</th>
                  <th className="px-4 py-2 text-right font-medium">Overdue</th>
                  <th className="px-4 py-2 text-right font-medium">Won value</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {employees.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-4 py-6 text-center text-fg-3">
                      No active employees.
                    </td>
                  </tr>
                )}
                {employees.map((e) => (
                  <tr key={e.id}>
                    <td className="px-4 py-2">{e.name}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{e.assigned}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{e.converted}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{pct(e.converted, e.assigned)}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{e.followUpsCompleted}</td>
                    <td className={`px-4 py-2 text-right tabular-nums ${e.followUpsOverdue ? "text-danger" : ""}`}>{e.followUpsOverdue}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{formatINR(e.revenue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <CardHeader title="Conversion by industry" />
          <div className="overflow-x-auto border-t border-border">
            <table className="w-full text-[13px]">
              <thead className="bg-surface-2 text-left text-xs text-fg-3">
                <tr>
                  <th className="px-4 py-2 font-medium">Industry</th>
                  <th className="px-4 py-2 text-right font-medium">Leads</th>
                  <th className="px-4 py-2 text-right font-medium">Contacted</th>
                  <th className="px-4 py-2 text-right font-medium">Interested</th>
                  <th className="px-4 py-2 text-right font-medium">Converted</th>
                  <th className="px-4 py-2 text-right font-medium">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {industries.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-6 text-center text-fg-3">
                      No leads yet.
                    </td>
                  </tr>
                )}
                {industries.map((r) => (
                  <tr key={r.label}>
                    <td className="px-4 py-2">{r.label}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{r.total}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{r.contacted}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{r.interested}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{r.converted}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{pct(r.converted, r.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>

        <Card>
          <CardHeader title="Lead sources" description="Where leads came from and how they convert" />
          <div className="overflow-x-auto border-t border-border">
            <table className="w-full text-[13px]">
              <thead className="bg-surface-2 text-left text-xs text-fg-3">
                <tr>
                  <th className="px-4 py-2 font-medium">Source</th>
                  <th className="px-4 py-2 text-right font-medium">Leads</th>
                  <th className="px-4 py-2 text-right font-medium">Converted</th>
                  <th className="px-4 py-2 text-right font-medium">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {sources.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-fg-3">
                      No leads yet.
                    </td>
                  </tr>
                )}
                {sources.map((r) => (
                  <tr key={r.source}>
                    <td className="px-4 py-2 capitalize">{r.source}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{r.total}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{r.converted}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{pct(r.converted, r.total)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </>
  );
}
