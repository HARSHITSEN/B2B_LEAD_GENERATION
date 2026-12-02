import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/feedback";
import { requireUser } from "@/server/auth";
import { prisma } from "@/server/db";
import { MEETING_STATUS_META, leadNumber } from "@/lib/constants";
import { can } from "@/lib/permissions";
import { serialize } from "@/lib/serialize";
import { cn, formatDateTime } from "@/lib/utils";
import { MeetingRowActions } from "./row-actions";

export const metadata: Metadata = { title: "Meetings" };

export default async function MeetingsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser("leads.read");
  const sp = await searchParams;
  const view = sp.view === "past" ? "past" : sp.view === "all" ? "all" : "upcoming";
  const now = new Date();
  const where =
    view === "upcoming"
      ? { status: "SCHEDULED" as const, scheduledAt: { gte: new Date(now.getTime() - 2 * 3600_000) } }
      : view === "past"
        ? { OR: [{ scheduledAt: { lt: now } }, { status: { not: "SCHEDULED" as const } }] }
        : {};
  const [meetings, employees] = await Promise.all([
    prisma.meeting.findMany({
      where: { ...where, lead: { deletedAt: null } },
      orderBy: { scheduledAt: view === "upcoming" ? "asc" : "desc" },
      take: 200,
      include: { assignedEmployee: { select: { id: true, name: true } }, lead: { select: { id: true, number: true, business: { select: { name: true, city: true } } } } },
    }),
    prisma.employee.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
  ]);
  const canWrite = can(user.role, "leads.write");
  const tabs = [
    { key: "upcoming", label: "Upcoming" },
    { key: "past", label: "Past & closed" },
    { key: "all", label: "All" },
  ];

  return (
    <>
      <PageHeader title="Meetings" description="Client meetings across all leads. Schedule new ones from a lead's page." breadcrumbs={[{ label: "Sales CRM" }, { label: "Meetings" }]} />
      <nav className="mb-3 inline-flex gap-1 rounded-lg border border-border bg-surface p-0.5">
        {tabs.map((t) => (
          <Link key={t.key} href={`/meetings?view=${t.key}`} className={cn("flex h-7 items-center rounded-md px-2.5 text-xs", view === t.key ? "bg-surface-2 font-medium" : "text-fg-2 hover:text-fg")}>
            {t.label}
          </Link>
        ))}
      </nav>
      <Card>
        {meetings.length === 0 ? (
          <EmptyState icon={CalendarDays} title="No meetings" description="Use “Schedule meeting” on a lead to add one." className="py-14" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="bg-surface-2 text-left text-xs text-fg-3">
                <tr>
                  <th className="px-4 py-2 font-medium">When</th>
                  <th className="px-4 py-2 font-medium">Meeting</th>
                  <th className="px-4 py-2 font-medium">Lead</th>
                  <th className="px-4 py-2 font-medium">Location</th>
                  <th className="px-4 py-2 font-medium">Owner</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="w-12" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {meetings.map((m) => (
                  <tr key={m.id} className="align-top hover:bg-surface-hover">
                    <td className="whitespace-nowrap px-4 py-2.5">
                      {formatDateTime(m.scheduledAt)}
                      <p className="text-xs text-fg-3">{m.durationMinutes} min</p>
                    </td>
                    <td className="max-w-72 px-4 py-2.5">
                      <p className="font-medium">{m.title}</p>
                      {m.outcome ? <p className="line-clamp-2 text-xs text-fg-2">Outcome: {m.outcome}</p> : m.agenda && <p className="line-clamp-2 text-xs text-fg-3">{m.agenda}</p>}
                    </td>
                    <td className="px-4 py-2.5">
                      <Link href={`/leads/${m.lead.id}?tab=followups`} className="hover:text-accent">
                        {m.lead.business.name}
                      </Link>
                      <p className="text-xs text-fg-3">
                        {leadNumber(m.lead.number)}
                        {m.lead.business.city ? ` · ${m.lead.business.city}` : ""}
                      </p>
                    </td>
                    <td className="max-w-48 truncate px-4 py-2.5">{m.location ?? "—"}</td>
                    <td className="px-4 py-2.5">{m.assignedEmployee?.name ?? "—"}</td>
                    <td className="px-4 py-2.5">
                      <Badge tone={MEETING_STATUS_META[m.status].tone}>{MEETING_STATUS_META[m.status].label}</Badge>
                    </td>
                    <td className="px-2 py-2">{canWrite && <MeetingRowActions meeting={serialize(m)} employees={employees} />}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
