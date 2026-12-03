import type { Metadata } from "next";
import Link from "next/link";
import { CalendarClock } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/feedback";
import { StatusBadge } from "@/components/crm/badges";
import { requireUser } from "@/server/auth";
import { prisma } from "@/server/db";
import { followUpCounts, followUpWhere } from "@/server/services/followups";
import { FOLLOW_UP_CHANNEL_LABELS, FOLLOW_UP_STATUS_META, leadNumber } from "@/lib/constants";
import { can } from "@/lib/permissions";
import { cn, formatDateTime } from "@/lib/utils";
import { FollowUpRowActions } from "./row-actions";

export const metadata: Metadata = { title: "Follow-ups" };

const VIEWS = [
  { key: "today", label: "Today" },
  { key: "overdue", label: "Overdue" },
  { key: "upcoming", label: "Upcoming" },
  { key: "completed", label: "Completed" },
  { key: "all", label: "All" },
] as const;
type View = (typeof VIEWS)[number]["key"];

export default async function FollowUpsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser("leads.read");
  const sp = await searchParams;
  const view = (VIEWS.find((v) => v.key === sp.view)?.key ?? "today") as View;
  const mine = sp.assigned === "me";
  const employeeId = mine ? (user.employeeId ?? "__none__") : null;

  const [counts, items] = await Promise.all([
    followUpCounts(employeeId),
    prisma.followUp.findMany({
      where: followUpWhere(view, employeeId),
      orderBy: { scheduledAt: view === "completed" ? "desc" : "asc" },
      take: 200,
      include: {
        lead: { select: { id: true, number: true, status: true, business: { select: { name: true, city: true } } } },
        assignedEmployee: { select: { name: true } },
      },
    }),
  ]);
  const canWrite = can(user.role, "leads.write");
  const href = (v: string, me = mine) => `/follow-ups?view=${v}${me ? "&assigned=me" : ""}`;
  // Server component: rendered once per request, so reading the clock here is deterministic for that response.
  // eslint-disable-next-line react-hooks/purity
  const now = Date.now();

  return (
    <>
      <PageHeader title="Follow-ups" description="Scheduled calls, messages and visits. Logging an outcome keeps the full history." breadcrumbs={[{ label: "Sales CRM" }, { label: "Follow-ups" }]} />
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <nav className="flex gap-1 rounded-lg border border-border bg-surface p-0.5">
          {VIEWS.map((v) => {
            const count = v.key === "all" ? null : counts[v.key];
            return (
              <Link
                key={v.key}
                href={href(v.key)}
                className={cn("flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs", view === v.key ? "bg-surface-2 font-medium text-fg" : "text-fg-2 hover:text-fg")}
              >
                {v.label}
                {count != null && count > 0 && <span className={cn("tabular-nums", v.key === "overdue" ? "text-danger" : "text-fg-3")}>{count}</span>}
              </Link>
            );
          })}
        </nav>
        <nav className="flex gap-1 rounded-lg border border-border bg-surface p-0.5 text-xs">
          <Link href={href(view, false)} className={cn("flex h-7 items-center rounded-md px-2.5", !mine ? "bg-surface-2 font-medium" : "text-fg-2 hover:text-fg")}>
            Everyone
          </Link>
          <Link href={href(view, true)} className={cn("flex h-7 items-center rounded-md px-2.5", mine ? "bg-surface-2 font-medium" : "text-fg-2 hover:text-fg")}>
            Assigned to me
          </Link>
        </nav>
      </div>

      <Card>
        {items.length === 0 ? (
          <EmptyState icon={CalendarClock} title={`No ${view === "all" ? "" : `${VIEWS.find((v) => v.key === view)!.label.toLowerCase()} `}follow-ups`} description="Schedule follow-ups from a lead's page or the leads list." className="py-14" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="bg-surface-2 text-left text-xs text-fg-3">
                <tr>
                  <th className="px-4 py-2 font-medium">When</th>
                  <th className="px-4 py-2 font-medium">Lead</th>
                  <th className="px-4 py-2 font-medium">Channel</th>
                  <th className="px-4 py-2 font-medium">Contact</th>
                  <th className="px-4 py-2 font-medium">Purpose / summary</th>
                  <th className="px-4 py-2 font-medium">Owner</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="w-28" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((f) => {
                  const overdue = f.status === "PENDING" && +f.scheduledAt < now;
                  return (
                    <tr key={f.id} className="align-top hover:bg-surface-hover">
                      <td className={cn("whitespace-nowrap px-4 py-2.5", overdue && "font-medium text-danger")}>{formatDateTime(f.scheduledAt)}</td>
                      <td className="px-4 py-2.5">
                        <Link href={`/leads/${f.lead.id}?tab=followups`} className="font-medium hover:text-accent">
                          {f.lead.business.name}
                        </Link>
                        <div className="mt-0.5 flex items-center gap-1.5 text-xs text-fg-3">
                          {leadNumber(f.lead.number)}
                          {f.lead.business.city ? ` · ${f.lead.business.city}` : ""}
                          <StatusBadge status={f.lead.status} />
                        </div>
                      </td>
                      <td className="px-4 py-2.5">{FOLLOW_UP_CHANNEL_LABELS[f.channel]}</td>
                      <td className="px-4 py-2.5">{f.contactPerson ?? "—"}</td>
                      <td className="max-w-80 px-4 py-2.5 text-fg-2">
                        <p className="line-clamp-2">{f.summary ?? "—"}</p>
                        {f.clientResponse && <p className="mt-0.5 line-clamp-2 text-xs text-fg-3">Response: {f.clientResponse}</p>}
                      </td>
                      <td className="px-4 py-2.5">{f.assignedEmployee?.name ?? "—"}</td>
                      <td className="px-4 py-2.5">
                        <Badge tone={overdue ? "red" : FOLLOW_UP_STATUS_META[f.status].tone}>{overdue ? "Overdue" : FOLLOW_UP_STATUS_META[f.status].label}</Badge>
                      </td>
                      <td className="px-3 py-2 text-right">
                        {canWrite && f.status === "PENDING" && <FollowUpRowActions followUp={{ id: f.id, contactPerson: f.contactPerson, channel: f.channel }} leadStatus={f.lead.status} />}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {items.length >= 200 && <p className="px-4 py-2 text-xs text-fg-3">Showing the first 200.</p>}
          </div>
        )}
      </Card>
    </>
  );
}
