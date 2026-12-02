"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Check, ExternalLink, Globe, Loader2, PencilLine, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Callout, EmptyState } from "@/components/ui/feedback";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/input";
import { WebsiteBadge } from "@/components/crm/badges";
import { api } from "@/lib/api-client";
import { TRI_STATE_LABELS, WEBSITE_STATUSES, WEBSITE_STATUS_META } from "@/lib/constants";
import { formatDateTime } from "@/lib/utils";
import type { LeadData } from "./lead-detail";

type Tri = "YES" | "NO" | "UNKNOWN";

export function WebsiteTab({ lead, canWrite }: { lead: LeadData; canWrite: boolean }) {
  const router = useRouter();
  const b = lead.business;
  const [running, setRunning] = React.useState(false);
  const [manualOpen, setManualOpen] = React.useState(false);
  const latest = b.analyses[0];
  const candidates = b.websites.filter((w) => w.verification === "CANDIDATE");

  const analyze = async () => {
    setRunning(true);
    try {
      const r = await api<{ status: string | null; contactsAdded: number }>(`/api/leads/${lead.id}/analyze`, { method: "POST" });
      toast.success(
        r.status ? `Analysis complete: ${WEBSITE_STATUS_META[r.status as keyof typeof WEBSITE_STATUS_META]?.label ?? r.status}${r.contactsAdded ? ` · ${r.contactsAdded} contacts found` : ""}` : "Analysis complete",
      );
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setRunning(false);
    }
  };

  const verify = async (id: string, verification: "VERIFIED" | "REJECTED") => {
    try {
      await api(`/api/websites/${id}`, { method: "PATCH", body: { verification } });
      toast.success(verification === "VERIFIED" ? "Website confirmed — contact page crawl queued" : "Candidate rejected");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
      <div className="space-y-4">
        <Card>
          <CardHeader
            title="Website status"
            description="Automated analysis of the official website. Inaccessible sites are marked Unknown or Unavailable — never “No website”."
            action={
              canWrite && (
                <div className="flex gap-2">
                  <Button onClick={() => setManualOpen(true)}>
                    <PencilLine /> Manual verification
                  </Button>
                  <Button variant="primary" onClick={analyze} loading={running}>
                    <RefreshCw /> {latest ? "Re-analyse" : "Analyse website"}
                  </Button>
                </div>
              )
            }
          />
          <CardBody>
            <div className="mb-4 flex flex-wrap items-center gap-3">
              <WebsiteBadge status={b.websiteStatus} />
              {b.websiteUrl ? (
                <a href={b.websiteUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[13px] text-accent hover:underline">
                  {b.websiteUrl} <ExternalLink className="size-3" />
                </a>
              ) : (
                <span className="text-[13px] text-fg-3">No confirmed website URL</span>
              )}
            </div>
            {running && (
              <p className="mb-3 flex items-center gap-2 text-[13px] text-fg-2">
                <Loader2 className="size-3.5 animate-spin" /> Fetching pages (robots.txt respected). This can take up to a minute…
              </p>
            )}
            {latest ? <AnalysisDetail a={latest} /> : <p className="text-[13px] text-fg-3">This website hasn&apos;t been analysed yet.</p>}
          </CardBody>
        </Card>

        {b.analyses.length > 1 && (
          <Card>
            <CardHeader title="Analysis history" />
            <div className="overflow-x-auto border-t border-border">
              <table className="w-full text-[13px]">
                <thead className="bg-surface-2 text-left text-xs text-fg-3">
                  <tr>
                    <th className="px-4 py-2 font-medium">Checked</th>
                    <th className="px-4 py-2 font-medium">Result</th>
                    <th className="px-4 py-2 font-medium">Quality</th>
                    <th className="px-4 py-2 font-medium">HTTP</th>
                    <th className="px-4 py-2 font-medium">Load</th>
                    <th className="px-4 py-2 font-medium">Type</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {b.analyses.map((a) => (
                    <tr key={a.id}>
                      <td className="px-4 py-2">{formatDateTime(a.checkedAt)}</td>
                      <td className="px-4 py-2">
                        <WebsiteBadge status={a.status} />
                      </td>
                      <td className="px-4 py-2 tabular-nums">{a.qualityScore ?? "—"}</td>
                      <td className="px-4 py-2 tabular-nums">{a.httpStatus ?? "—"}</td>
                      <td className="px-4 py-2 tabular-nums">{a.loadTimeMs != null ? `${(a.loadTimeMs / 1000).toFixed(1)}s` : "—"}</td>
                      <td className="px-4 py-2 text-fg-3">{a.isManual ? "Manual" : "Automated"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        )}
      </div>

      <div className="space-y-4">
        <Card>
          <CardHeader title="Known websites" description="Listing websites are verified; search results stay candidates until a person confirms them." />
          {b.websites.length === 0 ? (
            <EmptyState icon={Globe} title="No website on record" description="Run an analysis to search for a candidate website." className="py-8" />
          ) : (
            <ul className="divide-y divide-border border-t border-border">
              {b.websites.map((w) => (
                <li key={w.id} className="px-4 py-3 text-[13px]">
                  <div className="flex items-center justify-between gap-2">
                    <a href={w.url} target="_blank" rel="noopener noreferrer" className="truncate text-accent hover:underline">
                      {w.domain}
                    </a>
                    <Badge tone={w.verification === "VERIFIED" ? "green" : w.verification === "REJECTED" ? "red" : "amber"}>
                      {w.verification === "CANDIDATE" ? "Candidate" : w.verification === "VERIFIED" ? "Verified" : "Rejected"}
                    </Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-fg-3">
                    Source: {w.source} · {formatDateTime(w.createdAt)}
                  </p>
                  {canWrite && w.verification !== "VERIFIED" && (
                    <div className="mt-2 flex gap-1.5">
                      <Button size="sm" onClick={() => verify(w.id, "VERIFIED")}>
                        <Check /> This is their website
                      </Button>
                      {w.verification === "CANDIDATE" && (
                        <Button size="sm" variant="ghost" onClick={() => verify(w.id, "REJECTED")}>
                          <X /> Not theirs
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </Card>
        {candidates.length > 0 && (
          <Callout tone="warning" title="Unconfirmed website">
            A web search found a possible website. Confirm it before contacts are collected from it or outreach references it.
          </Callout>
        )}
      </div>

      <ManualDialog lead={lead} open={manualOpen} onOpenChange={setManualOpen} />
    </div>
  );
}

function AnalysisDetail({ a }: { a: LeadData["business"]["analyses"][number] }) {
  const issues = (a.issues as string[]) ?? [];
  const signals = (a.signals as Record<string, unknown>) ?? {};
  const items: [string, React.ReactNode][] = [
    ["Quality score", a.qualityScore != null ? `${a.qualityScore} / 100` : "—"],
    ["HTTP status", a.httpStatus ?? "—"],
    ["Load time", a.loadTimeMs != null ? `${(a.loadTimeMs / 1000).toFixed(1)}s` : "—"],
    ["SSL (HTTPS)", TRI_STATE_LABELS[a.ssl as Tri]],
    ["Mobile responsive", TRI_STATE_LABELS[a.mobileResponsive as Tri]],
    ["Online booking", TRI_STATE_LABELS[a.hasOnlineBooking as Tri]],
    ["Mobile app", TRI_STATE_LABELS[a.hasMobileApp as Tri]],
    ["PageSpeed (mobile)", typeof signals.pageSpeedScore === "number" ? `${signals.pageSpeedScore} / 100` : "Not checked"],
  ];
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-2.5 text-[13px] sm:grid-cols-4">
        {items.map(([k, v]) => (
          <div key={k}>
            <dt className="text-xs text-fg-3">{k}</dt>
            <dd className="mt-0.5 font-medium">{v}</dd>
          </div>
        ))}
      </dl>
      {issues.length > 0 && (
        <div>
          <p className="mb-1.5 text-xs font-medium text-fg-2">Issues found</p>
          <ul className="space-y-1 text-[13px]">
            {issues.map((i) => (
              <li key={i} className="flex gap-2">
                <span className="mt-1.5 size-1.5 shrink-0 rounded-full bg-[var(--warning)]" />
                {i}
              </li>
            ))}
          </ul>
        </div>
      )}
      {typeof signals.title === "string" && signals.title && (
        <p className="text-xs text-fg-3">
          Page title: <span className="text-fg-2">{signals.title}</span>
        </p>
      )}
      {a.notes && <p className="rounded-md bg-surface-2 px-3 py-2 text-[13px] text-fg-2">{a.notes}</p>}
      <p className="text-xs text-fg-3">
        {a.isManual ? "Manually verified" : "Checked automatically"} {formatDateTime(a.checkedAt)}
        {a.url ? ` · ${a.url}` : ""}
      </p>
    </div>
  );
}

function ManualDialog({ lead, open, onOpenChange }: { lead: LeadData; open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter();
  const b = lead.business;
  const init = React.useCallback(
    () => ({
      websiteUrl: b.websiteUrl ?? "",
      status: b.websiteStatus as string,
      mobileResponsive: (b.analyses[0]?.mobileResponsive ?? "UNKNOWN") as Tri,
      ssl: (b.analyses[0]?.ssl ?? "UNKNOWN") as Tri,
      hasOnlineBooking: b.hasOnlineBooking as Tri,
      hasMobileApp: b.hasMobileApp as Tri,
      notes: "",
    }),
    [b],
  );
  const [f, setF] = React.useState(init);
  const [busy, setBusy] = React.useState(false);
  React.useEffect(() => {
    if (open) setF(init());
  }, [open, init]);

  const tri = (key: "mobileResponsive" | "ssl" | "hasOnlineBooking" | "hasMobileApp", label: string) => (
    <Field label={label}>
      <Select value={f[key]} onChange={(e) => setF({ ...f, [key]: e.target.value as Tri })}>
        {(["UNKNOWN", "YES", "NO"] as const).map((v) => (
          <option key={v} value={v}>
            {TRI_STATE_LABELS[v]}
          </option>
        ))}
      </Select>
    </Field>
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        title="Manual website verification"
        description="Record what you checked by hand. This is stored as a manual analysis and is not overwritten by background checks."
        footer={
          <>
            <Button onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button
              variant="primary"
              loading={busy}
              onClick={async () => {
                setBusy(true);
                try {
                  await api(`/api/leads/${lead.id}/website`, { body: { ...f, websiteUrl: f.websiteUrl || null, notes: f.notes || null } });
                  toast.success("Website status saved");
                  onOpenChange(false);
                  router.refresh();
                } catch (e) {
                  toast.error((e as Error).message);
                } finally {
                  setBusy(false);
                }
              }}
            >
              Save
            </Button>
          </>
        }
      >
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Website URL" className="sm:col-span-2">
            <Input value={f.websiteUrl} onChange={(e) => setF({ ...f, websiteUrl: e.target.value })} placeholder="https://example.com" />
          </Field>
          <Field label="Website status" className="sm:col-span-2">
            <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
              {WEBSITE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {WEBSITE_STATUS_META[s].label}
                </option>
              ))}
            </Select>
          </Field>
          {tri("mobileResponsive", "Mobile responsive")}
          {tri("ssl", "SSL (HTTPS)")}
          {tri("hasOnlineBooking", "Online booking")}
          {tri("hasMobileApp", "Mobile app")}
          <Field label="Notes" className="sm:col-span-2">
            <Textarea value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="What did you check?" />
          </Field>
        </div>
      </DialogContent>
    </Dialog>
  );
}
