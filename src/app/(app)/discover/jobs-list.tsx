"use client";
import * as React from "react";
import Link from "next/link";
import { Radar } from "lucide-react";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/feedback";
import { api } from "@/lib/api-client";
import { timeAgo } from "@/lib/utils";
import { JobStatusBadge, ProgressBar } from "./job-status";

export interface JobSummary {
  id: string;
  name: string;
  status: string;
  totalUnits: number;
  doneUnits: number;
  foundCount: number;
  createdCount: number;
  updatedCount: number;
  duplicateCount: number;
  filteredCount: number;
  failedCount: number;
  maxLeads: number;
  createdAt: string;
  createdBy: { name: string } | null;
}

export function JobsList({ initial }: { initial: JobSummary[] }) {
  const [jobs, setJobs] = React.useState(initial);
  const active = jobs.some((j) => j.status === "RUNNING" || j.status === "QUEUED");

  React.useEffect(() => {
    if (!active) return;
    const t = setInterval(() => {
      api<JobSummary[]>("/api/discovery/jobs").then(setJobs).catch(() => {});
    }, 4000);
    return () => clearInterval(t);
  }, [active]);

  return (
    <Card className="self-start">
      <CardHeader title="Discovery jobs" description="Recent jobs and their progress" />
      {jobs.length === 0 ? (
        <EmptyState icon={Radar} title="No discovery jobs yet" description="Start a job to find businesses." className="border-t border-border py-12" />
      ) : (
        <ul className="divide-y divide-border border-t border-border">
          {jobs.map((j) => (
            <li key={j.id}>
              <Link href={`/discover/jobs/${j.id}`} className="block px-4 py-3 transition-colors hover:bg-surface-hover">
                <div className="flex items-center justify-between gap-3">
                  <span className="truncate text-[13px] font-medium">{j.name}</span>
                  <JobStatusBadge status={j.status} />
                </div>
                {(j.status === "RUNNING" || j.status === "PAUSED" || j.status === "QUEUED") && (
                  <ProgressBar value={j.doneUnits} max={j.totalUnits} className="mt-2" />
                )}
                <p className="mt-1.5 text-xs text-fg-3">
                  {j.createdCount} new · {j.updatedCount + j.duplicateCount} existing · {j.filteredCount} filtered
                  {j.failedCount ? ` · ${j.failedCount} failed` : ""} · {j.doneUnits}/{j.totalUnits} searches · {timeAgo(j.createdAt)}
                  {j.createdBy ? ` by ${j.createdBy.name}` : ""}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
