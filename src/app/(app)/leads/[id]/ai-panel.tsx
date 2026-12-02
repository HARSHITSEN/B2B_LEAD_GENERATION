"use client";
import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Copy, Mail, MessageCircle, Sparkles, Share2 as Linkedin, ListChecks } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api-client";
import { formatDateTime } from "@/lib/utils";

interface Analysis {
  verified_facts: string[];
  summary: string;
  opportunities: { service: string; rationale: string; based_on: "verified_fact" | "suggestion" }[];
  recommended_next_action: string;
  missing_information: string[];
  generatedAt?: string;
}
interface Draft {
  subject: string;
  message: string;
  personalization_basis: string[];
  review_notes: string[];
}
interface FuSummary {
  summary: string;
  client_sentiment: string;
  open_questions: string[];
  recommended_next_action: string;
}
type Task = "analysis" | "email" | "whatsapp" | "linkedin" | "followup_summary";

export function AiPanel({ leadId, configured, allowed, saved }: { leadId: string; configured: boolean; allowed: boolean; saved: Analysis | null }) {
  const router = useRouter();
  const [busy, setBusy] = React.useState<Task | null>(null);
  const [draft, setDraft] = React.useState<{ task: Task; result: Draft | FuSummary } | null>(null);

  if (!configured) {
    return (
      <Card>
        <CardHeader title="AI assistant" description="Optional" />
        <CardBody className="text-[13px] text-fg-2">
          AI analysis isn&apos;t configured. Add <code className="rounded bg-surface-2 px-1">ANTHROPIC_API_KEY</code> to the server environment to enable summaries and outreach drafts. See{" "}
          <Link href="/settings/api" className="text-accent hover:underline">
            API configuration
          </Link>
          .
        </CardBody>
      </Card>
    );
  }

  const run = async (task: Task) => {
    setBusy(task);
    try {
      const r = await api<{ task: Task; result: Analysis | Draft | FuSummary }>(`/api/leads/${leadId}/ai`, { body: { task } });
      if (task === "analysis") router.refresh();
      else setDraft({ task, result: r.result as Draft | FuSummary });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const copy = (text: string) => navigator.clipboard.writeText(text).then(() => toast.success("Copied"));

  return (
    <Card>
      <CardHeader
        title={
          <span className="flex items-center gap-1.5">
            <Sparkles className="size-3.5 text-accent" /> AI assistant
          </span>
        }
        description="Drafts are suggestions to review; nothing is sent automatically."
        action={
          allowed && (
            <Button size="sm" onClick={() => run("analysis")} loading={busy === "analysis"} disabled={!!busy && busy !== "analysis"}>
              {saved ? "Refresh analysis" : "Analyse lead"}
            </Button>
          )
        }
      />
      <CardBody className="space-y-4 text-[13px]">
        {saved ? (
          <div className="space-y-3">
            <p>{saved.summary}</p>
            {saved.opportunities.length > 0 && (
              <div>
                <p className="mb-1 text-xs font-medium text-fg-3">Opportunities</p>
                <ul className="space-y-1.5">
                  {saved.opportunities.map((o, i) => (
                    <li key={i}>
                      <span className="font-medium">{o.service}</span>{" "}
                      <Badge tone={o.based_on === "verified_fact" ? "green" : "amber"}>{o.based_on === "verified_fact" ? "Verified fact" : "Suggestion"}</Badge>
                      <p className="text-fg-2">{o.rationale}</p>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <p>
              <span className="text-xs font-medium text-fg-3">Recommended next action: </span>
              {saved.recommended_next_action}
            </p>
            {saved.missing_information.length > 0 && (
              <div>
                <p className="mb-1 text-xs font-medium text-fg-3">Verify before outreach</p>
                <ul className="list-disc space-y-0.5 pl-4 text-fg-2">
                  {saved.missing_information.map((m, i) => (
                    <li key={i}>{m}</li>
                  ))}
                </ul>
              </div>
            )}
            {saved.generatedAt && <p className="text-xs text-fg-3">Generated {formatDateTime(saved.generatedAt)} from verified CRM fields only.</p>}
          </div>
        ) : (
          <p className="text-fg-3">No analysis yet.</p>
        )}

        {allowed ? (
          <div className="flex flex-wrap gap-1.5 border-t border-border pt-3">
            <Button size="sm" variant="ghost" onClick={() => run("email")} loading={busy === "email"} disabled={!!busy}>
              <Mail /> Email draft
            </Button>
            <Button size="sm" variant="ghost" onClick={() => run("whatsapp")} loading={busy === "whatsapp"} disabled={!!busy}>
              <MessageCircle /> WhatsApp draft
            </Button>
            <Button size="sm" variant="ghost" onClick={() => run("linkedin")} loading={busy === "linkedin"} disabled={!!busy}>
              <Linkedin /> LinkedIn draft
            </Button>
            <Button size="sm" variant="ghost" onClick={() => run("followup_summary")} loading={busy === "followup_summary"} disabled={!!busy}>
              <ListChecks /> Summarise follow-ups
            </Button>
          </div>
        ) : (
          <p className="border-t border-border pt-3 text-xs text-fg-3">AI outreach is unavailable for this lead (opted out or no permission).</p>
        )}

        {draft && "message" in draft.result && (
          <div className="rounded-lg border border-border bg-surface-2 p-3">
            <div className="mb-2 flex items-center justify-between">
              <Badge tone="amber">Draft — review before sending</Badge>
              <Button size="sm" variant="ghost" onClick={() => copy(((draft.result as Draft).subject ? `Subject: ${(draft.result as Draft).subject}\n\n` : "") + (draft.result as Draft).message)}>
                <Copy /> Copy
              </Button>
            </div>
            {draft.result.subject && <p className="mb-1 font-medium">Subject: {draft.result.subject}</p>}
            <p className="whitespace-pre-wrap">{draft.result.message}</p>
            {draft.result.review_notes.length > 0 && (
              <ul className="mt-2 list-disc pl-4 text-xs text-fg-2">
                {draft.result.review_notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            )}
          </div>
        )}
        {draft && "client_sentiment" in draft.result && (
          <div className="rounded-lg border border-border bg-surface-2 p-3">
            <p className="mb-1 text-xs text-fg-3">Sentiment: {draft.result.client_sentiment}</p>
            <p>{draft.result.summary}</p>
            {draft.result.open_questions.length > 0 && (
              <ul className="mt-2 list-disc pl-4 text-xs text-fg-2">
                {draft.result.open_questions.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-xs">
              <span className="text-fg-3">Next: </span>
              {draft.result.recommended_next_action}
            </p>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
