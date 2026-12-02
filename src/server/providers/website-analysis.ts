// WebsiteAnalysisProvider — fetches an official homepage (respecting robots.txt) and grades it.
// Classification rules:
//   no URL                       → decided by caller (NO_WEBSITE only with corroborating evidence, else UNKNOWN)
//   unreachable / DNS / 404 / 5xx / parked domain → WEBSITE_UNAVAILABLE
//   blocked (401/403/robots)      → UNKNOWN (we could not verify)
//   reachable, quality < 70       → NEEDS_IMPROVEMENT
//   reachable, quality ≥ 70       → GOOD_WEBSITE
import * as cheerio from "cheerio";
import { env } from "../env";
import { ensureOk, throttle, tracked, type ProviderInfo } from "./base";
import { politeFetch, fetchWithTimeout } from "./fetcher";
import { INDUSTRY_CONFIG, type IndustryKey, type WebsiteStatusKey } from "@/lib/constants";

export const websiteAnalyzerInfo: ProviderInfo = {
  key: "website_analyzer",
  name: "Website Analyzer",
  kind: "website",
  description:
    "Built-in. Checks availability, SSL, mobile responsiveness, load time, booking features and outdated technology on the business's official website. Honours robots.txt.",
  envVars: [],
  isConfigured: () => true,
};

export const pageSpeedInfo: ProviderInfo = {
  key: "pagespeed",
  name: "Google PageSpeed Insights",
  kind: "website",
  description: "Optional. Adds a Lighthouse mobile performance score to each website analysis.",
  envVars: ["PAGESPEED_API_KEY"],
  docsUrl: "https://developers.google.com/speed/docs/insights/v5/get-started",
  isConfigured: () => !!env.PAGESPEED_API_KEY,
};

type Tri = "YES" | "NO" | "UNKNOWN";

export interface WebsiteAnalysisResult {
  url: string;
  status: WebsiteStatusKey;
  exists: Tri;
  httpStatus: number | null;
  loadTimeMs: number | null;
  ssl: Tri;
  mobileResponsive: Tri;
  hasOnlineBooking: Tri;
  hasMobileApp: Tri;
  qualityScore: number | null;
  issues: string[];
  signals: Record<string, unknown>;
  html?: string;
  finalUrl?: string;
}

const PARKED_PATTERNS = [
  /this domain (is|may be) for sale/i,
  /domain (is )?parked/i,
  /buy this domain/i,
  /parkingcrew|sedoparking|bodis\.com|dan\.com\/buy/i,
  /website (is )?(coming soon|under construction)/i,
  /account (has been )?suspended/i,
  /default web site page|apache2 (ubuntu|debian) default page|welcome to nginx/i,
];

export async function analyzeWebsite(url: string, industry: IndustryKey): Promise<WebsiteAnalysisResult> {
  const base: WebsiteAnalysisResult = {
    url,
    status: "UNKNOWN",
    exists: "UNKNOWN",
    httpStatus: null,
    loadTimeMs: null,
    ssl: "UNKNOWN",
    mobileResponsive: "UNKNOWN",
    hasOnlineBooking: "UNKNOWN",
    hasMobileApp: "UNKNOWN",
    qualityScore: null,
    issues: [],
    signals: {},
  };

  const res = await politeFetch(url, { timeoutMs: 20_000 });
  base.loadTimeMs = res.timeMs || null;
  base.httpStatus = res.status;
  base.finalUrl = res.finalUrl;

  if (res.blockedByRobots) {
    base.issues.push("robots.txt disallows automated analysis — verify manually");
    base.exists = "YES";
    return base;
  }
  if (res.status === null) {
    // Network-level failure: DNS, refused, TLS, timeout
    base.status = "WEBSITE_UNAVAILABLE";
    base.exists = "YES";
    base.issues.push(`Website could not be reached (${res.error ?? "network error"})`);
    // An https-only failure may be a broken certificate — try plain http once.
    if (url.startsWith("https://")) {
      const retry = await politeFetch(url.replace(/^https:/, "http:"), { timeoutMs: 15_000, checkRobots: false });
      if (retry.ok) {
        base.issues.push("HTTPS is broken; site only loads over insecure HTTP");
        return grade({ ...base, status: "UNKNOWN", issues: base.issues }, retry.html, retry.finalUrl, retry.status!, retry.timeMs, retry.headers, industry);
      }
    }
    return base;
  }
  if (res.status === 401 || res.status === 403 || res.status === 429) {
    base.exists = "YES";
    base.issues.push(`Site refused automated access (HTTP ${res.status}) — verify manually`);
    return base;
  }
  if (res.status >= 400) {
    base.status = "WEBSITE_UNAVAILABLE";
    base.exists = "YES";
    base.issues.push(`Website returned HTTP ${res.status}`);
    return base;
  }
  return grade(base, res.html, res.finalUrl, res.status, res.timeMs, res.headers, industry);
}

async function grade(
  base: WebsiteAnalysisResult,
  html: string,
  finalUrl: string,
  status: number,
  timeMs: number,
  headers: Headers | null,
  industry: IndustryKey,
): Promise<WebsiteAnalysisResult> {
  const r = { ...base, exists: "YES" as Tri, httpStatus: status, loadTimeMs: timeMs, html, finalUrl };
  const issues = [...base.issues];
  const $ = cheerio.load(html);
  const text = $("body").text().replace(/\s+/g, " ");
  const lower = (text + " " + $("title").text()).toLowerCase();

  if (PARKED_PATTERNS.some((p) => p.test(html.slice(0, 60_000))) || text.trim().length < 80) {
    r.status = "WEBSITE_UNAVAILABLE";
    r.issues = [...issues, text.trim().length < 80 ? "Page has almost no content" : "Domain appears parked, suspended or under construction"];
    r.signals = { title: $("title").text().trim().slice(0, 200), textLength: text.length };
    return r;
  }

  let score = 100;
  const penalize = (pts: number, msg: string) => {
    score -= pts;
    issues.push(msg);
  };

  // SSL
  const https = finalUrl.startsWith("https://");
  r.ssl = https ? "YES" : "NO";
  if (!https) penalize(20, "No SSL certificate (site served over HTTP)");

  // Mobile responsiveness: viewport meta + responsive CSS hints
  const viewport = $('meta[name="viewport"]').attr("content") ?? "";
  const hasViewport = /width\s*=\s*device-width/i.test(viewport);
  const mediaQueries = /@media[^{]*\((max|min)-width/i.test(html);
  const responsiveFramework = /bootstrap|tailwind|foundation|elementor|wp-block|flex|grid/i.test(html);
  r.mobileResponsive = hasViewport ? "YES" : "NO";
  if (!hasViewport) penalize(25, "Not mobile responsive (no viewport meta tag)");
  else if (!mediaQueries && !responsiveFramework) issues.push("Responsive layout could not be confirmed");

  // Speed
  if (timeMs > 6000) penalize(15, `Slow to load (${(timeMs / 1000).toFixed(1)}s server response)`);
  else if (timeMs > 3000) penalize(7, `Somewhat slow (${(timeMs / 1000).toFixed(1)}s server response)`);

  // Outdated technology signals
  const tableLayout = $("table").length > 6 && $("div").length < 30;
  if (tableLayout) penalize(10, "Table-based layout (outdated design technique)");
  if (/<(font|center|marquee|frameset|blink)\b/i.test(html)) penalize(10, "Uses obsolete HTML tags (font/center/marquee)");
  if (/\.swf\b|shockwave-flash/i.test(html)) penalize(15, "Uses Flash content");
  const jq = html.match(/jquery[.-]?(\d)\.(\d+)/i);
  if (jq && Number(jq[1]) < 2) penalize(5, `Old jQuery version (${jq[1]}.${jq[2]})`);

  const years = [...text.matchAll(/(?:©|&copy;|copyright)\s*(?:\d{4}\s*[-–]\s*)?(\d{4})/gi)].map((m) => Number(m[1]));
  const copyrightYear = years.length ? Math.max(...years) : null;
  const currentYear = new Date().getFullYear();
  if (copyrightYear && copyrightYear >= 1995 && currentYear - copyrightYear >= 3)
    penalize(10, `Copyright notice last updated ${copyrightYear}`);

  // SEO basics
  const title = $("title").text().trim();
  const description = $('meta[name="description"]').attr("content")?.trim() ?? "";
  if (!title) penalize(5, "Missing page title");
  if (!description) penalize(4, "Missing meta description");
  const imgs = $("img");
  const noAlt = imgs.filter((_, el) => !$(el).attr("alt")).length;
  if (imgs.length > 5 && noAlt / imgs.length > 0.6) penalize(3, "Most images lack alt text");

  // Features
  const bookingKw = INDUSTRY_CONFIG[industry].bookingKeywords;
  const hasForm = $("form").length > 0;
  const bookingHit = bookingKw.find((k) => lower.includes(k));
  r.hasOnlineBooking = bookingHit ? "YES" : "NO";
  if (r.hasOnlineBooking === "NO") issues.push("No online booking / enquiry flow detected");

  const appLinks = $('a[href*="play.google.com/store/apps"], a[href*="apps.apple.com"], a[href*="itunes.apple.com"]')
    .map((_, el) => $(el).attr("href"))
    .get();
  r.hasMobileApp = appLinks.length ? "YES" : "NO";

  const social = $('a[href*="facebook.com"], a[href*="instagram.com"], a[href*="linkedin.com"], a[href*="youtube.com"], a[href*="twitter.com"], a[href*="x.com/"]')
    .map((_, el) => $(el).attr("href"))
    .get()
    .slice(0, 10);

  const generator = $('meta[name="generator"]').attr("content") ?? null;
  r.signals = {
    title: title.slice(0, 200),
    description: description.slice(0, 300),
    generator,
    copyrightYear,
    pageBytes: html.length,
    hasViewport,
    hasMediaQueries: mediaQueries,
    bookingKeyword: bookingHit ?? null,
    hasForm,
    appLinks: [...new Set(appLinks)].slice(0, 5),
    socialLinks: [...new Set(social)],
    server: headers?.get("server") ?? null,
    finalUrl,
  };

  // Optional Lighthouse mobile performance score.
  if (pageSpeedInfo.isConfigured()) {
    try {
      const perf = await pageSpeedScore(finalUrl);
      if (perf != null) {
        r.signals.pageSpeedMobile = perf;
        if (perf < 30) penalize(12, `Poor mobile performance (PageSpeed ${perf}/100)`);
        else if (perf < 50) penalize(6, `Below-average mobile performance (PageSpeed ${perf}/100)`);
      }
    } catch {
      issues.push("PageSpeed check failed");
    }
  }

  r.qualityScore = Math.max(0, Math.min(100, score));
  r.status = r.qualityScore >= 70 ? "GOOD_WEBSITE" : "NEEDS_IMPROVEMENT";
  r.issues = issues;
  return r;
}

async function pageSpeedScore(url: string): Promise<number | null> {
  return tracked(pageSpeedInfo, async () => {
    await throttle("pagespeed", 1000);
    const api = new URL("https://www.googleapis.com/pagespeedonline/v5/runPagespeed");
    api.searchParams.set("url", url);
    api.searchParams.set("strategy", "mobile");
    api.searchParams.set("category", "performance");
    api.searchParams.set("key", env.PAGESPEED_API_KEY!);
    const res = await fetchWithTimeout(api.toString(), { timeoutMs: 60_000 });
    await ensureOk(res, "PageSpeed");
    const data = (await res.json()) as { lighthouseResult?: { categories?: { performance?: { score?: number } } } };
    const s = data.lighthouseResult?.categories?.performance?.score;
    return s == null ? null : Math.round(s * 100);
  });
}
