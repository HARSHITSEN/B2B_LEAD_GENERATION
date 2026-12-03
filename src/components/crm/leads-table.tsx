"use client";
import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowDown, ArrowUp, ArrowUpDown, CalendarPlus, CheckCircle2, ChevronLeft, ChevronRight, Download, Eye, Globe, MoreHorizontal, Pencil,
  PhoneCall, ScanSearch, Sparkles, StickyNote, Trash2, Trophy, UserPlus, XCircle, Ban, Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox, Select } from "@/components/ui/input";
import {
  Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownSub, DropdownSubContent, DropdownSubTrigger, DropdownTrigger,
} from "@/components/ui/dropdown";
import { EmptyState } from "@/components/ui/feedback";
import { Tooltip } from "@/components/ui/tooltip";
import { ScoreMeter, WebsiteBadge, PriorityBadge } from "./badges";
import { StatusSelect } from "./status-select";
import { ConfirmDialog, FollowUpDialog, NoteDialog, type EmployeeOption } from "./dialogs";
import { api } from "@/lib/api-client";
import { downloadUrl, useResettableState } from "@/lib/hooks";
import { INDUSTRY_CONFIG, LEAD_STATUSES, LEAD_STATUS_META, leadNumber, type IndustryKey, type LeadStatusKey, type PriorityKey, type WebsiteStatusKey } from "@/lib/constants";
import { formatPhone } from "@/lib/normalize";
import { cn, formatDate, formatNumber } from "@/lib/utils";

export interface LeadRow {
  id: string;
  number: number;
  status: LeadStatusKey;
  priority: PriorityKey;
  score: number;
  nextFollowUpAt: string | null;
  lastContactedAt: string | null;
  doNotContact: boolean;
  assignedEmployee: { id: string; name: string } | null;
  business: {
    id: string;
    name: string;
    industry: IndustryKey;
    category: string | null;
    city: string | null;
    phone: string | null;
    normalizedPhone: string | null;
    email: string | null;
    websiteUrl: string | null;
    websiteStatus: WebsiteStatusKey;
    rating: number | null;
    reviewCount: number | null;
    contacts: { name: string | null; designation: string | null }[];
  };
}

interface Props {
  rows: LeadRow[];
  total: number;
  page: number;
  pageSize: number;
  employees: EmployeeOption[];
  permissions: { write: boolean; delete: boolean; assign: boolean; export: boolean };
  emptyAction?: React.ReactNode;
}

const COLUMNS: { key: string; label: string; sort?: string; className?: string }[] = [
  { key: "business", label: "Business", sort: "name" },
  { key: "status", label: "Status" },
  { key: "score", label: "Score", sort: "score" },
  { key: "website", label: "Website" },
  { key: "contact", label: "Contact", className: "hidden xl:table-cell" },
  { key: "city", label: "City", sort: "city", className: "hidden lg:table-cell" },
  { key: "rating", label: "Rating", sort: "reviews", className: "hidden md:table-cell" },
  { key: "owner", label: "Owner", className: "hidden 2xl:table-cell" },
  { key: "followup", label: "Next follow-up", sort: "followup", className: "hidden lg:table-cell" },
];

export function LeadsTable({ rows, total, page, pageSize, employees, permissions, emptyAction }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [selected, setSelected] = useResettableState<Set<string>>(rows, () => new Set());
  const [followUpFor, setFollowUpFor] = React.useState<LeadRow | null>(null);
  const [noteFor, setNoteFor] = React.useState<string | null>(null);
  const [confirm, setConfirm] = React.useState<null | { kind: "delete" | "bulk-delete" | "LOST" | "DO_NOT_CONTACT"; lead?: LeadRow }>(null);
  const [busy, setBusy] = React.useState(false);


  const [sortField, sortDir] = (sp.get("sort") ?? "score:desc").split(":");
  const setParam = (updates: Record<string, string | null>) => {
    const next = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (v === null || v === "") next.delete(k);
      else next.set(k, v);
    }
    router.push(`${pathname}?${next.toString()}`);
  };

  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(rows.map((r) => r.id)));
  const toggle = (id: string) =>
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });

  const setStatus = async (lead: LeadRow, status: LeadStatusKey, reason?: string) => {
    try {
      await api(`/api/leads/${lead.id}/status`, { body: { status, reason: reason || null } });
      toast.success(`${lead.business.name}: ${LEAD_STATUS_META[status].label}`);
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  const bulk = async (body: Record<string, unknown>, success: (r: Record<string, unknown>) => string) => {
    setBusy(true);
    try {
      const r = await api<Record<string, unknown>>("/api/leads/bulk", { body: { ...body, ids: [...selected] } });
      toast.success(success(r));
      if (Array.isArray(r.errors) && r.errors.length) toast.warning(String(r.errors[0]));
      setSelected(new Set());
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const exportSelected = (format: "csv" | "xlsx") => {
    const ids = [...selected].join(",");
    downloadUrl(`/api/export?format=${format}&ids=${encodeURIComponent(ids)}`);
  };

  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);

  return (
    <div className="rounded-[var(--radius-card)] border border-border bg-surface shadow-card">
      {/* Bulk action bar */}
      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-accent-soft/60 px-3 py-2">
          <span className="text-[13px] font-medium">{selected.size} selected</span>
          <span className="mx-1 h-4 w-px bg-border" />
          {permissions.write && (
            <Dropdown>
              <DropdownTrigger asChild>
                <Button size="sm" disabled={busy}>
                  Update status
                </Button>
              </DropdownTrigger>
              <DropdownContent align="start" className="max-h-80 overflow-y-auto">
                {LEAD_STATUSES.map((s) => (
                  <DropdownItem key={s} onSelect={() => bulk({ action: "status", status: s }, (r) => `${r.updated} lead(s) updated${Number(r.skipped) ? `, ${r.skipped} skipped` : ""}`)}>
                    {LEAD_STATUS_META[s].label}
                  </DropdownItem>
                ))}
              </DropdownContent>
            </Dropdown>
          )}
          {permissions.assign && (
            <Dropdown>
              <DropdownTrigger asChild>
                <Button size="sm" disabled={busy}>
                  <UserPlus /> Assign
                </Button>
              </DropdownTrigger>
              <DropdownContent align="start" className="max-h-80 overflow-y-auto">
                <DropdownItem onSelect={() => bulk({ action: "assign", employeeId: null }, (r) => `${r.updated} lead(s) unassigned`)}>Unassign</DropdownItem>
                <DropdownSeparator />
                {employees.map((e) => (
                  <DropdownItem key={e.id} onSelect={() => bulk({ action: "assign", employeeId: e.id }, (r) => `${r.updated} lead(s) assigned to ${e.name}`)}>
                    {e.name}
                  </DropdownItem>
                ))}
              </DropdownContent>
            </Dropdown>
          )}
          {permissions.write && (
            <Button size="sm" disabled={busy} onClick={() => bulk({ action: "analyze" }, (r) => `${r.queued} lead(s) queued for website & contact analysis`)}>
              <ScanSearch /> Analyse websites
            </Button>
          )}
          {permissions.export && (
            <Dropdown>
              <DropdownTrigger asChild>
                <Button size="sm">
                  <Download /> Export
                </Button>
              </DropdownTrigger>
              <DropdownContent align="start">
                <DropdownItem onSelect={() => exportSelected("csv")}>CSV</DropdownItem>
                <DropdownItem onSelect={() => exportSelected("xlsx")}>Excel (.xlsx)</DropdownItem>
              </DropdownContent>
            </Dropdown>
          )}
          {permissions.delete && (
            <Button size="sm" variant="danger-ghost" disabled={busy} onClick={() => setConfirm({ kind: "bulk-delete" })}>
              <Trash2 /> Delete
            </Button>
          )}
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setSelected(new Set())}>
            Clear selection
          </Button>
        </div>
      )}

      {rows.length === 0 ? (
        <EmptyState icon={Users} title="No leads match" description="Try removing some filters, or discover / import new businesses." action={emptyAction} />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-[13px]">
            <thead>
              <tr className="border-b border-border text-left text-xs text-fg-3">
                <th className="w-9 py-2.5 pl-3">
                  <Checkbox checked={allSelected} indeterminate={!allSelected && selected.size > 0} onChange={toggleAll} aria-label="Select all on page" />
                </th>
                {COLUMNS.map((c) => (
                  <th key={c.key} className={cn("whitespace-nowrap px-3 py-2.5 font-medium", c.className)}>
                    {c.sort ? (
                      <button
                        className="inline-flex items-center gap-1 hover:text-fg"
                        onClick={() => setParam({ sort: `${c.sort}:${sortField === c.sort && sortDir === "desc" ? "asc" : "desc"}`, page: null })}
                      >
                        {c.label}
                        {sortField === c.sort ? sortDir === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" /> : <ArrowUpDown className="size-3 opacity-40" />}
                      </button>
                    ) : (
                      c.label
                    )}
                  </th>
                ))}
                <th className="w-10" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const dm = r.business.contacts[0];
                const due = r.nextFollowUpAt && new Date(r.nextFollowUpAt) <= new Date(new Date().setHours(23, 59, 59, 999));
                return (
                  <tr key={r.id} className={cn("group border-b border-border/70 last:border-0 hover:bg-surface-hover/50", selected.has(r.id) && "bg-accent-soft/40")}>
                    <td className="py-2 pl-3">
                      <Checkbox checked={selected.has(r.id)} onChange={() => toggle(r.id)} aria-label={`Select ${r.business.name}`} />
                    </td>
                    <td className="max-w-[300px] px-3 py-2">
                      <Link href={`/leads/${r.id}`} className="block truncate font-medium text-fg hover:text-accent">
                        {r.business.name}
                      </Link>
                      <div className="mt-0.5 flex items-center gap-1.5 text-xs text-fg-3">
                        <span>{INDUSTRY_CONFIG[r.business.industry].label}</span>
                        {r.business.category && <span className="truncate">· {r.business.category}</span>}
                        <span className="hidden font-mono text-[10.5px] sm:inline">· {leadNumber(r.number)}</span>
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <StatusSelect leadId={r.id} status={r.status} disabled={!permissions.write} />
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-2">
                        <ScoreMeter score={r.score} />
                        {r.priority === "HIGH" && <PriorityBadge priority="HIGH" />}
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1.5">
                        <WebsiteBadge status={r.business.websiteStatus} />
                        {r.business.websiteUrl && (
                          <Tooltip content={r.business.websiteUrl}>
                            <a href={r.business.websiteUrl} target="_blank" rel="noopener noreferrer" className="text-fg-3 hover:text-fg" aria-label="Open website">
                              <Globe className="size-3.5" />
                            </a>
                          </Tooltip>
                        )}
                      </div>
                    </td>
                    <td className="hidden px-3 py-2 xl:table-cell">
                      {dm?.name ? (
                        <div className="max-w-[180px]">
                          <p className="truncate">{dm.name}</p>
                          <p className="truncate text-xs text-fg-3">{dm.designation ?? "Decision-maker"}</p>
                        </div>
                      ) : r.business.normalizedPhone ? (
                        <span className="text-xs tabular-nums text-fg-2">{formatPhone(r.business.normalizedPhone)}</span>
                      ) : (
                        <span className="text-xs text-fg-3">—</span>
                      )}
                    </td>
                    <td className="hidden px-3 py-2 text-fg-2 lg:table-cell">{r.business.city ?? "—"}</td>
                    <td className="hidden whitespace-nowrap px-3 py-2 md:table-cell">
                      {r.business.rating != null ? (
                        <span className="tabular-nums">
                          {r.business.rating.toFixed(1)} <span className="text-xs text-fg-3">({formatNumber(r.business.reviewCount ?? 0)})</span>
                        </span>
                      ) : (
                        <span className="text-fg-3">—</span>
                      )}
                    </td>
                    <td className="hidden px-3 py-2 text-fg-2 2xl:table-cell">{r.assignedEmployee?.name ?? <span className="text-fg-3">Unassigned</span>}</td>
                    <td className="hidden whitespace-nowrap px-3 py-2 lg:table-cell">
                      {r.nextFollowUpAt ? <span className={cn("text-xs tabular-nums", due ? "font-medium text-danger" : "text-fg-2")}>{formatDate(r.nextFollowUpAt)}</span> : <span className="text-xs text-fg-3">—</span>}
                    </td>
                    <td className="pr-2">
                      <RowActions
                        lead={r}
                        employees={employees}
                        permissions={permissions}
                        onStatus={(s) => (s === "LOST" || s === "DO_NOT_CONTACT" ? setConfirm({ kind: s, lead: r }) : setStatus(r, s))}
                        onFollowUp={() => setFollowUpFor(r)}
                        onNote={() => setNoteFor(r.id)}
                        onDelete={() => setConfirm({ kind: "delete", lead: r })}
                      />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border px-3 py-2 text-xs text-fg-3">
        <span>
          {from}–{to} of {formatNumber(total)}
        </span>
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5">
            Rows
            <Select className="h-7 w-16 text-xs" value={pageSize} onChange={(e) => setParam({ pageSize: e.target.value, page: null })}>
              {[25, 50, 100, 200].map((n) => (
                <option key={n}>{n}</option>
              ))}
            </Select>
          </label>
          <Button size="icon-sm" variant="ghost" disabled={page <= 1} onClick={() => setParam({ page: String(page - 1) })} aria-label="Previous page">
            <ChevronLeft />
          </Button>
          <span className="tabular-nums">
            {page} / {pages}
          </span>
          <Button size="icon-sm" variant="ghost" disabled={page >= pages} onClick={() => setParam({ page: String(page + 1) })} aria-label="Next page">
            <ChevronRight />
          </Button>
        </div>
      </div>

      {followUpFor && (
        <FollowUpDialog
          leadId={followUpFor.id}
          open={!!followUpFor}
          onOpenChange={(o) => !o && setFollowUpFor(null)}
          employees={employees}
          defaultContact={followUpFor.business.contacts[0]?.name}
          defaultEmployeeId={followUpFor.assignedEmployee?.id}
        />
      )}
      {noteFor && <NoteDialog leadId={noteFor} open={!!noteFor} onOpenChange={(o) => !o && setNoteFor(null)} />}
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(o) => !o && setConfirm(null)}
        title={
          confirm?.kind === "bulk-delete"
            ? `Delete ${selected.size} lead(s)?`
            : confirm?.kind === "delete"
              ? `Delete ${confirm.lead?.business.name}?`
              : confirm?.kind === "LOST"
                ? "Mark lead as lost?"
                : "Mark as Do Not Contact?"
        }
        description={
          confirm?.kind === "delete" || confirm?.kind === "bulk-delete"
            ? "Leads are soft-deleted: they disappear from lists and reports but stay recoverable by an admin. History is preserved."
            : confirm?.kind === "DO_NOT_CONTACT"
              ? "The business has opted out. Pending follow-ups will be cancelled and outreach blocked."
              : "The lead moves out of the active pipeline."
        }
        reasonLabel={confirm?.kind === "LOST" ? "Reason lost" : confirm?.kind === "DO_NOT_CONTACT" ? "Opt-out reason" : undefined}
        destructive
        confirmLabel={confirm?.kind?.includes("delete") ? "Delete" : "Confirm"}
        onConfirm={async (reason) => {
          if (!confirm) return;
          if (confirm.kind === "bulk-delete") await bulk({ action: "delete", confirm: true }, (r) => `${r.deleted} lead(s) deleted`);
          else if (confirm.kind === "delete" && confirm.lead) {
            await api(`/api/leads/${confirm.lead.id}`, { method: "DELETE" });
            toast.success("Lead deleted");
            router.refresh();
          } else if (confirm.lead) await setStatus(confirm.lead, confirm.kind as LeadStatusKey, reason);
        }}
      />
    </div>
  );
}

function RowActions({
  lead,
  employees,
  permissions,
  onStatus,
  onFollowUp,
  onNote,
  onDelete,
}: {
  lead: LeadRow;
  employees: EmployeeOption[];
  permissions: Props["permissions"];
  onStatus: (s: LeadStatusKey) => void;
  onFollowUp: () => void;
  onNote: () => void;
  onDelete: () => void;
}) {
  const router = useRouter();
  const assign = async (employeeId: string | null) => {
    try {
      await api(`/api/leads/${lead.id}`, { method: "PATCH", body: { assignedEmployeeId: employeeId } });
      toast.success(employeeId ? "Lead assigned" : "Lead unassigned");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    }
  };
  return (
    <Dropdown>
      <DropdownTrigger asChild>
        <Button variant="ghost" size="icon-sm" aria-label={`Actions for ${lead.business.name}`} className="opacity-60 group-hover:opacity-100">
          <MoreHorizontal />
        </Button>
      </DropdownTrigger>
      <DropdownContent className="w-52">
        <DropdownItem onSelect={() => router.push(`/leads/${lead.id}`)}>
          <Eye /> View details
        </DropdownItem>
        {permissions.write && (
          <>
            <DropdownItem onSelect={() => router.push(`/leads/${lead.id}?edit=1`)}>
              <Pencil /> Edit lead
            </DropdownItem>
            <DropdownSeparator />
            <DropdownLabel>Update</DropdownLabel>
            <DropdownItem onSelect={() => onStatus("VERIFIED")}>
              <CheckCircle2 /> Mark as verified
            </DropdownItem>
            <DropdownItem onSelect={() => onStatus("CONTACTED")} disabled={lead.doNotContact}>
              <PhoneCall /> Mark as contacted
            </DropdownItem>
            <DropdownItem onSelect={() => onStatus("INTERESTED")} disabled={lead.doNotContact}>
              <Sparkles /> Mark as interested
            </DropdownItem>
            <DropdownItem onSelect={onFollowUp} disabled={lead.doNotContact}>
              <CalendarPlus /> Schedule follow-up
            </DropdownItem>
            <DropdownItem onSelect={onNote}>
              <StickyNote /> Add note
            </DropdownItem>
            <DropdownItem onSelect={() => router.push(`/leads/${lead.id}?tab=meetings&new=meeting`)} disabled={lead.doNotContact}>
              <CalendarPlus /> Add meeting
            </DropdownItem>
            <DropdownItem onSelect={() => router.push(`/leads/${lead.id}?tab=opportunities&new=proposal`)}>
              <Pencil /> Add proposal
            </DropdownItem>
            {permissions.assign && (
              <DropdownSub>
                <DropdownSubTrigger>
                  <UserPlus /> Assign employee
                </DropdownSubTrigger>
                <DropdownSubContent>
                  <DropdownItem onSelect={() => assign(null)}>Unassigned</DropdownItem>
                  {employees.map((e) => (
                    <DropdownItem key={e.id} onSelect={() => assign(e.id)}>
                      {e.name}
                      {lead.assignedEmployee?.id === e.id && <CheckCircle2 className="ml-auto" />}
                    </DropdownItem>
                  ))}
                </DropdownSubContent>
              </DropdownSub>
            )}
            <DropdownSeparator />
            <DropdownItem onSelect={() => onStatus("CONVERTED")}>
              <Trophy /> Mark as converted
            </DropdownItem>
            <DropdownItem onSelect={() => onStatus("LOST")}>
              <XCircle /> Mark as lost
            </DropdownItem>
            <DropdownItem onSelect={() => onStatus("DO_NOT_CONTACT")}>
              <Ban /> Do not contact
            </DropdownItem>
          </>
        )}
        {permissions.delete && (
          <>
            <DropdownSeparator />
            <DropdownItem destructive onSelect={onDelete}>
              <Trash2 /> Delete lead
            </DropdownItem>
          </>
        )}
      </DropdownContent>
    </Dropdown>
  );
}
