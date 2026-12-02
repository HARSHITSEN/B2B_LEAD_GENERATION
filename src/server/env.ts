// Server-side environment. Secrets are only ever read here, never shipped to the browser.
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  AUTH_SECRET: z.string().min(32, "AUTH_SECRET must be at least 32 characters"),
  APP_URL: z.string().optional(),
  REDIS_URL: z.string().optional(),
  RUN_WORKER_IN_PROCESS: z.string().optional(),
  GOOGLE_PLACES_API_KEY: z.string().optional(),
  GOOGLE_CSE_API_KEY: z.string().optional(),
  GOOGLE_CSE_ID: z.string().optional(),
  BRAVE_SEARCH_API_KEY: z.string().optional(),
  HUNTER_API_KEY: z.string().optional(),
  PAGESPEED_API_KEY: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  ANTHROPIC_MODEL: z.string().optional(),
  CRAWLER_USER_AGENT: z.string().optional(),
});

function load() {
  const parsed = schema.safeParse(process.env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; ");
    throw new Error(`Invalid environment configuration — ${msg}. See .env.example.`);
  }
  // Treat empty strings as "not configured".
  const out = { ...parsed.data } as Record<string, string | undefined>;
  for (const k of Object.keys(out)) if (out[k] === "") out[k] = undefined;
  return out as z.infer<typeof schema>;
}

export const env = load();

export const CRAWLER_UA =
  env.CRAWLER_USER_AGENT ?? "TrivoraLeadBot/1.0 (+business website analysis; respects robots.txt)";
