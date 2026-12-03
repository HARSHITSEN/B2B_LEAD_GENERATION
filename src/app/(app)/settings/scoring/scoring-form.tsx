"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { PriorityBadge } from "@/components/crm/badges";
import { api } from "@/lib/api-client";
import { computeScore, type ScoringWeights } from "@/lib/scoring";
import { INDUSTRIES, INDUSTRY_CONFIG, WEBSITE_STATUSES, WEBSITE_STATUS_META, type IndustryKey, type WebsiteStatusKey } from "@/lib/constants";

type K = keyof ScoringWeights;
const FACTORS: { key: K; label: string; threshold?: { key: K; label: string; step?: number } }[] = [
  { key: "noWebsite", label: "No official website found" },
  { key: "websiteUnavailable", label: "Website exists but is not reachable" },
  { key: "needsImprovement", label: "Website outdated or has technical issues" },
  { key: "noOnlineBooking", label: "No online booking / enquiry system" },
  { key: "noMobileApp", label: "No mobile app" },
  { key: "highRating", label: "High Google rating", threshold: { key: "highRatingThreshold", label: "Rating at least", step: 0.1 } },
  { key: "reviewsTier1", label: "Established review base", threshold: { key: "reviewsTier1Threshold", label: "Reviews at least" } },
  { key: "reviewsTier2", label: "Large review base (replaces tier above)", threshold: { key: "reviewsTier2Threshold", label: "Reviews at least" } },
  { key: "premiumCategory", label: "Premium category (e.g. multispeciality, 5-star, international school)" },
  { key: "verifiedContact", label: "Verified business contact available" },
  { key: "decisionMakerFound", label: "Decision-maker identified" },
];

export function ScoringForm({ initial, defaults, canWrite }: { initial: ScoringWeights; defaults: ScoringWeights; canWrite: boolean }) {
  const router = useRouter();
  const [w, setW] = React.useState<ScoringWeights>(initial);
  const [busy, setBusy] = React.useState(false);
  const [sample, setSample] = React.useState({
    industry: "HOSPITAL" as IndustryKey,
    name: "City Multispeciality Hospital",
    websiteStatus: "NEEDS_IMPROVEMENT" as WebsiteStatusKey,
    booking: "NO" as "YES" | "NO" | "UNKNOWN",
    app: "NO" as "YES" | "NO" | "UNKNOWN",
    rating: 4.4,
    reviews: 650,
    contact: true,
    dm: false,
  });
  const set = (k: K, v: number) => setW((s) => ({ ...s, [k]: v }));
  const maxPossible = w.noWebsite + w.noOnlineBooking + w.highRating + Math.max(w.reviewsTier1, w.reviewsTier2) + w.premiumCategory + w.verifiedContact + w.decisionMakerFound;
  const result = computeScore(
    {
      industry: sample.industry,
      name: sample.name,
      websiteStatus: sample.websiteStatus,
      hasOnlineBooking: sample.booking,
      hasMobileApp: sample.app,
      rating: sample.rating,
      reviewCount: sample.reviews,
      hasVerifiedContact: sample.contact,
      hasDecisionMaker: sample.dm,
    },
    w,
  );

  const save = async () => {
    if (w.mediumPriorityThreshold >= w.highPriorityThreshold) return toast.error("The medium threshold must be below the high threshold");
    setBusy(true);
    try {
      await api("/api/settings/scoring", { method: "PUT", body: w });
      toast.success("Scoring saved. All leads are being re-scored in the background.");
      router.refresh();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const num = (k: K, step = 1, max?: number) => (
    <Input
      type="number"
      step={step}
      min={0}
      max={max}
      value={w[k]}
      onChange={(e) => set(k, Number(e.target.value) || 0)}
      className="w-20 text-right tabular-nums"
      aria-label={k}
      disabled={!canWrite}
    />
  );

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
      <div className="space-y-4">
        <Card>
          <CardHeader
            title="Score factors"
            description="Points added when a lead matches. The total is capped at 100. Factors marked unknown never earn points."
            action={
              canWrite && (
                <Button size="sm" variant="ghost" onClick={() => setW(defaults)}>
                  <RotateCcw /> Defaults
                </Button>
              )
            }
          />
          <ul className="divide-y divide-border border-t border-border">
            {FACTORS.map((f) => (
              <li key={f.key} className="flex flex-wrap items-center gap-3 px-4 py-2.5 text-[13px]">
                <span className="min-w-56 flex-1">{f.label}</span>
                {f.threshold && (
                  <span className="flex items-center gap-2 text-xs text-fg-3">
                    {f.threshold.label} {num(f.threshold.key, f.threshold.step)}
                  </span>
                )}
                <span className="flex items-center gap-2 text-xs text-fg-3">+ {num(f.key, 1, 100)} pts</span>
              </li>
            ))}
          </ul>
          <p className="px-4 py-2 text-xs text-fg-3">Highest possible total with these weights: {Math.min(100, maxPossible)} (raw {maxPossible}).</p>
        </Card>
        <Card>
          <CardHeader title="Priority thresholds" />
          <CardBody className="flex flex-wrap gap-6 text-[13px]">
            <label className="flex items-center gap-2">
              <PriorityBadge priority="HIGH" /> score at least {num("highPriorityThreshold", 1, 100)}
            </label>
            <label className="flex items-center gap-2">
              <PriorityBadge priority="MEDIUM" /> score at least {num("mediumPriorityThreshold", 1, 100)}
            </label>
            <span className="flex items-center gap-2">
              <PriorityBadge priority="LOW" /> below that
            </span>
          </CardBody>
        </Card>
        {canWrite && (
          <div className="flex justify-end">
            <Button variant="primary" loading={busy} onClick={save}>
              Save and re-score all leads
            </Button>
          </div>
        )}
      </div>

      <Card className="self-start">
        <CardHeader title="Try it" description="Preview the score for an example business" />
        <CardBody className="space-y-2.5 text-[13px]">
          <Select value={sample.industry} onChange={(e) => setSample({ ...sample, industry: e.target.value as IndustryKey })} aria-label="Industry">
            {INDUSTRIES.map((i) => (
              <option key={i} value={i}>
                {INDUSTRY_CONFIG[i].label}
              </option>
            ))}
          </Select>
          <Input value={sample.name} onChange={(e) => setSample({ ...sample, name: e.target.value })} aria-label="Business name" />
          <Select value={sample.websiteStatus} onChange={(e) => setSample({ ...sample, websiteStatus: e.target.value as WebsiteStatusKey })} aria-label="Website status">
            {WEBSITE_STATUSES.map((s) => (
              <option key={s} value={s}>
                {WEBSITE_STATUS_META[s].label}
              </option>
            ))}
          </Select>
          <div className="grid grid-cols-2 gap-2">
            <Select value={sample.booking} onChange={(e) => setSample({ ...sample, booking: e.target.value as "YES" })} aria-label="Online booking">
              <option value="UNKNOWN">Booking: unknown</option>
              <option value="YES">Has online booking</option>
              <option value="NO">No online booking</option>
            </Select>
            <Select value={sample.app} onChange={(e) => setSample({ ...sample, app: e.target.value as "YES" })} aria-label="Mobile app">
              <option value="UNKNOWN">App: unknown</option>
              <option value="YES">Has mobile app</option>
              <option value="NO">No mobile app</option>
            </Select>
            <label className="text-xs text-fg-3">
              Rating
              <Input type="number" step={0.1} min={0} max={5} value={sample.rating} onChange={(e) => setSample({ ...sample, rating: Number(e.target.value) })} />
            </label>
            <label className="text-xs text-fg-3">
              Reviews
              <Input type="number" min={0} value={sample.reviews} onChange={(e) => setSample({ ...sample, reviews: Number(e.target.value) })} />
            </label>
          </div>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={sample.contact} onChange={(e) => setSample({ ...sample, contact: e.target.checked })} /> Verified contact
          </label>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={sample.dm} onChange={(e) => setSample({ ...sample, dm: e.target.checked })} /> Decision-maker found
          </label>
          <div className="rounded-lg border border-border p-3">
            <div className="mb-2 flex items-center gap-2">
              <span className="text-2xl font-semibold tabular-nums">{result.score}</span>
              <PriorityBadge priority={result.priority} />
            </div>
            <ul className="space-y-1 text-xs">
              {result.factors.map((f) => (
                <li key={f.key} className="flex justify-between gap-2">
                  <span className="text-fg-2">{f.label}</span>
                  <span className="tabular-nums">+{f.points}</span>
                </li>
              ))}
              {!result.factors.length && <li className="text-fg-3">No factors matched.</li>}
            </ul>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
