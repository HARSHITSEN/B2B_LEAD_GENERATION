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
import { ConfirmDialog } from "./dialogs";

/** Inline status changer used in tables and the lead header. */
export function StatusSelect({ leadId, status, disabled }: { leadId: string; status: LeadStatusKey; disabled?: boolean }) {
  const router = useRouter();
  const [current, setCurrent] = useState(status);
  const [busy, setBusy] = useState(false);

  const [pending, setPending] = useState<LeadStatusKey | null>(null);

  const change = async (next: LeadStatusKey, reason: string | null = null) => {
    if (next === current) return;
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
    <>
    <ConfirmDialog
      open={!!pending}
      onOpenChange={(o) => !o && setPending(null)}
      title={pending === "LOST" ? "Mark lead as lost?" : "Mark as Do Not Contact?"}
      description={
        pending === "DO_NOT_CONTACT"
          ? "The business has opted out. Pending follow-ups will be cancelled and outreach actions blocked until the opt-out is removed."
          : "The lead moves out of the active pipeline. You can reopen it later."
      }
      reasonLabel={pending === "LOST" ? "Reason lost" : "Opt-out reason"}
      confirmLabel={pending === "LOST" ? "Mark lost" : "Mark Do Not Contact"}
      destructive
      onConfirm={async (reason) => {
        if (pending) await change(pending, reason || null);
      }}
    />
    <Dropdown>
      <DropdownTrigger asChild>
        <button className="group inline-flex items-center gap-0.5 rounded-md disabled:opacity-60" disabled={busy} aria-label={`Change status (currently ${LEAD_STATUS_META[current].label})`}>
          <StatusBadge status={current} />
          <ChevronDown className="size-3 text-fg-3 opacity-0 transition group-hover:opacity-100" />
        </button>
      </DropdownTrigger>
      <DropdownContent align="start" className="max-h-96 overflow-y-auto">
        {LEAD_STATUSES.map((s) => (
          <DropdownItem key={s} onSelect={() => (s === "LOST" || s === "DO_NOT_CONTACT" ? setPending(s) : change(s))} className={s === current ? "bg-surface-hover" : undefined}>
            <Badge tone={LEAD_STATUS_META[s].tone} dot>
              {LEAD_STATUS_META[s].label}
            </Badge>
          </DropdownItem>
        ))}
      </DropdownContent>
    </Dropdown>
    </>
  );
}
