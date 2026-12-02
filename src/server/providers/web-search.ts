// SearchProvider — web search used to find candidate official websites and public company pages.
// Backends: Google Programmable Search (Custom Search JSON API) and Brave Search API.
// Note: Microsoft retired the Bing Search APIs in August 2025, so Bing is intentionally not offered.
import { env } from "../env";
import { ensureOk, ProviderNotConfiguredError, throttle, tracked, type ProviderInfo } from "./base";
import type { WebSearchResult } from "./types";

export const googleCseInfo: ProviderInfo = {
  key: "google_cse",
  name: "Google Programmable Search",
  kind: "search",
  description:
    "Web search via the Custom Search JSON API. Used to find candidate official websites when the Places listing has none. Results are stored as unverified candidates.",
  envVars: ["GOOGLE_CSE_API_KEY", "GOOGLE_CSE_ID"],
  docsUrl: "https://developers.google.com/custom-search/v1/overview",
  isConfigured: () => !!env.GOOGLE_CSE_API_KEY && !!env.GOOGLE_CSE_ID,
};

export const braveSearchInfo: ProviderInfo = {
  key: "brave_search",
  name: "Brave Search API",
  kind: "search",
  description: "Alternative web search backend for website discovery (used if Google Programmable Search is not configured).",
  envVars: ["BRAVE_SEARCH_API_KEY"],
  docsUrl: "https://api-dashboard.search.brave.com/app/documentation/web-search/get-started",
  isConfigured: () => !!env.BRAVE_SEARCH_API_KEY,
};

async function googleSearch(query: string, count: number): Promise<WebSearchResult[]> {
  return tracked(
    googleCseInfo,
    async () => {
      await throttle("google_cse", 300);
      const url = new URL("https://www.googleapis.com/customsearch/v1");
      url.searchParams.set("key", env.GOOGLE_CSE_API_KEY!);
      url.searchParams.set("cx", env.GOOGLE_CSE_ID!);
      url.searchParams.set("q", query);
      url.searchParams.set("num", String(Math.min(10, count)));
      const res = await fetch(url);
      await ensureOk(res, "Google Programmable Search");
      const data = (await res.json()) as { items?: { title: string; link: string; snippet?: string }[] };
      return (data.items ?? []).map((i) => ({ title: i.title, url: i.link, snippet: i.snippet ?? "" }));
    },
    { query },
  );
}

async function braveSearch(query: string, count: number): Promise<WebSearchResult[]> {
  return tracked(
    braveSearchInfo,
    async () => {
      await throttle("brave_search", 1100); // free tier: 1 req/sec
      const url = new URL("https://api.search.brave.com/res/v1/web/search");
      url.searchParams.set("q", query);
      url.searchParams.set("count", String(Math.min(20, count)));
      const res = await fetch(url, {
        headers: { Accept: "application/json", "X-Subscription-Token": env.BRAVE_SEARCH_API_KEY! },
      });
      await ensureOk(res, "Brave Search");
      const data = (await res.json()) as { web?: { results?: { title: string; url: string; description?: string }[] } };
      return (data.web?.results ?? []).map((r) => ({
        title: r.title,
        url: r.url,
        snippet: (r.description ?? "").replace(/<[^>]+>/g, ""),
      }));
    },
    { query },
  );
}

export function activeSearchProvider(): ProviderInfo | null {
  if (googleCseInfo.isConfigured()) return googleCseInfo;
  if (braveSearchInfo.isConfigured()) return braveSearchInfo;
  return null;
}

export async function webSearch(query: string, count = 10): Promise<{ provider: ProviderInfo; results: WebSearchResult[] }> {
  const provider = activeSearchProvider();
  if (!provider) throw new ProviderNotConfiguredError("Web search");
  const results = provider.key === "google_cse" ? await googleSearch(query, count) : await braveSearch(query, count);
  return { provider, results };
}
