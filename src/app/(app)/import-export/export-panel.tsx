"use client";
import * as React from "react";
import Link from "next/link";
import { Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Select } from "@/components/ui/input";
import { INDUSTRIES, INDUSTRY_CONFIG, LEAD_STATUSES, LEAD_STATUS_META, WEBSITE_STATUSES, WEBSITE_STATUS_META } from "@/lib/constants";
import { timeAgo } from "@/lib/utils";

interface RecentItem {
  id: string;
  action: string;
  at: string;
  user: string;
  entity: string | null;
  changes: Record<string, unknown> | null;
}

export function ExportPanel({ recent }: { recent: RecentItem[] }) {
  const [f, setF] = React.useState({ industry: "", status: "", website: "", format: "xlsx" });
  const params = new URLSearchParams({ format: f.format });
  if (f.industry) params.set("industry", f.industry);
  if (f.status) params.set("status", f.status);
  if (f.website) params.set("website", f.website);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Export leads" description="For other filters, filter the leads list and export the selection from there." />
        <CardBody className="space-y-3">
          <Field label="Industry">
            <Select value={f.industry} onChange={(e) => setF({ ...f, industry: e.target.value })}>
              <option value="">All industries</option>
              {INDUSTRIES.map((i) => (
                <option key={i} value={i}>
                  {INDUSTRY_CONFIG[i].plural}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status">
            <Select value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
              <option value="">All statuses</option>
              {LEAD_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {LEAD_STATUS_META[s].label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Website status">
            <Select value={f.website} onChange={(e) => setF({ ...f, website: e.target.value })}>
              <option value="">Any</option>
              {WEBSITE_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {WEBSITE_STATUS_META[s].label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Format">
            <Select value={f.format} onChange={(e) => setF({ ...f, format: e.target.value })}>
              <option value="xlsx">Excel (.xlsx)</option>
              <option value="csv">CSV</option>
            </Select>
          </Field>
          <Button variant="primary" className="w-full" asChild>
            <a href={`/api/export?${params}`} download>
              <Download /> Download
            </a>
          </Button>
          <p className="text-xs text-fg-3">
            Exports include source URLs and a Do-not-contact column, and are recorded in the{" "}
            <Link href="/activities?tab=audit" className="text-accent hover:underline">
              audit log
            </Link>
            .
          </p>
        </CardBody>
      </Card>
      <Card>
        <CardHeader title="Recent imports & exports" />
        {recent.length === 0 ? (
          <p className="border-t border-border px-4 py-6 text-[13px] text-fg-3">Nothing yet.</p>
        ) : (
          <ul className="divide-y divide-border border-t border-border text-[13px]">
            {recent.map((r) => (
              <li key={r.id} className="px-4 py-2.5">
                <div className="flex justify-between gap-2">
                  <span className="truncate font-medium">{r.action === "leads.import" ? `Import · ${r.entity ?? ""}` : `Export · ${String(r.changes?.format ?? "").toUpperCase()}`}</span>
                  <span className="shrink-0 text-xs text-fg-3">{timeAgo(r.at)}</span>
                </div>
                <p className="text-xs text-fg-3">
                  {r.user} ·{" "}
                  {r.action === "leads.import"
                    ? `${r.changes?.created ?? 0} created, ${r.changes?.updated ?? 0} updated, ${r.changes?.skipped ?? 0} skipped, ${r.changes?.failed ?? 0} failed`
                    : `${r.changes?.count ?? 0} leads`}
                </p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
