"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { ChevronDown, ExternalLink, PlugZap } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/input";
import { api } from "@/lib/api-client";
import type { Tone } from "@/lib/constants";
import { cn, formatDateTime, timeAgo } from "@/lib/utils";

interface Provider {
  key: string;
  name: string;
  kind: string;
  description: string;
  envVars: string[];
  docsUrl: string | null;
  unavailableReason: string | null;
  configured: boolean;
  builtIn: boolean;
  status: "connected" | "not_configured" | "unavailable" | "disabled" | "error";
  enabled: boolean;
  lastSuccessAt: string | null;
  lastErrorAt: string | null;
  lastError: string | null;
  requestCount: number;
  errorCount: number;
  logs: { id: string; level: string; message: string; createdAt: string }[];
}

const STATUS: Record<Provider["status"], { label: string; tone: Tone }> = {
  connected: { label: "Connected", tone: "green" },
  not_configured: { label: "Not configured", tone: "zinc" },
  unavailable: { label: "No compliant API", tone: "slate" },
  disabled: { label: "Disabled", tone: "amber" },
  error: { label: "Error", tone: "red" },
};
const KIND_LABEL: Record<string, string> = { discovery: "Business discovery", search: "Web search (official website lookup)", website: "Website analysis", contacts: "Contact enrichment", directory: "Directories & networks", ai: "AI assistant" };

export function ProviderCards({ providers, canWrite }: { providers: Provider[]; canWrite: boolean }) {
  const kinds = [...new Set(providers.map((p) => p.kind))];
  return (
    <div className="space-y-6">
      {kinds.map((k) => (
        <section key={k}>
          <h2 className="mb-2 text-xs font-semibold uppercase tracking-[0.06em] text-fg-3">{KIND_LABEL[k] ?? k}</h2>
          <div className="grid gap-3 lg:grid-cols-2">
            {providers
              .filter((p) => p.kind === k)
              .map((p) => (
                <ProviderCard key={p.key} p={p} canWrite={canWrite} />
              ))}
          </div>
        </section>
      ))}
    </div>
  );
}

function ProviderCard({ p, canWrite }: { p: Provider; canWrite: boolean }) {
  const router = useRouter();
  const [testing, setTesting] = React.useState(false);
  const [showLogs, setShowLogs] = React.useState(false);
  const [enabled, setEnabled] = React.useState(p.enabled);

  const toggle = async (v: boolean) => {
    setEnabled(v);
    try {
      await api(`/api/settings/providers/${p.key}`, { method: "PATCH", body: { enabled: v } });
      toast.success(`${p.name} ${v ? "enabled" : "disabled"}`);
      router.refresh();
    } catch (e) {
      setEnabled(!v);
      toast.error((e as Error).message);
    }
  };
  const test = async () => {
    setTesting(true);
    try {
      const r = await api<{ message: string }>(`/api/settings/providers/${p.key}`, { method: "POST" });
      toast.success(r.message);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setTesting(false);
      router.refresh();
    }
  };

  return (
    <Card className={cn("flex flex-col", p.status === "unavailable" && "bg-surface-2/40")}>
      <div className="flex items-start justify-between gap-3 px-4 pt-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold">{p.name}</h3>
            <Badge tone={STATUS[p.status].tone} dot>
              {STATUS[p.status].label}
            </Badge>
            {p.builtIn && <Badge tone="slate">Built in</Badge>}
          </div>
          <p className="mt-1 text-[13px] text-fg-2">{p.description}</p>
        </div>
        {canWrite && p.status !== "unavailable" && <Switch checked={enabled} onChange={toggle} label={`Enable ${p.name}`} />}
      </div>
      <div className="mb-3 mt-3 space-y-1.5 px-4 text-xs text-fg-3">
        {p.unavailableReason && <p className="text-fg-2">{p.unavailableReason}</p>}
        {p.envVars.length > 0 && (
          <p>
            Requires{" "}
            {p.envVars.map((v, i) => (
              <React.Fragment key={v}>
                {i > 0 && ", "}
                <code className="rounded bg-surface-2 px-1 text-fg-2">{v}</code>
              </React.Fragment>
            ))}{" "}
            in the server environment {p.configured ? "(set)" : "(missing)"}
          </p>
        )}
        {(p.requestCount > 0 || p.errorCount > 0) && (
          <p>
            {p.requestCount.toLocaleString("en-IN")} requests · {p.errorCount.toLocaleString("en-IN")} errors
            {p.lastSuccessAt && ` · last success ${timeAgo(p.lastSuccessAt)}`}
          </p>
        )}
        {p.status === "error" && p.lastError && <p className="text-danger">Last error: {p.lastError}</p>}
      </div>
      <div className="mt-auto flex items-center gap-2 border-t border-border px-4 py-2.5">
        {canWrite && p.status !== "unavailable" && p.configured && !p.builtIn && (
          <Button size="sm" onClick={test} loading={testing}>
            <PlugZap /> Test connection
          </Button>
        )}
        {p.docsUrl && (
          <Button size="sm" variant="ghost" asChild>
            <a href={p.docsUrl} target="_blank" rel="noopener noreferrer">
              Docs <ExternalLink />
            </a>
          </Button>
        )}
        {p.logs.length > 0 && (
          <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setShowLogs((s) => !s)} aria-expanded={showLogs}>
            Logs <ChevronDown className={cn("transition-transform", showLogs && "rotate-180")} />
          </Button>
        )}
      </div>
      {showLogs && (
        <ul className="max-h-56 divide-y divide-border overflow-y-auto border-t border-border text-xs">
          {p.logs.map((l) => (
            <li key={l.id} className="flex gap-3 px-4 py-1.5">
              <span className="w-32 shrink-0 text-fg-3">{formatDateTime(l.createdAt)}</span>
              <span className={cn("w-10 shrink-0 uppercase", l.level === "error" ? "text-danger" : "text-fg-3")}>{l.level}</span>
              <span className="break-all text-fg-2">{l.message}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
