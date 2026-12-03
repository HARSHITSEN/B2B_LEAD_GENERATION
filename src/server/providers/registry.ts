// Central list of data providers shown on Settings → Data Sources.
import { env } from "../env";
import { prisma } from "../db";
import type { ProviderInfo } from "./base";
import { googlePlacesInfo } from "./google-places";
import { openStreetMapInfo } from "./openstreetmap";
import { braveSearchInfo, googleCseInfo } from "./web-search";
import { websiteDiscoveryInfo } from "./website-discovery";
import { pageSpeedInfo, websiteAnalyzerInfo } from "./website-analysis";
import { hunterInfo, websiteContactsInfo } from "./contacts";

export const directoryInfo: ProviderInfo = {
  key: "business_directories",
  name: "Business Directories (Justdial, IndiaMART…)",
  kind: "directory",
  description:
    "Justdial and IndiaMART do not offer a public search API, and their terms prohibit automated scraping. Records obtained through a licensed data export or your own account can be brought in via Import / Export with their source URL preserved.",
  envVars: [],
  unavailableReason: "No compliant public API. Use Import / Export for licensed directory data.",
  isConfigured: () => false,
};

export const linkedinInfo: ProviderInfo = {
  key: "linkedin",
  name: "LinkedIn",
  kind: "contacts",
  description:
    "LinkedIn does not permit automated collection of profile or company data outside its approved partner programs. LinkedIn URLs found on official websites are captured automatically, and team members can add profile URLs manually.",
  envVars: [],
  unavailableReason: "Automated access not permitted. Manual entry only.",
  isConfigured: () => false,
};

export const anthropicInfo: ProviderInfo = {
  key: "anthropic",
  name: "Claude (Anthropic API)",
  kind: "ai",
  description: "Optional AI lead analysis: business summaries, service recommendations, outreach drafts and next-action suggestions.",
  envVars: ["ANTHROPIC_API_KEY"],
  docsUrl: "https://docs.claude.com/en/api/overview",
  isConfigured: () => !!env.ANTHROPIC_API_KEY,
};

export const PROVIDERS: ProviderInfo[] = [
  googlePlacesInfo,
  openStreetMapInfo,
  googleCseInfo,
  braveSearchInfo,
  websiteDiscoveryInfo,
  websiteAnalyzerInfo,
  pageSpeedInfo,
  websiteContactsInfo,
  hunterInfo,
  directoryInfo,
  linkedinInfo,
  anthropicInfo,
];

export type ProviderConnection = "connected" | "not_configured" | "unavailable" | "disabled" | "error";

export async function providerStatuses() {
  const rows = await prisma.dataProvider.findMany({
    include: { logs: { orderBy: { createdAt: "desc" }, take: 10 } },
  });
  const byKey = new Map(rows.map((r) => [r.key, r]));
  return PROVIDERS.map((p) => {
    const row = byKey.get(p.key);
    const configured = p.isConfigured();
    let status: ProviderConnection;
    if (p.unavailableReason) status = "unavailable";
    else if (!configured) status = "not_configured";
    else if (row && !row.enabled) status = "disabled";
    else if (row?.lastErrorAt && (!row.lastSuccessAt || row.lastErrorAt > row.lastSuccessAt)) status = "error";
    else status = "connected";
    return {
      key: p.key,
      name: p.name,
      kind: p.kind,
      description: p.description,
      envVars: p.envVars,
      docsUrl: p.docsUrl ?? null,
      unavailableReason: p.unavailableReason ?? null,
      configured,
      builtIn: p.envVars.length === 0 && !p.unavailableReason,
      status,
      enabled: row?.enabled ?? true,
      lastSuccessAt: row?.lastSuccessAt ?? null,
      lastErrorAt: row?.lastErrorAt ?? null,
      lastError: row?.lastError ?? null,
      requestCount: row?.requestCount ?? 0,
      errorCount: row?.errorCount ?? 0,
      logs: (row?.logs ?? []).map((l) => ({ id: l.id, level: l.level, message: l.message, createdAt: l.createdAt })),
    };
  });
}
export type ProviderStatus = Awaited<ReturnType<typeof providerStatuses>>[number];
