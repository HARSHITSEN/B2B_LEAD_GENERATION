"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Checkbox, Field, Input, Switch } from "@/components/ui/input";
import { api } from "@/lib/api-client";
import { INDUSTRIES, INDUSTRY_CONFIG, type IndustryKey } from "@/lib/constants";

interface Config {
  defaultCountry: string;
  defaultMaxLeads: number;
  autoAnalyzeWebsites: boolean;
  autoEnrichContacts: boolean;
  searchForMissingWebsites: boolean;
  industryKeywords: Partial<Record<IndustryKey, string[]>>;
  disabledBusinessTypes: Partial<Record<IndustryKey, string[]>>;
}

export function SearchConfigForm({ initial, canWrite, searchProvider }: { initial: Config; canWrite: boolean; searchProvider: string | null }) {
  const router = useRouter();
  const [c, setC] = React.useState<Config>(initial);
  const [kwText, setKwText] = React.useState<Partial<Record<IndustryKey, string>>>(
    Object.fromEntries(INDUSTRIES.map((i) => [i, (initial.industryKeywords[i] ?? []).join(", ")])),
  );
  const [busy, setBusy] = React.useState(false);

  const toggleType = (i: IndustryKey, t: string) =>
    setC((s) => {
      const cur = s.disabledBusinessTypes[i] ?? [];
      return { ...s, disabledBusinessTypes: { ...s.disabledBusinessTypes, [i]: cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t] } };
    });

  const save = async () => {
    setBusy(true);
    const industryKeywords = Object.fromEntries(
      INDUSTRIES.map((i) => [
        i,
        (kwText[i] ?? "")
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 20),
      ]).filter(([, v]) => (v as string[]).length),
    );
    try {
      await api("/api/settings/search", { method: "PUT", body: { ...c, industryKeywords } });
      toast.success("Search configuration saved");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <fieldset disabled={!canWrite} className="space-y-4">
      <div className="grid gap-4 xl:grid-cols-2">
        <Card>
          <CardHeader title="Defaults" />
          <CardBody className="grid gap-3 sm:grid-cols-2">
            <Field label="Default country">
              <Input value={c.defaultCountry} onChange={(e) => setC({ ...c, defaultCountry: e.target.value })} />
            </Field>
            <Field label="Default maximum new leads per job">
              <Input type="number" min={1} max={2000} value={c.defaultMaxLeads} onChange={(e) => setC({ ...c, defaultMaxLeads: Math.max(1, Math.min(2000, Number(e.target.value) || 1)) })} />
            </Field>
          </CardBody>
        </Card>
        <Card>
          <CardHeader title="After discovery" description="Background enrichment for each new business" />
          <CardBody className="space-y-3 text-[13px]">
            <Row label="Analyse websites automatically" hint="Fetch the official website (respecting robots.txt) and classify it." checked={c.autoAnalyzeWebsites} onChange={(v) => setC({ ...c, autoAnalyzeWebsites: v })} disabled={!canWrite} />
            <Row
              label="Collect public contacts automatically"
              hint="Read contact/about pages of confirmed official websites for business emails, phones and named staff."
              checked={c.autoEnrichContacts}
              onChange={(v) => setC({ ...c, autoEnrichContacts: v })}
              disabled={!canWrite}
            />
            <Row
              label="Look up missing websites"
              hint={searchProvider ? `Uses ${searchProvider}. Results are stored as unconfirmed candidates.` : "Needs a web search API key (Google Programmable Search or Brave). Without one, missing websites stay Unknown."}
              checked={c.searchForMissingWebsites}
              onChange={(v) => setC({ ...c, searchForMissingWebsites: v })}
              disabled={!canWrite}
            />
          </CardBody>
        </Card>
      </div>

      <Card>
        <CardHeader title="Industry search terms" description="Untick business types you never want searched. Extra keywords are added to every search for that industry." />
        <div className="divide-y divide-border border-t border-border">
          {INDUSTRIES.map((i) => {
            const cfg = INDUSTRY_CONFIG[i];
            const disabled = c.disabledBusinessTypes[i] ?? [];
            return (
              <div key={i} className="grid gap-3 px-4 py-3 lg:grid-cols-[180px_1fr_280px]">
                <p className="text-[13px] font-medium">{cfg.plural}</p>
                <div className="flex flex-wrap gap-1">
                  {cfg.businessTypes.map((t) => (
                    <label key={t} className="flex h-6 cursor-pointer items-center gap-1.5 rounded-md border border-border px-2 text-xs has-[:checked]:border-accent/50">
                      <Checkbox className="size-3" checked={!disabled.includes(t)} onChange={() => toggleType(i, t)} />
                      {t}
                    </label>
                  ))}
                </div>
                <Input value={kwText[i] ?? ""} onChange={(e) => setKwText({ ...kwText, [i]: e.target.value })} placeholder="Extra keywords, comma separated" aria-label={`Keywords for ${cfg.plural}`} />
              </div>
            );
          })}
        </div>
      </Card>

      {canWrite && (
        <div className="flex justify-end">
          <Button variant="primary" loading={busy} onClick={save}>
            Save configuration
          </Button>
        </div>
      )}
    </fieldset>
  );
}

function Row({ label, hint, checked, onChange, disabled }: { label: string; hint: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <p className="font-medium">{label}</p>
        <p className="text-xs text-fg-3">{hint}</p>
      </div>
      <Switch checked={checked} onChange={onChange} disabled={disabled} label={label} />
    </div>
  );
}
