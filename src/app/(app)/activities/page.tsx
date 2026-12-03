import type { Metadata } from "next";
import Link from "next/link";
import { Activity as ActivityIcon, ShieldCheck } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/feedback";
import { Button } from "@/components/ui/button";
import { requireUser } from "@/server/auth";
import { prisma } from "@/server/db";
import { can } from "@/lib/permissions";
import { leadNumber } from "@/lib/constants";
import { cn, formatDateTime, timeAgo } from "@/lib/utils";
import type { Prisma } from "@/generated/prisma/client";

export const metadata: Metadata = { title: "Activities" };
const PAGE = 50;

const TYPE_GROUPS: Record<string, string[]> = {
  "": [],
  status: ["STATUS_CHANGED", "LEAD_VERIFIED", "FIRST_CONTACT", "CONTACTED", "INTERESTED", "CONVERTED", "LOST", "DO_NOT_CONTACT"],
  followups: ["FOLLOW_UP_SCHEDULED", "FOLLOW_UP_COMPLETED", "MEETING_SCHEDULED", "MEETING_UPDATED"],
  sales: ["PROPOSAL_SENT", "PROPOSAL_UPDATED", "OPPORTUNITY_UPDATED"],
  data: ["LEAD_DISCOVERED", "LEAD_CREATED", "IMPORTED", "WEBSITE_ANALYZED", "CONTACT_ADDED", "LEAD_UPDATED", "ASSIGNED"],
  notes: ["NOTE_ADDED", "AI_GENERATED"],
};
const GROUP_LABELS: Record<string, string> = { "": "All", status: "Status changes", followups: "Follow-ups & meetings", sales: "Opportunities & proposals", data: "Data & enrichment", notes: "Notes & AI" };

export default async function ActivitiesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const user = await requireUser("leads.read");
  const sp = await searchParams;
  const canAudit = can(user.role, "audit.read");
  const tab = sp.tab === "audit" && canAudit ? "audit" : "activity";
  const page = Math.max(1, Number(sp.page) || 1);
  const group = sp.type && TYPE_GROUPS[sp.type] ? sp.type : "";
  const qs = (o: Record<string, string | number | undefined>) => {
    const p = new URLSearchParams();
    const merged = { tab, type: group, ...o };
    for (const [k, v] of Object.entries(merged)) if (v !== undefined && v !== "" && !(k === "tab" && v === "activity") && !(k === "page" && String(v) === "1")) p.set(k, String(v));
    return `/activities${p.size ? `?${p}` : ""}`;
  };

  let content: React.ReactNode;
  let hasMore = false;
  if (tab === "activity") {
    const where: Prisma.ActivityWhereInput = { lead: { deletedAt: null }, ...(group ? { type: { in: TYPE_GROUPS[group] as never } } : {}), ...(sp.user === "me" ? { userId: user.id } : {}) };
    const items = await prisma.activity.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE,
      take: PAGE + 1,
      include: { user: { select: { name: true } }, lead: { select: { id: true, number: true, business: { select: { name: true } } } } },
    });
    hasMore = items.length > PAGE;
    content =
      items.length === 0 ? (
        <EmptyState icon={ActivityIcon} title="No activity" className="py-14" />
      ) : (
        <ul className="divide-y divide-border">
          {items.slice(0, PAGE).map((a) => (
            <li key={a.id} className="flex gap-4 px-4 py-3 text-[13px]">
              <span className="w-24 shrink-0 text-xs text-fg-3" title={formatDateTime(a.createdAt)}>
                {timeAgo(a.createdAt)}
              </span>
              <div className="min-w-0 flex-1">
                <p>
                  <span className="font-medium">{a.title}</span>
                  {a.lead && (
                    <>
                      {" · "}
                      <Link href={`/leads/${a.lead.id}`} className="text-accent hover:underline">
                        {a.lead.business.name}
                      </Link>
                      <span className="text-xs text-fg-3"> {leadNumber(a.lead.number)}</span>
                    </>
                  )}
                </p>
                {a.description && <p className="mt-0.5 line-clamp-2 text-xs text-fg-2">{a.description}</p>}
              </div>
              <span className="shrink-0 text-xs text-fg-3">{a.user?.name ?? "System"}</span>
            </li>
          ))}
        </ul>
      );
  } else {
    const where: Prisma.AuditLogWhereInput = sp.q ? { OR: [{ action: { contains: sp.q, mode: "insensitive" } }, { entityType: { contains: sp.q, mode: "insensitive" } }] } : {};
    const items = await prisma.auditLog.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE, take: PAGE + 1, include: { user: { select: { name: true, email: true } } } });
    hasMore = items.length > PAGE;
    content =
      items.length === 0 ? (
        <EmptyState icon={ShieldCheck} title="No audit entries" className="py-14" />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead className="bg-surface-2 text-left text-xs text-fg-3">
              <tr>
                <th className="px-4 py-2 font-medium">Time</th>
                <th className="px-4 py-2 font-medium">User</th>
                <th className="px-4 py-2 font-medium">Action</th>
                <th className="px-4 py-2 font-medium">Entity</th>
                <th className="px-4 py-2 font-medium">Changes</th>
                <th className="px-4 py-2 font-medium">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {items.slice(0, PAGE).map((a) => (
                <tr key={a.id} className="align-top">
                  <td className="whitespace-nowrap px-4 py-2">{formatDateTime(a.createdAt)}</td>
                  <td className="px-4 py-2">{a.user?.name ?? "System"}</td>
                  <td className="px-4 py-2">
                    <Badge tone={a.action.includes("delete") || a.action.includes("fail") ? "red" : "slate"}>{a.action}</Badge>
                  </td>
                  <td className="px-4 py-2 text-xs">
                    {a.entityType === "lead" && a.entityId && !a.entityId.includes(",") ? (
                      <Link href={`/leads/${a.entityId}`} className="text-accent hover:underline">
                        lead
                      </Link>
                    ) : (
                      a.entityType
                    )}
                    {a.entityId && a.entityType !== "lead" && <span className="block max-w-40 truncate text-fg-3">{a.entityId}</span>}
                  </td>
                  <td className="max-w-md px-4 py-2">
                    {a.changes ? <code className="line-clamp-3 break-all text-[11px] text-fg-2">{JSON.stringify(a.changes)}</code> : <span className="text-fg-3">—</span>}
                  </td>
                  <td className="px-4 py-2 text-xs text-fg-3">{a.ip ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }

  return (
    <>
      <PageHeader title="Activities" description="What the team did across all leads, and the security audit trail." breadcrumbs={[{ label: "Management" }, { label: "Activities" }]} />
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <nav className="flex gap-1 rounded-lg border border-border bg-surface p-0.5 text-xs">
          <Link href="/activities" className={cn("flex h-7 items-center rounded-md px-2.5", tab === "activity" ? "bg-surface-2 font-medium" : "text-fg-2 hover:text-fg")}>
            Lead activity
          </Link>
          {canAudit && (
            <Link href="/activities?tab=audit" className={cn("flex h-7 items-center rounded-md px-2.5", tab === "audit" ? "bg-surface-2 font-medium" : "text-fg-2 hover:text-fg")}>
              Audit log
            </Link>
          )}
        </nav>
        {tab === "activity" && (
          <nav className="flex flex-wrap gap-1 text-xs">
            {Object.keys(TYPE_GROUPS).map((g) => (
              <Link key={g} href={qs({ type: g, page: 1 })} className={cn("flex h-7 items-center rounded-full border px-2.5", group === g ? "border-accent bg-accent-soft text-accent" : "border-border text-fg-2 hover:text-fg")}>
                {GROUP_LABELS[g]}
              </Link>
            ))}
          </nav>
        )}
        {tab === "audit" && (
          <form className="ml-auto" action="/activities">
            <input type="hidden" name="tab" value="audit" />
            <input name="q" defaultValue={sp.q ?? ""} placeholder="Filter by action or entity…" className="h-8 w-64 rounded-lg border border-border bg-surface px-2.5 text-[13px] outline-none focus:border-accent" />
          </form>
        )}
      </div>
      <Card>{content}</Card>
      <div className="mt-3 flex items-center justify-between text-xs text-fg-3">
        <span>Page {page}</span>
        <div className="flex gap-2">
          {page > 1 ? (
            <Button size="sm" asChild>
              <Link href={qs({ page: page - 1, q: sp.q })}>Previous</Link>
            </Button>
          ) : (
            <Button size="sm" disabled>
              Previous
            </Button>
          )}
          {hasMore ? (
            <Button size="sm" asChild>
              <Link href={qs({ page: page + 1, q: sp.q })}>Next</Link>
            </Button>
          ) : (
            <Button size="sm" disabled>
              Next
            </Button>
          )}
        </div>
      </div>
    </>
  );
}
