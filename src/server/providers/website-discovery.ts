// WebsiteDiscoveryProvider — looks for a business's official website via web search when the
// Places listing has none. A match is only a CANDIDATE: it is stored unverified for a human to confirm.
import { activeSearchProvider, webSearch } from "./web-search";
import type { ProviderInfo } from "./base";
import { domainOf, isListingOrSocialUrl, normalizeName, similarity } from "@/lib/normalize";

export const websiteDiscoveryInfo: ProviderInfo = {
  key: "website_discovery",
  name: "Website Discovery",
  kind: "website",
  description:
    "Searches the web for a business's official website when the map listing has none. Uses the configured search provider; matches are saved as unverified candidates.",
  envVars: ["GOOGLE_CSE_API_KEY + GOOGLE_CSE_ID", "or BRAVE_SEARCH_API_KEY"],
  isConfigured: () => !!activeSearchProvider(),
};

export interface WebsiteCandidate {
  url: string;
  domain: string;
  confidence: number;
  sourceUrl: string;
  provider: string;
  evidence: string;
}

export interface WebsiteDiscoveryOutcome {
  searched: boolean;
  candidate: WebsiteCandidate | null;
  /** Listing/social pages found (useful context, never treated as an official site). */
  profiles: { url: string; title: string }[];
}

export async function discoverWebsite(name: string, city?: string | null): Promise<WebsiteDiscoveryOutcome> {
  if (!websiteDiscoveryInfo.isConfigured()) return { searched: false, candidate: null, profiles: [] };
  const query = `"${name}" ${city ?? ""} official website`.trim();
  const { provider, results } = await webSearch(query, 10);
  const nameTokens = normalizeName(name).split(" ").filter((t) => t.length > 2);
  const profiles: { url: string; title: string }[] = [];
  let best: WebsiteCandidate | null = null;

  for (const r of results) {
    if (isListingOrSocialUrl(r.url)) {
      profiles.push({ url: r.url, title: r.title });
      continue;
    }
    const domain = domainOf(r.url);
    if (!domain) continue;
    const domainCore = domain.split(".")[0].replace(/[^a-z0-9]/g, "");
    const domainHits = nameTokens.filter((t) => domainCore.includes(t)).length;
    const titleSim = similarity(name, r.title);
    const cityHit = city ? (r.title + r.snippet).toLowerCase().includes(city.toLowerCase()) : false;
    let confidence = Math.round(titleSim * 60 + (nameTokens.length ? (domainHits / nameTokens.length) * 35 : 0) + (cityHit ? 10 : 0));
    confidence = Math.min(95, confidence);
    if (confidence >= 45 && (!best || confidence > best.confidence)) {
      const u = new URL(r.url);
      best = {
        url: `${u.protocol}//${u.host}`,
        domain,
        confidence,
        sourceUrl: r.url,
        provider: provider.key,
        evidence: `Search result "${r.title}" for query ${query}`,
      };
    }
  }
  return { searched: true, candidate: best, profiles: profiles.slice(0, 5) };
}
