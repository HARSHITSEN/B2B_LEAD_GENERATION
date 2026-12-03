"use client";
import * as React from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Bookmark, Check, Search, Trash2, X } from "lucide-react";
import { Input, Select, Checkbox } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Dropdown, DropdownContent, DropdownItem, DropdownLabel, DropdownSeparator, DropdownTrigger } from "@/components/ui/dropdown";
import { INDUSTRIES, INDUSTRY_CONFIG, LEAD_STATUSES, LEAD_STATUS_META, PRIORITIES, PRIORITY_META, WEBSITE_STATUSES, WEBSITE_STATUS_META } from "@/lib/constants";
import { api } from "@/lib/api-client";
import { cn } from "@/lib/utils";
import { useResettableState } from "@/lib/hooks";
import type { EmployeeOption } from "./dialogs";

/** Quick filters = the "advanced filters" from the spec, each a set of URL params. */
const QUICK: { label: string; params: Record<string, string> }[] = [
  { label: "No website", params: { website: "NO_WEBSITE" } },
  { label: "Website needs improvement", params: { website: "NEEDS_IMPROVEMENT" } },
  { label: "High priority", params: { priority: "HIGH" } },
  { label: "Rating 4.2+", params: { minRating: "4.2" } },
  { label: "100+ reviews", params: { minReviews: "100" } },
  { label: "Phone available", params: { hasPhone: "1" } },
  { label: "Email available", params: { hasEmail: "1" } },
  { label: "Decision-maker found", params: { hasDM: "1" } },
  { label: "Interested", params: { status: "INTERESTED" } },
  { label: "Follow-up due", params: { due: "1" } },
  { label: "Not contacted", params: { status: "NEW_LEAD,VERIFIED,NOT_CONTACTED" } },
  { label: "Converted", params: { status: "CONVERTED" } },
];

const FILTER_KEYS = ["q", "industry", "status", "website", "priority", "city", "assigned", "minScore", "minRating", "minReviews", "hasPhone", "hasEmail", "hasDM", "due", "jobId"];

interface SavedFilter {
  id: string;
  name: string;
  query: string;
}

export function LeadFilters({ employees, lockIndustry, lockStatus }: { employees: EmployeeOption[]; lockIndustry?: boolean; lockStatus?: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const urlQ = sp.get("q") ?? "";
  const [q, setQ] = useResettableState(urlQ, () => urlQ);
  const [saved, setSaved] = React.useState<SavedFilter[]>([]);
  React.useEffect(() => {
    api<SavedFilter[]>("/api/saved-filters?scope=leads").then(setSaved).catch(() => {});
  }, []);

  const push = (next: URLSearchParams) => {
    next.delete("page");
    router.push(`${pathname}${next.toString() ? `?${next}` : ""}`);
  };
  const set = (k: string, v: string | null) => {
    const next = new URLSearchParams(sp.toString());
    if (v) next.set(k, v);
    else next.delete(k);
    push(next);
  };

  // Debounced search
  React.useEffect(() => {
    const current = sp.get("q") ?? "";
    if (q === current) return;
    const t = setTimeout(() => set("q", q.trim() || null), 350);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const isQuickActive = (p: Record<string, string>) => Object.entries(p).every(([k, v]) => sp.get(k) === v);
  const toggleQuick = (p: Record<string, string>) => {
    const next = new URLSearchParams(sp.toString());
    const active = isQuickActive(p);
    for (const [k, v] of Object.entries(p)) {
      if (active) next.delete(k);
      else next.set(k, v);
    }
    push(next);
  };

  const statusSel = new Set((sp.get("status") ?? "").split(",").filter(Boolean));
  const toggleStatus = (s: string) => {
    const n = new Set(statusSel);
    if (n.has(s)) n.delete(s);
    else n.add(s);
    set("status", [...n].join(",") || null);
  };

  const activeCount = FILTER_KEYS.filter((k) => sp.get(k) && !(lockIndustry && k === "industry") && !(lockStatus && k === "status")).length;
  const currentQuery = () => {
    const n = new URLSearchParams();
    for (const k of [...FILTER_KEYS, "sort"]) if (sp.get(k)) n.set(k, sp.get(k)!);
    return n.toString();
  };

  const saveCurrent = async () => {
    const name = window.prompt("Name this filter");
    if (!name?.trim()) return;
    try {
      const f = await api<SavedFilter>("/api/saved-filters", { body: { name: name.trim(), scope: "leads", query: currentQuery() } });
      setSaved((s) => [...s, f]);
      toast.success("Filter saved");
    } catch (e) {
      toast.error((e as Error).message);
    }
  };

  return (
    <div className="mb-3 space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-fg-3" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, phone, email, contact, website…" className="pl-8" aria-label="Search leads" />
        </div>
        {!lockIndustry && (
          <Select className="w-auto" value={sp.get("industry") ?? ""} onChange={(e) => set("industry", e.target.value || null)} aria-label="Industry">
            <option value="">All industries</option>
            {INDUSTRIES.map((i) => (
              <option key={i} value={i}>
                {INDUSTRY_CONFIG[i].plural}
              </option>
            ))}
          </Select>
        )}
        {!lockStatus && (
          <Dropdown>
            <DropdownTrigger asChild>
              <Button className={cn(statusSel.size && "border-accent/50 text-accent")}>
                Status{statusSel.size ? ` · ${statusSel.size}` : ""}
              </Button>
            </DropdownTrigger>
            <DropdownContent align="start" className="max-h-96 overflow-y-auto">
              {LEAD_STATUSES.map((s) => (
                <DropdownItem
                  key={s}
                  onSelect={(e) => {
                    e.preventDefault();
                    toggleStatus(s);
                  }}
                >
                  <Checkbox readOnly checked={statusSel.has(s)} tabIndex={-1} />
                  {LEAD_STATUS_META[s].label}
                </DropdownItem>
              ))}
            </DropdownContent>
          </Dropdown>
        )}
        <Select className="w-auto" value={sp.get("website") ?? ""} onChange={(e) => set("website", e.target.value || null)} aria-label="Website status">
          <option value="">Any website status</option>
          {WEBSITE_STATUSES.map((w) => (
            <option key={w} value={w}>
              {WEBSITE_STATUS_META[w].label}
            </option>
          ))}
        </Select>
        <Select className="w-auto" value={sp.get("priority") ?? ""} onChange={(e) => set("priority", e.target.value || null)} aria-label="Priority">
          <option value="">Any priority</option>
          {PRIORITIES.map((p) => (
            <option key={p} value={p}>
              {PRIORITY_META[p].label} priority
            </option>
          ))}
        </Select>
        <Select className="w-auto" value={sp.get("assigned") ?? ""} onChange={(e) => set("assigned", e.target.value || null)} aria-label="Owner">
          <option value="">Any owner</option>
          <option value="me">Assigned to me</option>
          <option value="unassigned">Unassigned</option>
          {employees.map((e) => (
            <option key={e.id} value={e.id}>
              {e.name}
            </option>
          ))}
        </Select>
        <Input
          className="w-32"
          placeholder="City"
          defaultValue={sp.get("city") ?? ""}
          key={sp.get("city") ?? ""}
          onKeyDown={(e) => e.key === "Enter" && set("city", (e.target as HTMLInputElement).value.trim() || null)}
          onBlur={(e) => e.target.value.trim() !== (sp.get("city") ?? "") && set("city", e.target.value.trim() || null)}
          aria-label="City"
        />
        <div className="ml-auto flex items-center gap-1.5">
          {activeCount > 0 && (
            <Button
              variant="ghost"
              onClick={() => {
                const next = new URLSearchParams();
                if (sp.get("sort")) next.set("sort", sp.get("sort")!);
                if (sp.get("pageSize")) next.set("pageSize", sp.get("pageSize")!);
                push(next);
              }}
            >
              <X /> Clear {activeCount}
            </Button>
          )}
          <Dropdown>
            <DropdownTrigger asChild>
              <Button>
                <Bookmark /> Saved
              </Button>
            </DropdownTrigger>
            <DropdownContent className="w-60">
              <DropdownLabel>Saved filters</DropdownLabel>
              {saved.length === 0 && <p className="px-2 py-1.5 text-xs text-fg-3">No saved filters yet.</p>}
              {saved.map((f) => (
                <DropdownItem key={f.id} onSelect={() => router.push(`${pathname}?${f.query}`)}>
                  <span className="truncate">{f.name}</span>
                  {currentQuery() === f.query && <Check className="ml-auto" />}
                  <button
                    className="ml-auto rounded p-0.5 text-fg-3 hover:text-danger"
                    aria-label={`Delete ${f.name}`}
                    onClick={async (e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      await api(`/api/saved-filters/${f.id}`, { method: "DELETE" }).catch(() => {});
                      setSaved((s) => s.filter((x) => x.id !== f.id));
                    }}
                  >
                    <Trash2 className="size-3" />
                  </button>
                </DropdownItem>
              ))}
              <DropdownSeparator />
              <DropdownItem onSelect={saveCurrent} disabled={activeCount === 0}>
                <Bookmark /> Save current filters…
              </DropdownItem>
            </DropdownContent>
          </Dropdown>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {QUICK.filter((f) => !(lockStatus && "status" in f.params)).map((f) => {
          const active = isQuickActive(f.params);
          return (
            <button
              key={f.label}
              onClick={() => toggleQuick(f.params)}
              className={cn(
                "h-6 rounded-full border px-2.5 text-xs transition-colors",
                active ? "border-accent bg-accent-soft font-medium text-accent" : "border-border bg-surface text-fg-2 hover:border-border-strong hover:text-fg",
              )}
              aria-pressed={active}
            >
              {f.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
