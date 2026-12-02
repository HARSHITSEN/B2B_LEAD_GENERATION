import { Badge } from "@/components/ui/badge";
import type { Tone } from "@/lib/constants";

export const JOB_STATUS_META: Record<string, { label: string; tone: Tone }> = {
  QUEUED: { label: "Queued", tone: "slate" },
  RUNNING: { label: "Running", tone: "blue" },
  PAUSED: { label: "Paused", tone: "amber" },
  COMPLETED: { label: "Completed", tone: "green" },
  FAILED: { label: "Failed", tone: "red" },
  CANCELLED: { label: "Cancelled", tone: "zinc" },
};

export const JobStatusBadge = ({ status }: { status: string }) => (
  <Badge tone={JOB_STATUS_META[status]?.tone ?? "zinc"} dot>
    {JOB_STATUS_META[status]?.label ?? status}
  </Badge>
);

export function ProgressBar({ value, max, className }: { value: number; max: number; className?: string }) {
  const pct = max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 0;
  return (
    <div className={className} role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
        <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
