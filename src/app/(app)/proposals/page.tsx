import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink, FileText } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { EmptyState } from "@/components/ui/feedback";
import { requireUser } from "@/server/auth";
import { prisma } from "@/server/db";
import { PROPOSAL_STATUSES, PROPOSAL_STATUS_META, leadNumber } from "@/lib/constants";
import { cn, formatDate, formatINR } from "@/lib/utils";

export const metadata: Metadata = { title: "Proposals" };

export default async function ProposalsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireUser("leads.read");
  const sp = await searchParams;
  const status = PROPOSAL_STATUSES.find((s) => s === sp.status);
  const [proposals, totals] = await Promise.all([
    prisma.proposal.findMany({
      where: { lead: { deletedAt: null }, ...(status ? { status } : {}) },
      orderBy: { updatedAt: "desc" },
      take: 300,
      include: { opportunity: { select: { projectName: true } }, lead: { select: { id: true, number: true, business: { select: { name: true, city: true } } } } },
    }),
    prisma.proposal.groupBy({ by: ["status"], where: { lead: { deletedAt: null } }, _count: true, _sum: { amount: true } }),
  ]);
  const byStatus = new Map(totals.map((t) => [t.status, t]));

  return (
    <>
      <PageHeader title="Proposals" description="Every proposal recorded against a lead. Add or edit proposals from the lead's Project Opportunities tab." breadcrumbs={[{ label: "Sales CRM" }, { label: "Proposals" }]} />
      <div className="mb-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {PROPOSAL_STATUSES.map((s) => {
          const t = byStatus.get(s);
          return (
            <Link
              key={s}
              href={status === s ? "/proposals" : `/proposals?status=${s}`}
              className={cn("rounded-xl border bg-surface px-4 py-3 transition-colors hover:border-border-strong", status === s ? "border-accent" : "border-border")}
            >
              <p className="text-xs text-fg-3">{PROPOSAL_STATUS_META[s].label}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">{t?._count ?? 0}</p>
              <p className="text-xs text-fg-3 tabular-nums">{formatINR(t?._sum.amount ?? 0)}</p>
            </Link>
          );
        })}
      </div>
      <Card>
        {proposals.length === 0 ? (
          <EmptyState icon={FileText} title="No proposals" description={status ? "No proposals with this status." : "Record a proposal from a lead's Project Opportunities tab."} className="py-14" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-[13px]">
              <thead className="bg-surface-2 text-left text-xs text-fg-3">
                <tr>
                  <th className="px-4 py-2 font-medium">Proposal</th>
                  <th className="px-4 py-2 font-medium">Lead</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 text-right font-medium">Amount</th>
                  <th className="px-4 py-2 font-medium">Sent</th>
                  <th className="px-4 py-2 font-medium">Valid until</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {proposals.map((p) => (
                  <tr key={p.id} className="hover:bg-surface-hover">
                    <td className="px-4 py-2.5">
                      <Link href={`/leads/${p.lead.id}?tab=opportunities`} className="font-medium hover:text-accent">
                        {p.title}
                      </Link>
                      <p className="flex items-center gap-2 text-xs text-fg-3">
                        {p.opportunity?.projectName ?? "No linked opportunity"}
                        {p.documentUrl && (
                          <a href={p.documentUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-0.5 text-accent hover:underline">
                            Document <ExternalLink className="size-2.5" />
                          </a>
                        )}
                      </p>
                    </td>
                    <td className="px-4 py-2.5">
                      {p.lead.business.name}
                      <p className="text-xs text-fg-3">
                        {leadNumber(p.lead.number)}
                        {p.lead.business.city ? ` · ${p.lead.business.city}` : ""}
                      </p>
                    </td>
                    <td className="px-4 py-2.5">
                      <Badge tone={PROPOSAL_STATUS_META[p.status].tone}>{PROPOSAL_STATUS_META[p.status].label}</Badge>
                    </td>
                    <td className="px-4 py-2.5 text-right tabular-nums">{p.amount != null ? formatINR(p.amount) : "—"}</td>
                    <td className="px-4 py-2.5">{p.sentAt ? formatDate(p.sentAt) : "—"}</td>
                    <td className={cn("px-4 py-2.5", p.validUntil && p.validUntil < new Date() && p.status === "SENT" && "text-danger")}>{p.validUntil ? formatDate(p.validUntil) : "—"}</td>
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
