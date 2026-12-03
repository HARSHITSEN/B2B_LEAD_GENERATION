"use client";
import { ChartCard, FunnelChart, HBarChart, TimeAreaChart } from "@/components/charts/charts";
import { formatCompactINR, formatINR } from "@/lib/utils";

export function ReportCharts(p: {
  overTime: { date: string; leads: number }[];
  funnel: { stage: string; count: number }[];
  employees: { name: string; converted: number; revenue: number }[];
  services: { label: string; value: number; count: number }[];
}) {
  return (
    <div className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-[1.6fr_1fr]">
        <ChartCard title="Leads added" description="Last 90 days" table={{ columns: ["Date", "Leads"], rows: p.overTime.map((d) => [d.date, d.leads]) }}>
          <TimeAreaChart data={p.overTime} xKey="date" yKey="leads" label="New leads" />
        </ChartCard>
        <ChartCard title="Conversion funnel" description="% of previous stage" table={{ columns: ["Stage", "Leads"], rows: p.funnel.map((f) => [f.stage, f.count]) }} empty={!p.funnel[0]?.count}>
          <FunnelChart data={p.funnel} />
        </ChartCard>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <ChartCard
          title="Won value by employee"
          description="Final deal amount (or quote) on won opportunities"
          table={{ columns: ["Employee", "Converted leads", "Won value"], rows: p.employees.map((e) => [e.name, e.converted, formatINR(e.revenue)]) }}
          empty={p.employees.every((e) => !e.revenue)}
        >
          <HBarChart data={p.employees} labelKey="name" valueKey="revenue" valueLabel="Won value" format={formatCompactINR} />
        </ChartCard>
        <ChartCard
          title="Opportunity value by service"
          description="All opportunities: final, quoted or estimated amount"
          table={{ columns: ["Service", "Opportunities", "Value"], rows: p.services.map((s) => [s.label, s.count, formatINR(s.value)]) }}
          empty={!p.services.length}
        >
          <HBarChart data={p.services} labelKey="label" valueKey="value" valueLabel="Value" format={formatCompactINR} />
        </ChartCard>
      </div>
    </div>
  );
}
