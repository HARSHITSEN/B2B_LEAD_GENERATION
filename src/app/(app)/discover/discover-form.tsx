"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Radar, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Checkbox, Field, Input, Select } from "@/components/ui/input";
import { api, ApiError } from "@/lib/api-client";
import { INDUSTRIES, INDUSTRY_CONFIG, INDIAN_STATES, type IndustryKey } from "@/lib/constants";
import { cn } from "@/lib/utils";

/** Token input: type and press Enter or comma to add; paste a comma/newline list to add many. */
function TokenInput({ values, onChange, placeholder, max }: { values: string[]; onChange: (v: string[]) => void; placeholder?: string; max?: number }) {
  const [text, setText] = React.useState("");
  const add = (raw: string) => {
    const parts = raw
      .split(/[,\n]/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!parts.length) return;
    const next = [...values];
    for (const p of parts) if (!next.some((v) => v.toLowerCase() === p.toLowerCase())) next.push(p);
    onChange(max ? next.slice(0, max) : next);
    setText("");
  };
  return (
    <div className="flex min-h-8 flex-wrap items-center gap-1 rounded-lg border border-border bg-surface px-1.5 py-1 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/20">
      {values.map((v) => (
        <span key={v} className="inline-flex h-6 items-center gap-1 rounded-md bg-surface-2 pl-2 pr-1 text-xs">
          {v}
          <button type="button" onClick={() => onChange(values.filter((x) => x !== v))} className="rounded p-0.5 text-fg-3 hover:text-fg" aria-label={`Remove ${v}`}>
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        value={text}
        onChange={(e) => {
          if (/[,\n]/.test(e.target.value)) add(e.target.value);
          else setText(e.target.value);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            add(text);
          } else if (e.key === "Backspace" && !text && values.length) onChange(values.slice(0, -1));
        }}
        onBlur={() => add(text)}
        placeholder={values.length ? "" : placeholder}
        className="h-6 min-w-24 flex-1 bg-transparent px-1 text-[13px] outline-none placeholder:text-fg-3"
      />
    </div>
  );
}

export function DiscoverForm({
  disabled,
  hasRatings,
  hasHotelStars,
  defaults,
  presetIndustry,
  disabledTypes,
  enrichment,
}: {
  disabled: boolean;
  /** False for sources without ratings/reviews (OpenStreetMap): those filters are disabled. */
  hasRatings: boolean;
  /** Whether the source records official hotel star class (OpenStreetMap does; Google Places does not). */
  hasHotelStars: boolean;
  defaults: { country: string; maxLeads: number };
  presetIndustry?: IndustryKey;
  disabledTypes: Partial<Record<IndustryKey, string[]>>;
  enrichment: { analyze: boolean; contacts: boolean; websiteSearch: boolean };
}) {
  const router = useRouter();
  const [busy, setBusy] = React.useState(false);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [f, setF] = React.useState({
    name: "",
    industries: presetIndustry ? [presetIndustry] : ([] as IndustryKey[]),
    businessTypes: [] as string[],
    country: defaults.country,
    state: "",
    cities: [] as string[],
    area: "",
    keywords: [] as string[],
    customQueries: [] as string[],
    minRating: "",
    minReviews: "",
    minHotelStars: "",
    websiteFilter: "any",
    phoneRequired: false,
    businessSize: "any",
    minPriority: "any",
    maxLeads: defaults.maxLeads,
    operationalOnly: true,
  });

  const availableTypes = f.industries.flatMap((i) => INDUSTRY_CONFIG[i].businessTypes.filter((t) => !(disabledTypes[i] ?? []).includes(t)));
  const typesInUse = f.businessTypes.length ? f.businessTypes.filter((t) => availableTypes.includes(t)) : availableTypes;
  const estimatedQueries = (typesInUse.length + f.customQueries.length) * Math.max(1, f.cities.length);

  const toggleIndustry = (i: IndustryKey) =>
    setF((s) => {
      const industries = s.industries.includes(i) ? s.industries.filter((x) => x !== i) : [...s.industries, i];
      const allowed = industries.flatMap((k) => INDUSTRY_CONFIG[k].businessTypes);
      return { ...s, industries, businessTypes: s.businessTypes.filter((t) => allowed.includes(t)) };
    });
  const toggleType = (t: string) => setF((s) => ({ ...s, businessTypes: s.businessTypes.includes(t) ? s.businessTypes.filter((x) => x !== t) : [...s.businessTypes, t] }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrors({});
    setBusy(true);
    try {
      const r = await api<{ id: string }>("/api/discovery/jobs", {
        body: {
          ...f,
          name: f.name.trim() || undefined,
          minRating: hasRatings && f.minRating ? Number(f.minRating) : null,
          minReviews: hasRatings && f.minReviews ? Number(f.minReviews) : null,
          businessSize: hasRatings ? f.businessSize : "any",
          minHotelStars: hasHotelStars && f.industries.includes("HOTEL") && f.minHotelStars ? Number(f.minHotelStars) : null,
          businessTypes: f.businessTypes.filter((t) => availableTypes.includes(t)),
        },
      });
      toast.success("Discovery job started");
      router.push(`/discover/jobs/${r.id}`);
    } catch (err) {
      if (err instanceof ApiError && Array.isArray(err.details)) {
        const map: Record<string, string> = {};
        for (const d of err.details as { path: string; message: string }[]) map[d.path.split(".")[0]] ??= d.message;
        setErrors(map);
      }
      toast.error((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader title="New discovery job" description="Pick industries and cities; one search runs per business type per city." />
      <CardBody>
        <form onSubmit={submit} className="space-y-5">
          <fieldset disabled={disabled || busy} className="space-y-5 disabled:opacity-70">
            <div>
              <p className="mb-1.5 text-xs font-medium text-fg-2">Industries</p>
              <div className="flex flex-wrap gap-1.5">
                {INDUSTRIES.map((i) => {
                  const on = f.industries.includes(i);
                  return (
                    <button
                      type="button"
                      key={i}
                      onClick={() => toggleIndustry(i)}
                      aria-pressed={on}
                      className={cn(
                        "h-7 rounded-lg border px-2.5 text-xs transition-colors",
                        on ? "border-accent bg-accent-soft font-medium text-accent" : "border-border text-fg-2 hover:border-border-strong hover:text-fg",
                      )}
                    >
                      {INDUSTRY_CONFIG[i].plural}
                    </button>
                  );
                })}
              </div>
              {errors.industries && <p className="mt-1 text-xs text-danger">{errors.industries}</p>}
            </div>

            {availableTypes.length > 0 && (
              <div>
                <p className="mb-1.5 text-xs font-medium text-fg-2">
                  Business types <span className="font-normal text-fg-3">— none selected means all</span>
                </p>
                <div className="flex max-h-36 flex-wrap gap-1 overflow-y-auto">
                  {availableTypes.map((t) => (
                    <label key={t} className="flex h-6 cursor-pointer items-center gap-1.5 rounded-md border border-border px-2 text-xs has-[:checked]:border-accent/60 has-[:checked]:bg-accent-soft">
                      <Checkbox checked={f.businessTypes.includes(t)} onChange={() => toggleType(t)} className="size-3" />
                      {t}
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Cities" error={errors.cities} hint="Press Enter after each city, or paste a list" className="sm:col-span-2">
                <TokenInput values={f.cities} onChange={(cities) => setF({ ...f, cities })} placeholder="e.g. Bengaluru, Mysuru, Hubballi" max={25} />
              </Field>
              <Field label="Country">
                <Input value={f.country} onChange={(e) => setF({ ...f, country: e.target.value })} />
              </Field>
              <Field label="State">
                <Select value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })}>
                  <option value="">Any</option>
                  {INDIAN_STATES.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Area / locality" hint="Optional, narrows every search">
                <Input value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} placeholder="e.g. Koramangala" />
              </Field>
              <Field label="Keywords" hint={hasRatings ? "Added to each search" : "Not used by OpenStreetMap (it searches by category)"}>
                <TokenInput values={f.keywords} onChange={(keywords) => setF({ ...f, keywords })} placeholder="e.g. multispeciality" max={10} />
              </Field>
              <Field label="Custom searches" hint="Free-text queries run in every city" className="sm:col-span-2">
                <TokenInput values={f.customQueries} onChange={(customQueries) => setF({ ...f, customQueries })} placeholder="e.g. IVF centre" max={10} />
              </Field>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Minimum rating" hint={hasRatings ? undefined : "Not available on OpenStreetMap"}>
                <Select disabled={!hasRatings} value={f.minRating} onChange={(e) => setF({ ...f, minRating: e.target.value })}>
                  <option value="">Any</option>
                  {["3.0", "3.5", "4.0", "4.5"].map((r) => (
                    <option key={r} value={r}>
                      {r}+
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Minimum reviews" hint={hasRatings ? undefined : "Not available on OpenStreetMap"}>
                <Input disabled={!hasRatings} type="number" min={0} value={f.minReviews} onChange={(e) => setF({ ...f, minReviews: e.target.value })} placeholder="Any" />
              </Field>
              {f.industries.includes("HOTEL") && (
                <Field
                  label="Hotel class"
                  hint={hasHotelStars ? "Official star class, where recorded. Hotels without one are skipped." : "Google Places doesn't provide star class"}
                >
                  <Select disabled={!hasHotelStars} value={f.minHotelStars} onChange={(e) => setF({ ...f, minHotelStars: e.target.value })}>
                    <option value="">Any</option>
                    <option value="1">1 star and above</option>
                    <option value="2">2 star and above</option>
                    <option value="3">3 star and above</option>
                    <option value="4">4 star and above</option>
                    <option value="5">5 star only</option>
                  </Select>
                </Field>
              )}
              <Field label="Website">
                <Select value={f.websiteFilter} onChange={(e) => setF({ ...f, websiteFilter: e.target.value })}>
                  <option value="any">Any</option>
                  <option value="no_website">No website listed</option>
                  <option value="has_website">Has a website</option>
                </Select>
              </Field>
              <Field label="Business size" hint={hasRatings ? "Estimated from review volume" : "Not available on OpenStreetMap"}>
                <Select disabled={!hasRatings} value={f.businessSize} onChange={(e) => setF({ ...f, businessSize: e.target.value })}>
                  <option value="any">Any</option>
                  <option value="SMALL">Small</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="LARGE">Large</option>
                  <option value="ENTERPRISE">Enterprise</option>
                </Select>
              </Field>
              <Field label="Lead priority">
                <Select value={f.minPriority} onChange={(e) => setF({ ...f, minPriority: e.target.value })}>
                  <option value="any">Any</option>
                  <option value="MEDIUM">Medium or high</option>
                  <option value="HIGH">High only</option>
                </Select>
              </Field>
              <Field label="Maximum new leads" error={errors.maxLeads}>
                <Input type="number" min={1} max={2000} value={f.maxLeads} onChange={(e) => setF({ ...f, maxLeads: Math.max(1, Math.min(2000, Number(e.target.value) || 1)) })} />
              </Field>
            </div>

            <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13px]">
              <label className="flex items-center gap-2">
                <Checkbox checked={f.operationalOnly} onChange={(e) => setF({ ...f, operationalOnly: e.target.checked })} />
                Operational businesses only
              </label>
              <label className="flex items-center gap-2">
                <Checkbox checked={f.phoneRequired} onChange={(e) => setF({ ...f, phoneRequired: e.target.checked })} />
                Phone number required
              </label>
            </div>
            <p className="-mt-3 text-xs text-fg-3">Listings don&apos;t include email addresses. Emails are collected afterwards from confirmed official websites; filter by &ldquo;Email available&rdquo; on the leads list.</p>

            <Field label="Job name" hint="Optional; generated from industries and cities">
              <Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />
            </Field>
          </fieldset>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
            <div className="text-xs text-fg-3">
              <p>
                {f.industries.length && f.cities.length ? (
                  <>
                    About <span className="font-medium text-fg">{estimatedQueries}</span> searches{hasRatings ? " (up to 3 result pages each)" : " (up to 100 results each)"}.
                  </>
                ) : (
                  "Select industries and cities to start."
                )}
              </p>
              <p>
                After discovery: website analysis {enrichment.analyze ? "on" : "off"} · contact collection {enrichment.contacts ? "on" : "off"} · website search{" "}
                {enrichment.websiteSearch ? "on" : "off"}
              </p>
            </div>
            <Button type="submit" variant="primary" loading={busy} disabled={disabled || !f.industries.length || !f.cities.length}>
              <Radar /> Start discovery
            </Button>
          </div>
        </form>
      </CardBody>
    </Card>
  );
}
