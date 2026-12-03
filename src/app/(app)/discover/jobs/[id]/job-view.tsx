"use client";
import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowRight, Ban, ExternalLink, Pause, Play, RotateCcw } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Callout, EmptyState } from "@/components/ui/feedback";
import { ConfirmDialog } from "@/components/crm/dialogs";
import { api } from "@/lib/api-client";
import { INDUSTRY_CONFIG, type IndustryKey } from "@/lib/constants";
import { cn, formatDateTime, timeAgo } from "@/lib/utils";
import { JobStatusBadge, ProgressBar } from "../../job-status";

interface Unit {
  id: number;
  industry: IndustryKey;
  businessType: string;
  city: string;
  status: "pending" | "running" | "done" | "failed";
  pages: number;
  fetched: number;
  error?: string | null;
}
interface Job {
  id: string;
  name: string;
  status: string;
  params: unknown;
  plan: unknown;
  maxLeads: number;
  totalUnits: number;
  doneUnits: number;
  foundCount: number;
  createdCount: number;
  updatedCount: number;
  duplicateCount: number;
  filteredCount: number;
  failedCount: number;
  lastError: string | null;
  startedAt: string | null;
  finishedAt: string | null;
  createdAt: string;
  createdBy?: { name: string } | null;
}
interface Result {
  id: string;
  status: string;
  name: string | null;
  provider: string;
  query: string | null;
  sourceUrl: string | null;
  reason: string | null;
  retried: boolean;
  createdAt: string;
  business: { lead: { id: string } | null } | null;
}

const RESULT_TABS = [
  { key: "", label: "All" },
  { key: "CREATED", label: "New leads" },
  { key: "UPDATED", label: "Updated" },
  { key: "DUPLICATE", label: "Duplicates" },
  { key: "FILTERED", label: "Filtered out" },
  { key: "FAILED", label: "Failed" },
];
const RESULT_TONE: Record<string, "green" | "blue" | "zinc" | "amber" | "red"> = { CREATED: "green", UPDATED: "blue", DUPLICATE: "zinc", FILTERED: "amber", FAILED: "red" };

export function JobView({ initialJob, canControl }: { initialJob: Job; canControl: boolean }) {
  const [job, setJob] = React.useState<Job>(initialJob);
  const [results, setResults] = React.useState<Result[] | null>(null);
  const [tab, setTab] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>(null);
  const [confirmCancel, setConfirmCancel] = React.useState(false);
  const live = job.status === "RUNNING" || job.status === "QUEUED";

  const load = React.useCallback(async () => {
    try {
      const r = await api<{ job: Job; results: Result[] }>(`/api/discovery/jobs/${job.id}${tab ? `?results=${tab}` : ""}`);
      setJob(r.job);
      setResults(r.results);
    } catch {
      /* keep last state; next poll retries */
    }
  }, [job.id, tab]);

  React.useEffect(() => {
    // Initial load (and reload when the result tab changes), then poll while the job is active.
    const first = setTimeout(load, 0);
    const t = live ? setInterval(load, 3000) : undefined;
    return () => {
      clearTimeout(first);
      if (t) clearInterval(t);
    };
  }, [live, load]);

  const act = async (action: "pause" | "resume" | "cancel" | "retry") => {
    setBusy(action);
    try {
      const r = await api<Record<string, number>>(`/api/discovery/jobs/${job.id}/action`, { body: { action } });
      if (action === "retry") toast.success(`Retried ${r.recordsRetried ?? 0} records (${r.recordsRecovered ?? 0} recovered), re-queued ${r.unitsRequeued ?? 0} searches`);
      else toast.success({ pause: "Job paused", resume: "Job resumed", cancel: "Job cancelled" }[action]);
      await load();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const plan = (Array.isArray(job.plan) ? job.plan : []) as Unit[];
  const p = job.params as { industries?: IndustryKey[]; cities?: string[]; minRating?: number | null; minReviews?: number | null; websiteFilter?: string; area?: string; keywords?: string[] };
  const capReached = job.createdCount >= job.maxLeads;

  return (
    <>
      <PageHeader
        breadcrumbs={[{ label: "Discover Leads", href: "/discover" }, { label: "Job" }]}
        title={
          <span className="flex flex-wrap items-center gap-2.5">
            {job.name} <JobStatusBadge status={job.status} />
          </span>
        }
        description={`Started ${formatDateTime(job.startedAt ?? job.createdAt)}${job.createdBy ? ` by ${job.createdBy.name}` : ""}${job.finishedAt ? ` · finished ${timeAgo(job.finishedAt)}` : ""}`}
        actions={
          <>
            {canControl && live && (
              <Button onClick={() => act("pause")} loading={busy === "pause"}>
                <Pause /> Pause
              </Button>
            )}
            {canControl && (job.status === "PAUSED" || job.status === "FAILED") && (
              <Button onClick={() => act("resume")} loading={busy === "resume"}>
                <Play /> Resume
              </Button>
            )}
            {canControl && job.failedCount > 0 && !live && (
              <Button onClick={() => act("retry")} loading={busy === "retry"}>
                <RotateCcw /> Retry failed
              </Button>
            )}
            {canControl && !["COMPLETED", "CANCELLED"].includes(job.status) && (
              <Button variant="danger-ghost" onClick={() => setConfirmCancel(true)}>
                <Ban /> Cancel
              </Button>
            )}
            <Button variant="primary" asChild>
              <Link href={`/leads?jobId=${job.id}`}>
                View leads <ArrowRight />
              </Link>
            </Button>
          </>
        }
      />

      {job.lastError && (
        <Callout tone="danger" title="Last error" className="mb-4">
          {job.lastError}
        </Callout>
      )}

      <div className="mb-4 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        {[
          ["Found", job.foundCount],
          ["New leads", job.createdCount],
          ["Updated", job.updatedCount],
          ["Duplicates", job.duplicateCount],
          ["Filtered out", job.filteredCount],
          ["Failed", job.failedCount],
        ].map(([label, v]) => (
          <Card key={label as string} className="px-4 py-3">
            <p className="text-xs text-fg-3">{label}</p>
            <p className="mt-1 text-xl font-semibold tabular-nums">{v}</p>
          </Card>
        ))}
      </div>

      <div className="grid gap-4 xl:grid-cols-[360px_1fr]">
        <div className="space-y-4">
          <Card>
            <CardHeader title="Progress" />
            <CardBody className="space-y-3 text-[13px]">
              <div>
                <div className="mb-1 flex justify-between text-xs text-fg-3">
                  <span>Searches</span>
                  <span className="tabular-nums">
                    {job.doneUnits} / {job.totalUnits}
                  </span>
                </div>
                <ProgressBar value={job.doneUnits} max={job.totalUnits} />
              </div>
              <div>
                <div className="mb-1 flex justify-between text-xs text-fg-3">
                  <span>New leads (limit)</span>
                  <span className="tabular-nums">
                    {job.createdCount} / {job.maxLeads}
                  </span>
                </div>
                <ProgressBar value={job.createdCount} max={job.maxLeads} />
              </div>
              {capReached && <p className="text-xs text-fg-3">Lead limit reached; remaining searches were skipped.</p>}
              {live && <p className="text-xs text-fg-3">Updating every few seconds. Websites and contacts are analysed in the background afterwards.</p>}
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Search parameters" />
            <CardBody className="space-y-1.5 text-[13px]">
              <p>
                <span className="text-fg-3">Industries: </span>
                {(p.industries ?? []).map((i) => INDUSTRY_CONFIG[i]?.plural ?? i).join(", ")}
              </p>
              <p>
                <span className="text-fg-3">Cities: </span>
                {(p.cities ?? []).join(", ")}
                {p.area ? ` (${p.area})` : ""}
              </p>
              {!!p.keywords?.length && (
                <p>
                  <span className="text-fg-3">Keywords: </span>
                  {p.keywords.join(", ")}
                </p>
              )}
              <p>
                <span className="text-fg-3">Filters: </span>
                {[p.minRating ? `rating ${p.minRating}+` : null, p.minReviews ? `${p.minReviews}+ reviews` : null, p.websiteFilter && p.websiteFilter !== "any" ? p.websiteFilter.replace("_", " ") : null]
                  .filter(Boolean)
                  .join(", ") || "none"}
              </p>
            </CardBody>
          </Card>
          <Card>
            <CardHeader title="Searches" description={`${plan.length} queries`} />
            <ul className="max-h-[420px] divide-y divide-border overflow-y-auto border-t border-border text-[13px]">
              {plan.map((u) => (
                <li key={u.id} className="flex items-center justify-between gap-2 px-4 py-2">
                  <div className="min-w-0">
                    <p className="truncate">
                      {u.businessType} · {u.city}
                    </p>
                    {u.error && <p className="truncate text-xs text-danger">{u.error}</p>}
                  </div>
                  <span className={cn("shrink-0 text-xs", u.status === "failed" ? "text-danger" : u.status === "done" ? "text-fg-3" : u.status === "running" ? "text-accent" : "text-fg-3")}>
                    {u.status === "done" ? `${u.fetched} found` : u.status === "running" ? "Running…" : u.status === "failed" ? "Failed" : "Pending"}
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        </div>

        <Card className="self-start">
          <div className="flex flex-wrap gap-1 border-b border-border px-3 py-2">
            {RESULT_TABS.map((t) => (
              <button
                key={t.key}
                onClick={() => {
                  setResults(null);
                  setTab(t.key);
                }}
                className={cn("h-7 rounded-md px-2.5 text-xs", tab === t.key ? "bg-surface-2 font-medium text-fg" : "text-fg-2 hover:text-fg")}
              >
                {t.label}
              </button>
            ))}
          </div>
          {results === null ? (
            <p className="px-4 py-8 text-center text-[13px] text-fg-3">Loading…</p>
          ) : results.length === 0 ? (
            <EmptyState title="Nothing here yet" description={live ? "Results appear as searches complete." : undefined} className="py-12" />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-[13px]">
                <thead className="bg-surface-2 text-left text-xs text-fg-3">
                  <tr>
                    <th className="px-4 py-2 font-medium">Business</th>
                    <th className="px-4 py-2 font-medium">Result</th>
                    <th className="px-4 py-2 font-medium">Reason / query</th>
                    <th className="px-4 py-2 font-medium">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {results.map((r) => (
                    <tr key={r.id}>
                      <td className="px-4 py-2">
                        {r.business?.lead ? (
                          <Link href={`/leads/${r.business.lead.id}`} className="font-medium hover:text-accent">
                            {r.name ?? "Unnamed"}
                          </Link>
                        ) : (
                          <span className="font-medium">{r.name ?? "—"}</span>
                        )}
                        <p className="text-xs text-fg-3">{timeAgo(r.createdAt)}</p>
                      </td>
                      <td className="px-4 py-2">
                        <Badge tone={RESULT_TONE[r.status] ?? "zinc"}>{RESULT_TABS.find((t) => t.key === r.status)?.label ?? r.status}</Badge>
                        {r.retried && <p className="mt-0.5 text-xs text-fg-3">Retried</p>}
                      </td>
                      <td className="max-w-72 px-4 py-2 text-xs text-fg-2">
                        {r.reason && <p>{r.reason}</p>}
                        {r.query && <p className="truncate text-fg-3">“{r.query}”</p>}
                      </td>
                      <td className="px-4 py-2 text-xs">
                        {r.sourceUrl ? (
                          <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">
                            {r.provider} <ExternalLink className="size-3" />
                          </a>
                        ) : (
                          r.provider
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {results.length >= 100 && <p className="px-4 py-2 text-xs text-fg-3">Showing the latest 100 results. Use “View leads” to see all leads from this job.</p>}
            </div>
          )}
        </Card>
      </div>

      <ConfirmDialog
        open={confirmCancel}
        onOpenChange={setConfirmCancel}
        title="Cancel this job?"
        description="Remaining searches are skipped. Leads already created are kept."
        destructive
        confirmLabel="Cancel job"
        onConfirm={() => act("cancel")}
      />
    </>
  );
}
