// Polite HTTP fetching for crawling official business websites:
// identifies itself, honours robots.txt, applies timeouts and per-host spacing, caps response size.
import { CRAWLER_UA } from "../env";
import { throttle } from "./base";

export interface FetchResult {
  ok: boolean;
  status: number | null;
  finalUrl: string;
  html: string;
  headers: Headers | null;
  timeMs: number;
  error?: string;
  blockedByRobots?: boolean;
}

const MAX_BYTES = 1_500_000;

export async function fetchWithTimeout(url: string, init: RequestInit & { timeoutMs?: number } = {}) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), init.timeoutMs ?? 15_000);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

// ── robots.txt ──
export interface RobotsRules {
  rules: { allow: boolean; path: string }[];
}
const robotsCache = new Map<string, { at: number; rules: RobotsRules | null }>();

export function parseRobots(txt: string, uaToken: string): RobotsRules {
  const lines = txt.split(/\r?\n/).map((l) => l.replace(/#.*$/, "").trim());
  const groups: { agents: string[]; rules: { allow: boolean; path: string }[] }[] = [];
  let current: (typeof groups)[number] | null = null;
  let lastWasAgent = false;
  for (const line of lines) {
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const field = m[1].toLowerCase();
    const value = m[2].trim();
    if (field === "user-agent") {
      if (!current || !lastWasAgent) {
        current = { agents: [], rules: [] };
        groups.push(current);
      }
      current.agents.push(value.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (!current) continue;
      if (field === "allow" || field === "disallow") {
        if (field === "disallow" && value === "") continue; // empty disallow = allow all
        current.rules.push({ allow: field === "allow", path: value });
      }
    }
  }
  const token = uaToken.toLowerCase();
  const specific = groups.filter((g) => g.agents.some((a) => a !== "*" && token.includes(a)));
  const chosen = specific.length ? specific : groups.filter((g) => g.agents.includes("*"));
  return { rules: chosen.flatMap((g) => g.rules) };
}

function ruleMatches(rulePath: string, path: string) {
  // Support "*" wildcards and "$" end anchors.
  const re = new RegExp(
    "^" + rulePath.split("*").map((s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join(".*").replace(/\\\$$/, "$"),
  );
  return re.test(path);
}

export async function isAllowedByRobots(url: string): Promise<boolean> {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  const origin = u.origin;
  const cached = robotsCache.get(origin);
  let rules: RobotsRules | null;
  if (cached && Date.now() - cached.at < 6 * 3600_000) {
    rules = cached.rules;
  } else {
    try {
      const res = await fetchWithTimeout(`${origin}/robots.txt`, { headers: { "User-Agent": CRAWLER_UA }, timeoutMs: 8000 });
      if (res.status === 401 || res.status === 403) {
        rules = { rules: [{ allow: false, path: "/" }] }; // access restricted → treat as disallow
      } else if (res.ok) {
        rules = parseRobots(await res.text(), CRAWLER_UA.split("/")[0]);
      } else {
        rules = null; // no robots.txt → allowed
      }
    } catch {
      rules = null;
    }
    robotsCache.set(origin, { at: Date.now(), rules });
  }
  if (!rules) return true;
  return robotsAllows(rules, u.pathname + u.search);
}

/** Longest matching rule wins; on a tie, Allow wins (Google / RFC 9309 semantics). */
export function robotsAllows(rules: RobotsRules, path: string): boolean {
  let best: { allow: boolean; path: string } | null = null;
  for (const r of rules.rules) {
    if (ruleMatches(r.path, path) && (!best || r.path.length > best.path.length || (r.path.length === best.path.length && r.allow))) best = r;
  }
  return best ? best.allow : true;
}

/** Fetch an HTML page politely. Never throws. */
export async function politeFetch(url: string, opts: { timeoutMs?: number; checkRobots?: boolean } = {}): Promise<FetchResult> {
  const started = Date.now();
  if (opts.checkRobots !== false && !(await isAllowedByRobots(url))) {
    return { ok: false, status: null, finalUrl: url, html: "", headers: null, timeMs: 0, blockedByRobots: true, error: "Disallowed by robots.txt" };
  }
  try {
    await throttle(`host:${new URL(url).host}`, 1500);
    const res = await fetchWithTimeout(url, {
      headers: { "User-Agent": CRAWLER_UA, Accept: "text/html,application/xhtml+xml" },
      redirect: "follow",
      timeoutMs: opts.timeoutMs ?? 15_000,
    });
    let html = "";
    const type = res.headers.get("content-type") ?? "";
    if (type.includes("html") || type.includes("xml") || !type) {
      const reader = res.body?.getReader();
      if (reader) {
        const chunks: Uint8Array[] = [];
        let total = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          chunks.push(value);
          total += value.byteLength;
          if (total > MAX_BYTES) {
            await reader.cancel();
            break;
          }
        }
        html = new TextDecoder("utf-8", { fatal: false }).decode(Buffer.concat(chunks));
      }
    }
    return { ok: res.ok, status: res.status, finalUrl: res.url || url, html, headers: res.headers, timeMs: Date.now() - started };
  } catch (err) {
    const e = err as Error & { cause?: { code?: string } };
    const msg = e.name === "AbortError" ? "Timed out" : e.cause?.code ?? e.message;
    return { ok: false, status: null, finalUrl: url, html: "", headers: null, timeMs: Date.now() - started, error: msg };
  }
}
