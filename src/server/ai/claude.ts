// Optional AI lead analysis with Claude. Only verified CRM facts are sent, labelled as such, and the
// model is instructed to keep facts and suggestions apart and never fill gaps with invented details.
// Drafts are returned to the user for review — nothing is ever sent automatically.
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod/v4";
import { env } from "../env";
import { prisma } from "../db";
import { HttpError } from "../errors";
import { logActivity } from "../services/activity";
import { settings } from "../services/settings";
import { INDUSTRY_CONFIG, LEAD_STATUS_META, SERVICE_LABELS, WEBSITE_STATUS_META, FOLLOW_UP_CHANNEL_LABELS, type IndustryKey } from "@/lib/constants";
import { recordError, recordSuccess } from "../providers/base";

const MODEL = () => env.ANTHROPIC_MODEL ?? "claude-opus-5-5";
const PROVIDER = { key: "anthropic", name: "Claude (Anthropic API)" };

let client: Anthropic | null = null;
function getClient() {
  if (!env.ANTHROPIC_API_KEY) throw new HttpError(400, "AI is not configured. Add ANTHROPIC_API_KEY to the server environment.");
  if (!client) client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  return client;
}

export const AI_TASKS = ["analysis", "email", "whatsapp", "linkedin", "followup_summary"] as const;
export type AiTask = (typeof AI_TASKS)[number];

const analysisSchema = z.object({
  verified_facts: z.array(z.string()).describe("Facts restated ONLY from the provided record"),
  summary: z.string().describe("2-3 sentence summary of the business as a prospect"),
  opportunities: z
    .array(z.object({ service: z.string(), rationale: z.string(), based_on: z.enum(["verified_fact", "suggestion"]) }))
    .describe("Relevant Trivora services with reasons"),
  recommended_next_action: z.string(),
  missing_information: z.array(z.string()).describe("Information that is unknown and should be verified before outreach"),
});

const draftSchema = z.object({
  subject: z.string().describe("Email subject line; empty string for non-email channels"),
  message: z.string().describe("The draft message body"),
  personalization_basis: z.array(z.string()).describe("Which verified facts the draft relies on"),
  review_notes: z.array(z.string()).describe("Things the salesperson should check or fill in before sending"),
});

const followupSummarySchema = z.object({
  summary: z.string(),
  client_sentiment: z.enum(["positive", "neutral", "negative", "unclear"]),
  open_questions: z.array(z.string()),
  recommended_next_action: z.string(),
});

export type AiAnalysis = z.infer<typeof analysisSchema>;
export type AiDraft = z.infer<typeof draftSchema>;
export type AiFollowupSummary = z.infer<typeof followupSummarySchema>;

const SYSTEM = `You are a sales analyst for Trivora Technologies, an Indian software company that builds websites, mobile apps and custom software (hospital, hotel, school, gym, laboratory, inventory and event management systems).

You receive a CRM record as JSON under "verified_record". Treat it as the only source of truth.
Rules:
- Never invent facts: no names, phone numbers, emails, prices, awards, branch counts or features that are not in the record.
- Keep verified facts separate from your suggestions. Phrase suggestions as suggestions ("could", "may benefit").
- If a field is missing or "unknown", say it is unknown; do not guess. A website status of "Unknown" means it has not been verified — do not claim the business has no website.
- Outreach drafts: professional, concise, Indian business English, no hype, no false urgency. Address a contact person by name only if one is in the record; otherwise use a neutral greeting. Do not claim prior contact unless the record shows it. End with a polite line offering to stop further messages (opt-out).
- Drafts are reviewed by a person before anything is sent.`;

async function buildRecord(leadId: string) {
  const lead = await prisma.lead.findFirst({
    where: { id: leadId, deletedAt: null },
    include: {
      business: {
        include: {
          contacts: { orderBy: { confidence: "desc" }, take: 8 },
          analyses: { orderBy: { checkedAt: "desc" }, take: 1 },
        },
      },
      followUps: { orderBy: { scheduledAt: "desc" }, take: 10 },
      opportunities: true,
      notes: { orderBy: { createdAt: "desc" }, take: 5 },
    },
  });
  if (!lead) throw new HttpError(404, "Lead not found");
  if (lead.doNotContact) throw new HttpError(409, "This lead is marked Do Not Contact.");
  const b = lead.business;
  const a = b.analyses[0];
  const company = await settings.company();
  const record = {
    business: {
      name: b.name,
      industry: INDUSTRY_CONFIG[b.industry as IndustryKey].label,
      category: b.category ?? "unknown",
      city: b.city ?? "unknown",
      area: b.area ?? undefined,
      state: b.state ?? undefined,
      google_rating: b.rating ?? "unknown",
      google_review_count: b.reviewCount ?? "unknown",
    },
    website: {
      status: WEBSITE_STATUS_META[b.websiteStatus].label,
      url: b.websiteUrl ?? undefined,
      mobile_responsive: a?.mobileResponsive ?? "UNKNOWN",
      ssl: a?.ssl ?? "UNKNOWN",
      online_booking_detected: b.hasOnlineBooking,
      mobile_app_detected: b.hasMobileApp,
      issues_found: Array.isArray(a?.issues) ? (a!.issues as string[]).slice(0, 8) : [],
      last_checked: a?.checkedAt?.toISOString().slice(0, 10),
    },
    decision_makers: b.contacts
      .filter((c) => c.role === "DECISION_MAKER" && c.name)
      .map((c) => ({ name: c.name, designation: c.designation ?? "unknown", verification: c.confidence >= 70 ? "listed on official source" : "low confidence" })),
    lead: {
      status: LEAD_STATUS_META[lead.status].label,
      opportunity_score: lead.score,
      interested_services: lead.interestedServices.map((s) => SERVICE_LABELS[s]),
      opportunities: lead.opportunities.map((o) => ({ project: o.projectName, service: SERVICE_LABELS[o.serviceType], status: o.status })),
      last_contacted: lead.lastContactedAt?.toISOString().slice(0, 10) ?? "never",
    },
    follow_up_history: lead.followUps.map((f) => ({
      date: f.scheduledAt.toISOString().slice(0, 10),
      channel: FOLLOW_UP_CHANNEL_LABELS[f.channel],
      status: f.status,
      summary: f.summary ?? undefined,
      client_response: f.clientResponse ?? undefined,
    })),
    recent_notes: lead.notes.map((n) => n.content.slice(0, 600)),
    sender: { company: company.companyName, signature: company.outreachSignature || undefined },
  };
  return { lead, record };
}

const TASK_PROMPTS: Record<AiTask, string> = {
  analysis:
    "Analyse this prospect for Trivora Technologies. List the verified facts, summarise the business, identify which Trivora services fit and why, recommend the next sales action, and list missing information to verify.",
  email: "Write a short, personalised cold email (under 150 words) introducing Trivora Technologies' most relevant service for this business.",
  whatsapp:
    "Write a short WhatsApp Business message (under 70 words) introducing Trivora Technologies to this business. It must be suitable for a business that has publicly listed this number for enquiries. Return an empty subject.",
  linkedin: "Write a brief LinkedIn connection/outreach note (under 300 characters) to a decision-maker at this business. Return an empty subject.",
  followup_summary: "Summarise the follow-up conversations so far, the client's sentiment, open questions, and the best next action.",
};

export async function runAiTask(leadId: string, task: AiTask, userId: string) {
  const { lead, record } = await buildRecord(leadId);
  if (task === "followup_summary" && record.follow_up_history.length === 0)
    throw new HttpError(400, "There are no follow-ups to summarise yet.");
  const schema = task === "analysis" ? analysisSchema : task === "followup_summary" ? followupSummarySchema : draftSchema;

  let response;
  try {
    response = await getClient().beta.messages.parse({
      model: MODEL(),
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "medium", format: betaZodOutputFormat(schema) },
      system: SYSTEM,
      messages: [{ role: "user", content: `${TASK_PROMPTS[task]}\n\nverified_record:\n${JSON.stringify(record, null, 2)}` }],
    });
  } catch (err) {
    await recordError(PROVIDER, err, { task });
    if (err instanceof Anthropic.AuthenticationError) throw new HttpError(502, "The Anthropic API key was rejected. Check ANTHROPIC_API_KEY.");
    if (err instanceof Anthropic.RateLimitError) throw new HttpError(429, "AI rate limit reached. Try again shortly.");
    if (err instanceof Anthropic.APIError) throw new HttpError(502, `AI request failed (${err.status ?? "network"}): ${err.message}`);
    throw err;
  }
  await recordSuccess(PROVIDER);

  if (response.stop_reason === "refusal") throw new HttpError(422, "The AI declined to produce this output. Try a different task or edit the lead details.");
  if (response.stop_reason === "max_tokens" || !response.parsed_output) throw new HttpError(502, "The AI response was incomplete. Please try again.");

  const result = response.parsed_output;
  if (task === "analysis") {
    await prisma.lead.update({ where: { id: lead.id }, data: { aiSummary: { ...result, generatedAt: new Date().toISOString(), model: response.model } } });
  }
  await logActivity(prisma, {
    leadId: lead.id,
    type: "AI_GENERATED",
    title: `AI ${task === "analysis" ? "analysis" : task === "followup_summary" ? "follow-up summary" : `${task} draft`} generated`,
    userId,
    metadata: { task, model: response.model },
  });
  return { task, result, model: response.model };
}

export async function testAiConnection() {
  const res = await getClient().messages.create({
    model: MODEL(),
    max_tokens: 64,
    output_config: { effort: "low" },
    messages: [{ role: "user", content: "Reply with the single word: connected" }],
  });
  return `Connected to ${res.model}.`;
}
