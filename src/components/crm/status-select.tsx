"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown } from "lucide-react";
import { Dropdown, DropdownContent, DropdownItem, DropdownTrigger } from "@/components/ui/dropdown";
import { StatusBadge } from "./badges";
import { LEAD_STATUSES, LEAD_STATUS_META, type LeadStatusKey } from "@/lib/constants";
import { api } from "@/lib/api-client";
import { Badge } from "@/components/ui/badge";

/** Inline status changer used in tables and the lead header. */
export function StatusSelect({ leadId, status, disabled }: { leadId: string; status: LeadStatusKey; disabled?: boolean }) {
  const router = useRouter();
  const [current, setCurrent] = useState(status);
  const [busy, setBusy] = useState(false);

  const change = async (next: LeadStatusKey) => {
    if (next === current) return;
    let reason: string | null = null;
    if (next === "LOST" || next === "DO_NOT_CONTACT") {
      reason = window.prompt(next === "LOST" ? "Reason the deal was lost (optional)" : "Opt-out reason (optional)") ?? null;
    }
    const prev = current;
    setCurrent(next);
    setBusy(true);
    try {
      await api(`/api/leads/${leadId}/status`, { method: "POST", body: { status: next, reason } });
      toast.success(`Status changed to ${LEAD_STATUS_META[next].label}`);
      router.refresh();
    } catch (e) {
      setCurrent(prev);
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (disabled) return <StatusBadge status={current} />;
  return (
    <Dropdown>
      <DropdownTrigger asChild>
        <button className="group inline-flex items-center gap-0.5 rounded-md disabled:opacity-60" disabled={busy} aria-label={`Change status (currently ${LEAD_STATUS_META[current].label})`}>
          <StatusBadge status={current} />
          <ChevronDown className="size-3 text-fg-3 opacity-0 transition group-hover:opacity-100" />
        </button>
      </DropdownTrigger>
      <DropdownContent align="start" className="max-h-96 overflow-y-auto">
        {LEAD_STATUSES.map((s) => (
          <DropdownItem key={s} onSelect={() => change(s)} className={s === current ? "bg-surface-hover" : undefined}>
            <Badge tone={LEAD_STATUS_META[s].tone} dot>
              {LEAD_STATUS_META[s].label}
            </Badge>
          </DropdownItem>
        ))}
      </DropdownContent>
    </Dropdown>
  );
}
