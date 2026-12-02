import { z } from "zod";
import { prisma } from "../db";
import { DEFAULT_SCORING, type ScoringWeights } from "@/lib/scoring";
import { INDUSTRIES } from "@/lib/constants";

export const scoringSchema = z.object({
  noWebsite: z.number().int().min(0).max(100),
  websiteUnavailable: z.number().int().min(0).max(100),
  needsImprovement: z.number().int().min(0).max(100),
  noOnlineBooking: z.number().int().min(0).max(100),
  noMobileApp: z.number().int().min(0).max(100),
  highRating: z.number().int().min(0).max(100),
  highRatingThreshold: z.number().min(0).max(5),
  reviewsTier1: z.number().int().min(0).max(100),
  reviewsTier1Threshold: z.number().int().min(0),
  reviewsTier2: z.number().int().min(0).max(100),
  reviewsTier2Threshold: z.number().int().min(0),
  premiumCategory: z.number().int().min(0).max(100),
  verifiedContact: z.number().int().min(0).max(100),
  decisionMakerFound: z.number().int().min(0).max(100),
  highPriorityThreshold: z.number().int().min(0).max(100),
  mediumPriorityThreshold: z.number().int().min(0).max(100),
});

export const companySchema = z.object({
  companyName: z.string().min(1).max(120),
  tagline: z.string().max(200).optional().default(""),
  website: z.string().max(200).optional().default(""),
  email: z.string().max(200).optional().default(""),
  phone: z.string().max(40).optional().default(""),
  address: z.string().max(400).optional().default(""),
  currency: z.string().max(8).default("INR"),
  timezone: z.string().max(64).default("Asia/Kolkata"),
  outreachSignature: z.string().max(1000).optional().default(""),
});
export type CompanySettings = z.infer<typeof companySchema>;

export const searchConfigSchema = z.object({
  defaultCountry: z.string().default("India"),
  defaultMaxLeads: z.number().int().min(1).max(2000).default(100),
  /** Automatically queue website analysis for each newly discovered business. */
  autoAnalyzeWebsites: z.boolean().default(true),
  /** Automatically crawl the official website for public contact details. */
  autoEnrichContacts: z.boolean().default(true),
  /** Use the search provider to look for a candidate website when Places returns none. */
  searchForMissingWebsites: z.boolean().default(true),
  /** Extra search keywords per industry, appended to generated queries. */
  industryKeywords: z.partialRecord(z.enum(INDUSTRIES), z.array(z.string().max(80)).max(20)).default({}),
  /** Business types disabled per industry (excluded from generated queries). */
  disabledBusinessTypes: z.partialRecord(z.enum(INDUSTRIES), z.array(z.string())).default({}),
});
export type SearchConfig = z.infer<typeof searchConfigSchema>;

const DEFAULT_COMPANY: CompanySettings = {
  companyName: "Trivora Technologies",
  tagline: "Websites, mobile apps and custom software for growing businesses",
  website: "",
  email: "",
  phone: "",
  address: "",
  currency: "INR",
  timezone: "Asia/Kolkata",
  outreachSignature: "",
};

async function getSetting<T>(key: string, schema: z.ZodType<T>, fallback: T): Promise<T> {
  const row = await prisma.appSetting.findUnique({ where: { key } });
  if (!row) return fallback;
  const parsed = schema.safeParse({ ...(fallback as object), ...(row.value as object) });
  return parsed.success ? parsed.data : fallback;
}

async function setSetting(key: string, value: unknown) {
  await prisma.appSetting.upsert({
    where: { key },
    create: { key, value: value as object },
    update: { value: value as object },
  });
}

export const settings = {
  scoring: () => getSetting<ScoringWeights>("lead_scoring", scoringSchema, DEFAULT_SCORING),
  setScoring: (v: ScoringWeights) => setSetting("lead_scoring", v),
  company: () => getSetting<CompanySettings>("company", companySchema, DEFAULT_COMPANY),
  setCompany: (v: CompanySettings) => setSetting("company", v),
  search: () => getSetting<SearchConfig>("search_config", searchConfigSchema, searchConfigSchema.parse({})),
  setSearch: (v: SearchConfig) => setSetting("search_config", v),
};
