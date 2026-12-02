"use client";
import * as React from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ArrowLeft, FileSpreadsheet, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Callout } from "@/components/ui/feedback";
import { Field, Input, Select } from "@/components/ui/input";
import type { EmployeeOption } from "@/components/crm/dialogs";
import { api } from "@/lib/api-client";
import { INDUSTRIES, INDUSTRY_CONFIG } from "@/lib/constants";
import { cn } from "@/lib/utils";

interface FieldDef {
  key: string;
  label: string;
  required: boolean;
}
interface RowResult {
  row: number;
  name: string;
  outcome: string;
  messages: string[];
  leadId?: string;
}
interface Preview {
  fileName: string;
  headers: string[];
  mapping: Record<string, string>;
  fields: FieldDef[];
  sample: Record<string, string>[];
  summary: { total: number; create: number; duplicate: number; invalid: number; warnings: number };
  rows: RowResult[];
}
interface CommitResult {
  summary: { total: number; created: number; updated: number; skipped: number; failed: number };
  rows: RowResult[];
}

const OUTCOME: Record<string, { label: string; tone: "green" | "blue" | "zinc" | "amber" | "red" }> = {
  create: { label: "Will create", tone: "green" },
  duplicate: { label: "Duplicate", tone: "amber" },
  invalid: { label: "Invalid", tone: "red" },
  created: { label: "Created", tone: "green" },
  updated: { label: "Updated", tone: "blue" },
  skipped: { label: "Skipped", tone: "zinc" },
  failed: { label: "Failed", tone: "red" },
};

export function ImportWizard({ employees }: { employees: EmployeeOption[] }) {
  const [file, setFile] = React.useState<File | null>(null);
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const [mapping, setMapping] = React.useState<Record<string, string>>({});
  const [opts, setOpts] = React.useState({ defaultIndustry: "", defaultCity: "", duplicateMode: "skip", assignedEmployeeId: "", sourceName: "" });
  const [busy, setBusy] = React.useState<"preview" | "commit" | null>(null);
  const [result, setResult] = React.useState<CommitResult | null>(null);
  const [rowFilter, setRowFilter] = React.useState<string>("issues");
  const inputRef = React.useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = React.useState(false);

  const body = (f: File, withMapping: boolean) => {
    const fd = new FormData();
    fd.append("file", f);
    fd.append(
      "options",
      JSON.stringify({
        mapping: withMapping ? mapping : undefined,
        defaultIndustry: opts.defaultIndustry || null,
        defaultCity: opts.defaultCity || null,
        duplicateMode: opts.duplicateMode,
        assignedEmployeeId: opts.assignedEmployeeId || null,
        sourceName: opts.sourceName || undefined,
      }),
    );
    return fd;
  };

  const runPreview = async (f: File, withMapping: boolean) => {
    setBusy("preview");
    setResult(null);
    try {
      const p = await api<Preview>("/api/import/preview", { body: body(f, withMapping) });
      setPreview(p);
      setMapping(p.mapping);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!/\.(csv|xlsx)$/i.test(f.name)) return toast.error("Choose a .csv or .xlsx file");
    setFile(f);
    setPreview(null);
    runPreview(f, false);
  };

  const commit = async () => {
    if (!file) return;
    setBusy("commit");
    try {
      const r = await api<CommitResult>("/api/import/commit", { body: body(file, true) });
      setResult(r);
      toast.success(`Import finished: ${r.summary.created} created, ${r.summary.updated} updated`);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const reset = () => {
    setFile(null);
    setPreview(null);
    setResult(null);
    setMapping({});
    if (inputRef.current) inputRef.current.value = "";
  };

  const missingRequired = preview?.fields.filter((f) => f.required && !mapping[f.key] && !(f.key === "city" && opts.defaultCity)) ?? [];
  const industryUnresolved = !mapping.industry && !opts.defaultIndustry;

  if (result) {
    const s = result.summary;
    return (
      <Card className="self-start">
        <CardHeader title="Import complete" description={file?.name} />
        <CardBody className="space-y-4">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ["Created", s.created],
              ["Updated", s.updated],
              ["Skipped", s.skipped],
              ["Failed", s.failed],
            ].map(([l, v]) => (
              <div key={l as string} className="rounded-lg border border-border px-3 py-2">
                <p className="text-xs text-fg-3">{l}</p>
                <p className="text-xl font-semibold tabular-nums">{v}</p>
              </div>
            ))}
          </div>
          {result.rows.length > 0 && <RowTable rows={result.rows} />}
          <div className="flex gap-2">
            <Button variant="primary" asChild>
              <Link href="/leads?sort=created:desc">View leads</Link>
            </Button>
            <Button onClick={reset}>Import another file</Button>
          </div>
        </CardBody>
      </Card>
    );
  }

  return (
    <Card className="self-start">
      <CardHeader
        title="Import leads"
        description="CSV or Excel (.xlsx), up to 5,000 rows. The first row must contain column names."
        action={
          preview && (
            <Button size="sm" variant="ghost" onClick={reset}>
              <ArrowLeft /> Choose another file
            </Button>
          )
        }
      />
      <CardBody className="space-y-5">
        {!preview && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              pick(e.dataTransfer.files[0]);
            }}
            disabled={busy === "preview"}
            className={cn(
              "flex w-full flex-col items-center gap-2 rounded-xl border-2 border-dashed px-6 py-12 text-center transition-colors",
              dragging ? "border-accent bg-accent-soft" : "border-border hover:border-border-strong",
            )}
          >
            <Upload className="size-6 text-fg-3" />
            <span className="text-[13px] font-medium">{busy === "preview" ? "Reading file…" : "Drop a file here or click to choose"}</span>
            <span className="text-xs text-fg-3">Columns are matched automatically; you can adjust the mapping next.</span>
          </button>
        )}
        <input ref={inputRef} type="file" accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="hidden" onChange={(e) => pick(e.target.files?.[0])} />

        {preview && (
          <>
            <div className="flex items-center gap-2 text-[13px]">
              <FileSpreadsheet className="size-4 text-fg-3" />
              <span className="font-medium">{preview.fileName}</span>
              <span className="text-fg-3">
                · {preview.summary.total} rows · {preview.headers.length} columns
              </span>
            </div>

            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-fg-3">1 · Map columns</h3>
              <div className="grid gap-x-4 gap-y-2 sm:grid-cols-2">
                {preview.fields.map((f) => (
                  <div key={f.key} className="flex items-center gap-2">
                    <label className="w-40 shrink-0 text-[13px]">
                      {f.label}
                      {f.required && <span className="text-danger"> *</span>}
                    </label>
                    <Select
                      value={mapping[f.key] ?? ""}
                      onChange={(e) => setMapping((m) => ({ ...m, [f.key]: e.target.value }))}
                      className={cn(!mapping[f.key] && "text-fg-3")}
                      aria-label={`Column for ${f.label}`}
                    >
                      <option value="">— Not imported —</option>
                      {preview.headers.map((h) => (
                        <option key={h} value={h}>
                          {h}
                          {preview.sample[0]?.[h] ? ` (e.g. ${preview.sample[0][h].slice(0, 24)})` : ""}
                        </option>
                      ))}
                    </Select>
                  </div>
                ))}
              </div>
            </section>

            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-fg-3">2 · Options</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Default industry" hint="Used when the row has no recognisable industry">
                  <Select value={opts.defaultIndustry} onChange={(e) => setOpts({ ...opts, defaultIndustry: e.target.value })}>
                    <option value="">None</option>
                    {INDUSTRIES.map((i) => (
                      <option key={i} value={i}>
                        {INDUSTRY_CONFIG[i].label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Default city" hint="Used when the row has no city">
                  <Input value={opts.defaultCity} onChange={(e) => setOpts({ ...opts, defaultCity: e.target.value })} />
                </Field>
                <Field label="When a business already exists">
                  <Select value={opts.duplicateMode} onChange={(e) => setOpts({ ...opts, duplicateMode: e.target.value })}>
                    <option value="skip">Skip it</option>
                    <option value="update">Fill in missing details (never overwrite)</option>
                  </Select>
                </Field>
                <Field label="Assign new leads to">
                  <Select value={opts.assignedEmployeeId} onChange={(e) => setOpts({ ...opts, assignedEmployeeId: e.target.value })}>
                    <option value="">Unassigned</option>
                    {employees.map((e) => (
                      <option key={e.id} value={e.id}>
                        {e.name}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Source name" hint="Where this list came from, e.g. “Trade fair 2026”" className="sm:col-span-2">
                  <Input value={opts.sourceName} onChange={(e) => setOpts({ ...opts, sourceName: e.target.value })} placeholder={`import:${preview.fileName}`} />
                </Field>
              </div>
              <div className="mt-3 flex justify-end">
                <Button onClick={() => file && runPreview(file, true)} loading={busy === "preview"}>
                  Re-check with these settings
                </Button>
              </div>
            </section>

            <section>
              <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-fg-3">3 · Preview</h3>
              <div className="mb-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  ["Ready to create", preview.summary.create, "text-[var(--success)]"],
                  ["Duplicates", preview.summary.duplicate, ""],
                  ["Invalid", preview.summary.invalid, preview.summary.invalid ? "text-danger" : ""],
                  ["With warnings", preview.summary.warnings, ""],
                ].map(([l, v, c]) => (
                  <div key={l as string} className="rounded-lg border border-border px-3 py-2">
                    <p className="text-xs text-fg-3">{l}</p>
                    <p className={cn("text-xl font-semibold tabular-nums", c as string)}>{v}</p>
                  </div>
                ))}
              </div>
              <div className="mb-2 flex gap-1 text-xs">
                {[
                  ["issues", "Problems"],
                  ["all", "All rows"],
                ].map(([k, l]) => (
                  <button key={k} onClick={() => setRowFilter(k)} className={cn("h-7 rounded-md px-2.5", rowFilter === k ? "bg-surface-2 font-medium" : "text-fg-2 hover:text-fg")}>
                    {l}
                  </button>
                ))}
              </div>
              <RowTable rows={rowFilter === "all" ? preview.rows : preview.rows.filter((r) => r.outcome !== "create" || r.messages.length)} />
              {preview.summary.total > preview.rows.length && <p className="mt-1 text-xs text-fg-3">Showing the first {preview.rows.length} rows; all {preview.summary.total} are processed.</p>}
            </section>

            {(missingRequired.length > 0 || industryUnresolved) && (
              <Callout tone="warning">
                {missingRequired.length > 0 && <>Map {missingRequired.map((f) => f.label).join(", ")}. </>}
                {industryUnresolved && <>Map an Industry column or choose a default industry. </>}
                Then press “Re-check”.
              </Callout>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <p className="text-xs text-fg-3">
                {opts.duplicateMode === "skip" ? "Duplicates will be skipped." : "Duplicates will get missing fields filled in; existing values are kept."} Invalid rows are not imported.
              </p>
              <Button variant="primary" onClick={commit} loading={busy === "commit"} disabled={!!busy || preview.summary.create + (opts.duplicateMode === "update" ? preview.summary.duplicate : 0) === 0}>
                Import {preview.summary.create + (opts.duplicateMode === "update" ? preview.summary.duplicate : 0)} rows
              </Button>
            </div>
          </>
        )}
      </CardBody>
    </Card>
  );
}

function RowTable({ rows }: { rows: RowResult[] }) {
  if (!rows.length) return <p className="rounded-lg border border-border px-4 py-6 text-center text-[13px] text-fg-3">No problems found.</p>;
  return (
    <div className="max-h-80 overflow-auto rounded-lg border border-border">
      <table className="w-full text-[13px]">
        <thead className="sticky top-0 bg-surface-2 text-left text-xs text-fg-3">
          <tr>
            <th className="px-3 py-1.5 font-medium">Row</th>
            <th className="px-3 py-1.5 font-medium">Business</th>
            <th className="px-3 py-1.5 font-medium">Result</th>
            <th className="px-3 py-1.5 font-medium">Details</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((r) => (
            <tr key={r.row} className="align-top">
              <td className="px-3 py-1.5 tabular-nums text-fg-3">{r.row + 1}</td>
              <td className="px-3 py-1.5">
                {r.leadId ? (
                  <Link href={`/leads/${r.leadId}`} className="hover:text-accent">
                    {r.name || "—"}
                  </Link>
                ) : (
                  r.name || "—"
                )}
              </td>
              <td className="px-3 py-1.5">
                <Badge tone={OUTCOME[r.outcome]?.tone ?? "zinc"}>{OUTCOME[r.outcome]?.label ?? r.outcome}</Badge>
              </td>
              <td className="px-3 py-1.5 text-xs text-fg-2">{r.messages.join(" · ") || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
