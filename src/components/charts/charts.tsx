"use client";
// Chart components (Recharts). Palette & mark rules follow the dataviz method:
// single-hue for magnitude, fixed categorical order for identity, ordinal ramp for the funnel,
// thin marks with 4px rounded data-ends, recessive grid, hover tooltips, and a table view for every chart.
import * as React from "react";
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";
import { Table2, LineChart as LineIcon } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { cn } from "@/lib/utils";

const AXIS = { stroke: "var(--chart-axis)", fontSize: 11, tickLine: false, axisLine: false } as const;

function TooltipBox({ title, rows }: { title?: string; rows: { label: string; value: string; color?: string }[] }) {
  return (
    <div className="min-w-36 rounded-lg border border-border bg-surface px-2.5 py-2 text-xs shadow-pop">
      {title && <p className="mb-1 font-medium text-fg">{title}</p>}
      {rows.map((r) => (
        <div key={r.label} className="flex items-center justify-between gap-4 text-fg-2">
          <span className="flex items-center gap-1.5">
            {r.color && <span className="size-2 rounded-sm" style={{ background: r.color }} />}
            {r.label}
          </span>
          <span className="font-medium tabular-nums text-fg">{r.value}</span>
        </div>
      ))}
    </div>
  );
}

export function ChartCard({
  title,
  description,
  table,
  children,
  empty,
  className,
  action,
}: {
  title: string;
  description?: string;
  table: { columns: string[]; rows: (string | number)[][] };
  children: React.ReactNode;
  empty?: boolean;
  className?: string;
  action?: React.ReactNode;
}) {
  const [asTable, setAsTable] = React.useState(false);
  return (
    <Card className={cn("flex flex-col", className)}>
      <CardHeader
        title={title}
        description={description}
        action={
          <div className="flex items-center gap-1">
            {action}
            {!empty && (
              <button
                type="button"
                onClick={() => setAsTable((v) => !v)}
                className="rounded-md p-1 text-fg-3 hover:bg-surface-hover hover:text-fg"
                aria-label={asTable ? "Show chart" : "Show data table"}
                title={asTable ? "Show chart" : "Show data table"}
              >
                {asTable ? <LineIcon className="size-3.5" /> : <Table2 className="size-3.5" />}
              </button>
            )}
          </div>
        }
      />
      <div className="flex-1 px-2 pb-3">
        {empty ? (
          <EmptyState title="No data yet" description="This chart fills in as leads and activities are recorded." className="py-10" />
        ) : asTable ? (
          <div className="max-h-72 overflow-auto px-2">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-border text-left text-fg-3">
                  {table.columns.map((c, i) => (
                    <th key={c} className={cn("py-1.5 font-medium", i > 0 && "text-right")}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {table.rows.map((r, i) => (
                  <tr key={i} className="border-b border-border/60 last:border-0">
                    {r.map((v, j) => (
                      <td key={j} className={cn("py-1.5", j > 0 && "text-right tabular-nums")}>{v}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          children
        )}
      </div>
    </Card>
  );
}

export function TimeAreaChart({ data, xKey, yKey, label, height = 220 }: { data: Record<string, string | number>[]; xKey: string; yKey: string; label: string; height?: number }) {
  const fmt = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={data} margin={{ top: 8, right: 12, left: -18, bottom: 0 }}>
        <defs>
          <linearGradient id="area-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--series-1)" stopOpacity={0.16} />
            <stop offset="100%" stopColor="var(--series-1)" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid vertical={false} />
        <XAxis dataKey={xKey} tickFormatter={fmt} {...AXIS} minTickGap={28} />
        <YAxis allowDecimals={false} {...AXIS} width={40} />
        <Tooltip
          cursor={{ stroke: "var(--border-strong)", strokeWidth: 1 }}
          content={({ active, payload }) =>
            active && payload?.length ? (
              <TooltipBox title={fmt(String(payload[0].payload[xKey]))} rows={[{ label, value: String(payload[0].value), color: "var(--series-1)" }]} />
            ) : null
          }
        />
        <Area type="monotone" dataKey={yKey} stroke="var(--series-1)" strokeWidth={2} fill="url(#area-fill)" activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--chart-surface)" }} />
      </AreaChart>
    </ResponsiveContainer>
  );
}

/** Horizontal ranked bars, single hue, value labelled at the bar end. */
export function HBarChart({
  data,
  labelKey,
  valueKey,
  valueLabel,
  format = (v: number) => v.toLocaleString("en-IN"),
  onBarClick,
  colors,
}: {
  data: Record<string, string | number>[];
  labelKey: string;
  valueKey: string;
  valueLabel: string;
  format?: (v: number) => string;
  onBarClick?: (row: Record<string, string | number>) => void;
  colors?: string[];
}) {
  const height = Math.max(120, data.length * 30 + 16);
  return (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 56, left: 4, bottom: 4 }} barCategoryGap={6}>
        <XAxis type="number" hide />
        <YAxis type="category" dataKey={labelKey} {...AXIS} width={130} tick={{ fill: "var(--text-2)", fontSize: 12 }} />
        <Tooltip
          cursor={{ fill: "var(--surface-hover)" }}
          content={({ active, payload }) =>
            active && payload?.length ? (
              <TooltipBox title={String(payload[0].payload[labelKey])} rows={[{ label: valueLabel, value: format(Number(payload[0].value)) }]} />
            ) : null
          }
        />
        <Bar
          dataKey={valueKey}
          fill="var(--series-1)"
          radius={[0, 4, 4, 0]}
          maxBarSize={18}
          onClick={onBarClick ? (d) => onBarClick((d as unknown as { payload: Record<string, string | number> }).payload) : undefined}
          className={onBarClick ? "cursor-pointer" : undefined}
        >
          {colors && data.map((_, i) => <Cell key={i} fill={colors[i % colors.length]} />)}
          <LabelList dataKey={valueKey} position="right" formatter={(v: unknown) => format(Number(v))} style={{ fill: "var(--text-2)", fontSize: 11 }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

/** Funnel as ordinal-ramp horizontal bars with conversion % from the previous stage. */
export function FunnelChart({ data }: { data: { stage: string; count: number }[] }) {
  const ramp = ["var(--seq-250)", "var(--seq-350)", "var(--seq-450)", "var(--seq-550)", "var(--seq-650)", "var(--seq-650)"];
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <div className="space-y-2 px-2 py-1">
      {data.map((d, i) => {
        const prev = i > 0 ? data[i - 1].count : null;
        const pct = prev ? Math.round((d.count / prev) * 100) : null;
        return (
          <div key={d.stage} className="group grid grid-cols-[88px_1fr_88px] items-center gap-3" title={`${d.stage}: ${d.count.toLocaleString("en-IN")}${pct != null ? ` (${pct}% of previous stage)` : ""}`}>
            <span className="text-xs text-fg-2">{d.stage}</span>
            <div className="h-5 rounded-r bg-surface-hover/60">
              <div className="h-5 rounded-r transition-[width] group-hover:opacity-85" style={{ width: `${Math.max(d.count ? 2 : 0, (d.count / max) * 100)}%`, background: ramp[i] }} />
            </div>
            <span className="text-right text-xs tabular-nums">
              <span className="font-medium text-fg">{d.count.toLocaleString("en-IN")}</span>
              {pct != null && <span className="ml-1.5 text-fg-3">{pct}%</span>}
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** Weekly stacked bars with fixed categorical order; legend always present. */
export function StackedWeeklyChart({ data, series }: { data: Record<string, string | number>[]; series: { key: string; label: string; color: string }[] }) {
  const fmt = (d: string) => new Date(d).toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  return (
    <div>
      <div className="mb-2 flex flex-wrap gap-x-4 gap-y-1 px-3 text-xs text-fg-2">
        {series.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5">
            <span className="size-2.5 rounded-sm" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
      <ResponsiveContainer width="100%" height={210}>
        <BarChart data={data} margin={{ top: 4, right: 12, left: -18, bottom: 0 }} barCategoryGap="28%">
          <CartesianGrid vertical={false} />
          <XAxis dataKey="week" tickFormatter={fmt} {...AXIS} />
          <YAxis allowDecimals={false} {...AXIS} width={40} />
          <Tooltip
            cursor={{ fill: "var(--surface-hover)" }}
            content={({ active, payload }) =>
              active && payload?.length ? (
                <TooltipBox
                  title={`Week of ${fmt(String(payload[0].payload.week))}`}
                  rows={series.map((s) => ({ label: s.label, value: String(payload[0].payload[s.key] ?? 0), color: s.color }))}
                />
              ) : null
            }
          />
          {series.map((s, i) => (
            <Bar key={s.key} dataKey={s.key} stackId="a" fill={s.color} stroke="var(--chart-surface)" strokeWidth={1} radius={i === series.length - 1 ? [4, 4, 0, 0] : 0} maxBarSize={28} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
