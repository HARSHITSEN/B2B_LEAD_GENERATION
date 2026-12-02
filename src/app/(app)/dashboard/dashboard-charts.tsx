"use client";
import { useRouter } from "next/navigation";
import { ChartCard, FunnelChart, HBarChart, StackedWeeklyChart, TimeAreaChart } from "@/components/charts/charts";
import { LEAD_STATUS_META, WEBSITE_STATUS_META, type LeadStatusKey, type WebsiteStatusKey } from "@/lib/constants";
import { formatCompactINR, formatINR } from "@/lib/utils";

interface Props {
  overTime: { date: string; leads: number }[];
  byIndustry: { key: string; label: string; count: number }[];
  byCity: { city: string; count: number }[];
  websites: { key: string; count: number }[];
  funnel: { stage: string; count: number }[];
  followUps: { week: string; completed: number; rescheduledOrCancelled: number; overdue: number; upcoming: number }[];
  pipeline: { status: string; leads: number; value: number }[];
}

const FU_SERIES = [
  { key: "completed", label: "Completed", color: "var(--series-1)" },
  { key: "rescheduledOrCancelled", label: "Rescheduled / cancelled", color: "var(--series-2)" },
  { key: "overdue", label: "Overdue", color: "var(--series-3)" },
  { key: "upcoming", label: "Upcoming", color: "var(--series-4)" },
];

export function DashboardCharts(p: Props) {
  const router = useRouter();
  const total30 = p.overTime.reduce((a, d) => a + d.leads, 0);
  const websiteRows = p.websites.map((w) => ({ key: w.key, label: WEBSITE_STATUS_META[w.key as WebsiteStatusKey].label, count: w.count }));
  const pipelineRows = p.pipeline.map((r) => ({ ...r, label: LEAD_STATUS_META[r.status as LeadStatusKey].label }));
  const fuEmpty = p.followUps.every((w) => !w.completed && !w.overdue && !w.upcoming && !w.rescheduledOrCancelled);

  return (
    <>
      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <ChartCard
          title="Leads discovered"
          description={`${total30.toLocaleString("en-IN")} new leads in the last 30 days`}
          table={{ columns: ["Date", "Leads"], rows: p.overTime.map((d) => [d.date, d.leads]) }}
        >
          <TimeAreaChart data={p.overTime} xKey="date" yKey="leads" label="New leads" />
        </ChartCard>
        <ChartCard
          title="Conversion funnel"
          description="Leads reaching each stage · % of previous stage"
          table={{ columns: ["Stage", "Leads"], rows: p.funnel.map((f) => [f.stage, f.count]) }}
          empty={!p.funnel[0]?.count}
        >
          <FunnelChart data={p.funnel} />
        </ChartCard>
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <ChartCard title="Leads by industry" table={{ columns: ["Industry", "Leads"], rows: p.byIndustry.map((r) => [r.label, r.count]) }} empty={!p.byIndustry.length}>
          <HBarChart data={p.byIndustry} labelKey="label" valueKey="count" valueLabel="Leads" onBarClick={(r) => router.push(`/leads?industry=${r.key}`)} />
        </ChartCard>
        <ChartCard title="Leads by city" description="Top cities" table={{ columns: ["City", "Leads"], rows: p.byCity.map((r) => [r.city, r.count]) }} empty={!p.byCity.length}>
          <HBarChart data={p.byCity} labelKey="city" valueKey="count" valueLabel="Leads" onBarClick={(r) => router.push(`/leads?city=${encodeURIComponent(String(r.city))}`)} />
        </ChartCard>
        <ChartCard title="Website availability" table={{ columns: ["Status", "Businesses"], rows: websiteRows.map((r) => [r.label, r.count]) }} empty={websiteRows.every((r) => !r.count)}>
          <HBarChart data={websiteRows} labelKey="label" valueKey="count" valueLabel="Businesses" onBarClick={(r) => router.push(`/leads?website=${r.key}`)} />
        </ChartCard>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard
          title="Follow-up performance"
          description="Follow-ups by scheduled week and outcome"
          table={{
            columns: ["Week of", ...FU_SERIES.map((s) => s.label)],
            rows: p.followUps.map((w) => [w.week, w.completed, w.rescheduledOrCancelled, w.overdue, w.upcoming]),
          }}
          empty={fuEmpty}
        >
          <StackedWeeklyChart data={p.followUps} series={FU_SERIES} />
        </ChartCard>
        <ChartCard
          title="Sales pipeline"
          description="Estimated value by stage (open opportunities, or lead budget)"
          table={{ columns: ["Stage", "Leads", "Value"], rows: pipelineRows.map((r) => [r.label, r.leads, formatINR(r.value)]) }}
          empty={pipelineRows.every((r) => !r.leads)}
        >
          <HBarChart
            data={pipelineRows}
            labelKey="label"
            valueKey="value"
            valueLabel="Value"
            format={(v) => formatCompactINR(v)}
            onBarClick={(r) => router.push(`/leads?status=${r.status}`)}
          />
        </ChartCard>
      </div>
    </>
  );
}
