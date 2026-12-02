import type { Metadata } from "next";
import Link from "next/link";
import { AlarmClock, ArrowRight, Radar } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { requireUser } from "@/server/auth";
import { prisma } from "@/server/db";
import {
  conversionFunnel, dashboardStats, followUpPerformance, leadsByCity, leadsByIndustry, leadsOverTime, pipelineByStage, websiteDistribution,
} from "@/server/services/analytics";
import { endOfToday } from "@/server/services/leads";
import { FOLLOW_UP_CHANNEL_LABELS } from "@/lib/constants";
import { formatCompactINR, formatNumber, formatDateTime, cn } from "@/lib/utils";
import { can } from "@/lib/permissions";
import { DashboardCharts } from "./dashboard-charts";

export const metadata: Metadata = { title: "Dashboard" };

function Stat({ label, value, href, hint, emphasis }: { label: string; value: string; href?: string; hint?: string; emphasis?: boolean }) {
  const body = (
    <>
      <p className="text-xs text-fg-3">{label}</p>
      <p className={cn("mt-1 text-[22px] font-semibold tracking-tight tabular-nums", emphasis && "text-accent")}>{value}</p>
      {hint && <p className="mt-0.5 text-[11px] text-fg-3">{hint}</p>}
    </>
  );
  return href ? (
    <Link href={href} className="block px-4 py-3.5 transition-colors hover:bg-surface-hover/60">
      {body}
    </Link>
  ) : (
    <div className="px-4 py-3.5">{body}</div>
  );
}

function StatGroup({ title, children, cols }: { title: string; children: React.ReactNode; cols: string }) {
  return (
    <Card className="overflow-hidden">
      <p className="border-b border-border px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.06em] text-fg-3">{title}</p>
      <div className={cn("grid divide-x divide-y divide-border sm:divide-y-0", cols)}>{children}</div>
    </Card>
  );
}

export default async function DashboardPage() {
  const user = await requireUser();
  const [stats, overTime, byIndustry, byCity, websites, funnel, followUps, pipeline, dueList] = await Promise.all([
    dashboardStats(),
    leadsOverTime(30),
    leadsByIndustry(),
    leadsByCity(8),
    websiteDistribution(),
    conversionFunnel(),
    followUpPerformance(8),
    pipelineByStage(),
    prisma.followUp.findMany({
      where: { status: "PENDING", scheduledAt: { lte: endOfToday() }, lead: { deletedAt: null } },
      orderBy: { scheduledAt: "asc" },
      take: 6,
      include: { lead: { select: { id: true, business: { select: { name: true, city: true } } } }, assignedEmployee: { select: { name: true } } },
    }),
  ]);

  const empty = stats.totalBusinesses === 0;

  return (
    <>
      <PageHeader
        title={`Good ${greeting()}, ${user.name.split(" ")[0]}`}
        description="Live overview of discovery, outreach and pipeline. All figures are calculated from your CRM records."
        actions={
          can(user.role, "discovery.run") && (
            <Button asChild variant="primary">
              <Link href="/discover">
                <Radar /> Discover leads
              </Link>
            </Button>
          )
        }
      />

      {stats.followUpsDue > 0 && (
        <Link
          href="/follow-ups?view=today"
          className="mb-5 flex items-center gap-3 rounded-xl border border-accent/25 bg-accent-soft px-4 py-3 text-[13px] text-fg transition-colors hover:border-accent/50"
        >
          <AlarmClock className="size-4 text-accent" />
          <span>
            <strong className="font-semibold">{stats.followUpsDue}</strong> follow-up{stats.followUpsDue === 1 ? " is" : "s are"} due today or overdue.
          </span>
          <span className="ml-auto flex items-center gap-1 text-accent">
            Review <ArrowRight className="size-3.5" />
          </span>
        </Link>
      )}

      {empty ? (
        <Card>
          <EmptyState
            icon={Radar}
            title="No leads yet"
            description="Run a discovery job to find businesses from configured data sources, import an existing list, or add a lead manually. Dashboard figures will appear as records are created."
            action={
              <div className="flex gap-2">
                {can(user.role, "discovery.run") && (
                  <Button asChild variant="primary">
                    <Link href="/discover">Discover leads</Link>
                  </Button>
                )}
                {can(user.role, "leads.import") && (
                  <Button asChild>
                    <Link href="/import-export">Import CSV / Excel</Link>
                  </Button>
                )}
                <Button asChild>
                  <Link href="/leads/new">Add lead</Link>
                </Button>
              </div>
            }
          />
        </Card>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-4 xl:grid-cols-[1.25fr_1fr]">
            <StatGroup title="Discovery" cols="grid-cols-2 sm:grid-cols-4">
              <Stat label="Businesses discovered" value={formatNumber(stats.totalBusinesses)} href="/leads" />
              <Stat label="Verified leads" value={formatNumber(stats.verifiedLeads)} href="/leads?status=VERIFIED" />
              <Stat label="Decision-makers found" value={formatNumber(stats.decisionMakers)} href="/leads?hasDM=1" />
              <Stat label="Pipeline value" value={formatCompactINR(stats.pipelineValue)} hint={`${stats.pipelineLeads} open opportunities`} emphasis />
            </StatGroup>
            <StatGroup title="Website opportunity" cols="grid-cols-3">
              <Stat label="No website" value={formatNumber(stats.noWebsite)} href="/leads?website=NO_WEBSITE" />
              <Stat label="Outdated / unavailable" value={formatNumber(stats.outdatedWebsite)} href="/leads?website=NEEDS_IMPROVEMENT,WEBSITE_UNAVAILABLE" />
              <Stat label="Has a website" value={formatNumber(stats.existingWebsite)} hint={stats.websiteUnknown ? `${stats.websiteUnknown} not yet verified` : undefined} href="/leads?website=GOOD_WEBSITE,NEEDS_IMPROVEMENT,WEBSITE_UNAVAILABLE" />
            </StatGroup>
          </div>
          <StatGroup title="Outreach & sales" cols="grid-cols-2 sm:grid-cols-4 lg:grid-cols-7">
            <Stat label="Not contacted" value={formatNumber(stats.notContacted)} href="/leads?status=NEW_LEAD,VERIFIED,NOT_CONTACTED" />
            <Stat label="Contacted" value={formatNumber(stats.contacted)} href="/leads?status=CONTACTED" />
            <Stat label="Interested" value={formatNumber(stats.interested)} href="/crm/interested" />
            <Stat label="Follow-ups due" value={formatNumber(stats.followUpsDue)} href="/follow-ups?view=today" />
            <Stat label="Meetings scheduled" value={formatNumber(stats.meetingsScheduled)} href="/meetings" />
            <Stat label="Converted" value={formatNumber(stats.converted)} href="/crm/converted" />
            <Stat label="Lost" value={formatNumber(stats.lost)} href="/crm/lost" />
          </StatGroup>

          <DashboardCharts
            overTime={overTime}
            byIndustry={byIndustry}
            byCity={byCity}
            websites={websites}
            funnel={funnel}
            followUps={followUps}
            pipeline={pipeline}
          />

          <Card>
            <CardHeader
              title="Follow-ups due"
              description="Today and overdue, oldest first"
              action={
                <Button asChild variant="ghost" size="sm">
                  <Link href="/follow-ups">View all</Link>
                </Button>
              }
            />
            {dueList.length === 0 ? (
              <p className="px-4 pb-5 text-[13px] text-fg-3">Nothing due. Nice work.</p>
            ) : (
              <ul className="divide-y divide-border border-t border-border">
                {dueList.map((f) => {
                  const overdue = f.scheduledAt < new Date(new Date().setHours(0, 0, 0, 0));
                  return (
                    <li key={f.id}>
                      <Link href={`/leads/${f.lead.id}?tab=followups`} className="flex items-center gap-3 px-4 py-2.5 hover:bg-surface-hover/60">
                        <span className={cn("size-1.5 shrink-0 rounded-full", overdue ? "bg-danger" : "bg-accent")} />
                        <span className="min-w-0 flex-1 truncate font-medium">{f.lead.business.name}</span>
                        <span className="hidden text-xs text-fg-3 sm:inline">{FOLLOW_UP_CHANNEL_LABELS[f.channel]}</span>
                        <span className="hidden text-xs text-fg-3 md:inline">{f.assignedEmployee?.name ?? "Unassigned"}</span>
                        <span className={cn("text-xs tabular-nums", overdue ? "text-danger" : "text-fg-2")}>
                          {overdue ? "Overdue · " : ""}
                          {formatDateTime(f.scheduledAt)}
                        </span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            )}
          </Card>
        </div>
      )}
    </>
  );
}

function greeting() {
  const h = Number(new Date().toLocaleString("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }));
  return h < 12 ? "morning" : h < 17 ? "afternoon" : "evening";
}
