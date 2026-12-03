import type { Metadata } from "next";
import { CheckCircle2, CircleDashed } from "lucide-react";
import { PageHeader } from "@/components/shell/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { Callout } from "@/components/ui/feedback";
import { requireUser } from "@/server/auth";
import { env } from "@/server/env";

export const metadata: Metadata = { title: "API Configuration" };

type Key = keyof typeof env;
const GROUPS: { title: string; description: string; vars: { key: Key; purpose: string; required?: boolean; showValue?: boolean }[] }[] = [
  {
    title: "Core",
    description: "Required for the application to run.",
    vars: [
      { key: "DATABASE_URL", purpose: "PostgreSQL connection string", required: true },
      { key: "AUTH_SECRET", purpose: "Signs session cookies (32+ random characters)", required: true },
      { key: "APP_URL", purpose: "Public base URL of this deployment", showValue: true },
      { key: "REDIS_URL", purpose: "Optional. Use Redis/BullMQ for background jobs instead of the PostgreSQL queue" },
      { key: "RUN_WORKER_IN_PROCESS", purpose: "Run the background worker inside the web server (single-server setups)", showValue: true },
    ],
  },
  {
    title: "Discovery",
    description: "Official business listing data.",
    vars: [{ key: "GOOGLE_PLACES_API_KEY", purpose: "Google Places API (New) — business search, ratings, phone, website" }],
  },
  {
    title: "Website lookup",
    description: "Used only to find a candidate official website when a listing has none. Configure one.",
    vars: [
      { key: "GOOGLE_CSE_API_KEY", purpose: "Google Programmable Search — API key" },
      { key: "GOOGLE_CSE_ID", purpose: "Google Programmable Search — search engine ID" },
      { key: "BRAVE_SEARCH_API_KEY", purpose: "Brave Search API (alternative to Google)" },
    ],
  },
  {
    title: "Enrichment & analysis",
    description: "Optional quality signals.",
    vars: [
      { key: "PAGESPEED_API_KEY", purpose: "Google PageSpeed Insights — mobile performance score" },
      { key: "HUNTER_API_KEY", purpose: "Hunter.io — publicly sourced business emails for a domain" },
      { key: "CRAWLER_USER_AGENT", purpose: "User-Agent the website analyser identifies itself with", showValue: true },
    ],
  },
  {
    title: "AI assistant",
    description: "Optional lead summaries and outreach drafts.",
    vars: [
      { key: "ANTHROPIC_API_KEY", purpose: "Claude API key" },
      { key: "ANTHROPIC_MODEL", purpose: "Model override (default claude-opus-5-5)", showValue: true },
    ],
  },
];

export default async function ApiConfigPage() {
  await requireUser("settings.read");
  return (
    <>
      <PageHeader
        title="API Configuration"
        description="Credentials are read from server environment variables only. They are never stored in the database or sent to the browser."
        breadcrumbs={[{ label: "Settings" }, { label: "API Configuration" }]}
      />
      <Callout tone="info" title="How to change a key" className="mb-4">
        Edit the server&apos;s environment (for example <code>.env</code> locally, or your hosting provider&apos;s secrets settings) and restart the app and worker. See <code>.env.example</code> for every variable. Never commit
        real keys to Git.
      </Callout>
      <div className="grid gap-4 xl:grid-cols-2">
        {GROUPS.map((g) => (
          <Card key={g.title}>
            <CardHeader title={g.title} description={g.description} />
            <ul className="divide-y divide-border border-t border-border">
              {g.vars.map((v) => {
                const value = env[v.key];
                const set = value != null && value !== "";
                return (
                  <li key={v.key} className="flex items-start gap-3 px-4 py-2.5 text-[13px]">
                    {set ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-[var(--success)]" /> : <CircleDashed className="mt-0.5 size-4 shrink-0 text-fg-3" />}
                    <div className="min-w-0 flex-1">
                      <code className="text-xs font-medium">{v.key}</code>
                      {v.required && <span className="ml-1.5 text-xs text-danger">required</span>}
                      <p className="text-xs text-fg-3">{v.purpose}</p>
                    </div>
                    <span className="shrink-0 text-xs text-fg-2">{set ? (v.showValue ? String(value) : "Set") : "Not set"}</span>
                  </li>
                );
              })}
            </ul>
          </Card>
        ))}
      </div>
    </>
  );
}
