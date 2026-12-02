// Provider infrastructure shared by every data-source adapter:
// rate limiting, retry with backoff, usage/error accounting and source attribution types.
import { prisma } from "../db";

export type ProviderKind = "discovery" | "search" | "website" | "contacts" | "directory" | "ai";

export interface ProviderInfo {
  key: string;
  name: string;
  kind: ProviderKind;
  description: string;
  /** Environment variables required for this provider to work. Empty = built in. */
  envVars: string[];
  docsUrl?: string;
  /** Set when there is no compliant automated integration; the provider can never be "connected". */
  unavailableReason?: string;
  isConfigured(): boolean;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    public retryable: boolean,
    public status?: number,
  ) {
    super(message);
  }
}

export class ProviderNotConfiguredError extends ProviderError {
  constructor(name: string) {
    super(`${name} is not configured. Add its API credentials in the environment (see Settings → API Configuration).`, false);
  }
}

// ── Rate limiting: simple per-provider minimum spacing between calls (works within one process). ──
const nextSlot = new Map<string, number>();
export async function throttle(key: string, minIntervalMs: number) {
  const now = Date.now();
  const at = Math.max(now, nextSlot.get(key) ?? 0);
  nextSlot.set(key, at + minIntervalMs);
  if (at > now) await new Promise((r) => setTimeout(r, at - now));
}

export async function withRetry<T>(fn: () => Promise<T>, opts: { retries?: number; baseMs?: number } = {}): Promise<T> {
  const retries = opts.retries ?? 3;
  const base = opts.baseMs ?? 800;
  let lastErr: unknown;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      const retryable = err instanceof ProviderError ? err.retryable : true;
      if (!retryable || attempt === retries) break;
      const delay = base * 2 ** attempt + Math.random() * 250;
      await new Promise((r) => setTimeout(r, delay));
    }
  }
  throw lastErr;
}

/** Map an HTTP response to a ProviderError with retryability (429/5xx are retryable). */
export async function ensureOk(res: Response, providerName: string) {
  if (res.ok) return;
  let detail = "";
  try {
    const text = await res.text();
    detail = text.slice(0, 300);
  } catch {}
  const retryable = res.status === 429 || res.status >= 500;
  throw new ProviderError(`${providerName} returned HTTP ${res.status}${detail ? `: ${detail}` : ""}`, retryable, res.status);
}

// ── Usage accounting ──
async function providerRow(info: Pick<ProviderInfo, "key" | "name">) {
  return prisma.dataProvider.upsert({
    where: { key: info.key },
    create: { key: info.key, name: info.name },
    update: {},
  });
}

export async function isProviderEnabled(key: string) {
  const row = await prisma.dataProvider.findUnique({ where: { key } });
  return row ? row.enabled : true;
}

export async function recordSuccess(info: Pick<ProviderInfo, "key" | "name">, requests = 1) {
  try {
    const row = await providerRow(info);
    await prisma.dataProvider.update({
      where: { id: row.id },
      data: { lastSuccessAt: new Date(), requestCount: { increment: requests } },
    });
  } catch (e) {
    console.error("[provider] recordSuccess failed", e);
  }
}

export async function recordError(info: Pick<ProviderInfo, "key" | "name">, err: unknown, context?: object) {
  const message = err instanceof Error ? err.message : String(err);
  try {
    const row = await providerRow(info);
    await prisma.$transaction([
      prisma.dataProvider.update({
        where: { id: row.id },
        data: { lastErrorAt: new Date(), lastError: message.slice(0, 1000), errorCount: { increment: 1 }, requestCount: { increment: 1 } },
      }),
      prisma.providerLog.create({
        data: { providerId: row.id, level: "error", message: message.slice(0, 2000), context: context as object },
      }),
    ]);
  } catch (e) {
    console.error("[provider] recordError failed", e);
  }
}

/** Run a provider call with retry and accounting. */
export async function tracked<T>(info: Pick<ProviderInfo, "key" | "name">, fn: () => Promise<T>, context?: object): Promise<T> {
  try {
    const result = await withRetry(fn);
    await recordSuccess(info);
    return result;
  } catch (err) {
    await recordError(info, err, context);
    throw err;
  }
}
