import { Badge } from "@/components/ui/badge";
import {
  LEAD_STATUS_META, PRIORITY_META, VERIFICATION_META, WEBSITE_STATUS_META,
  type LeadStatusKey, type PriorityKey, type WebsiteStatusKey,
} from "@/lib/constants";
import { cn } from "@/lib/utils";

export const StatusBadge = ({ status }: { status: LeadStatusKey }) => (
  <Badge tone={LEAD_STATUS_META[status].tone} dot>
    {LEAD_STATUS_META[status].label}
  </Badge>
);

export const WebsiteBadge = ({ status }: { status: WebsiteStatusKey }) => <Badge tone={WEBSITE_STATUS_META[status].tone}>{WEBSITE_STATUS_META[status].label}</Badge>;

export const PriorityBadge = ({ priority }: { priority: PriorityKey }) => <Badge tone={PRIORITY_META[priority].tone}>{PRIORITY_META[priority].label}</Badge>;

export const VerificationBadge = ({ status }: { status: "VERIFIED" | "UNVERIFIED" | "UNAVAILABLE" }) => (
  <Badge tone={VERIFICATION_META[status].tone}>{VERIFICATION_META[status].label}</Badge>
);

/** Score 0–100 shown as number + thin meter (single hue; the number carries the meaning). */
export function ScoreMeter({ score, className }: { score: number; className?: string }) {
  return (
    <div className={cn("flex items-center gap-2", className)} title={`Opportunity score ${score}/100`}>
      <span className="w-6 text-right text-[13px] font-semibold tabular-nums">{score}</span>
      <div className="h-1.5 w-12 overflow-hidden rounded-full bg-surface-hover">
        <div className="h-full rounded-full bg-[var(--series-1)]" style={{ width: `${score}%` }} />
      </div>
    </div>
  );
}
