// Background job queue.
//  • REDIS_URL set  → BullMQ (Redis) queue "trivora".
//  • otherwise      → Postgres-backed queue (`queue_jobs` table, claimed with FOR UPDATE SKIP LOCKED).
// Both backends call the same handlers (./handlers.ts), so behaviour is identical.
import { Queue } from "bullmq";
import IORedis from "ioredis";
import { prisma } from "../db";
import { env } from "../env";
import type { Prisma } from "@/generated/prisma/client";

export const QUEUE_NAME = "trivora";

export type JobType = "discovery.run" | "business.enrich" | "reminders.scan" | "business.rescore-all";

export interface JobPayloads {
  "discovery.run": { jobId: string };
  "business.enrich": { businessId: string; analyze: boolean; contacts: boolean; userId?: string | null };
  "reminders.scan": Record<string, never>;
  "business.rescore-all": Record<string, never>;
}

export const usingRedis = () => !!env.REDIS_URL;

let redis: IORedis | null = null;
export function redisConnection() {
  if (!redis) redis = new IORedis(env.REDIS_URL!, { maxRetriesPerRequest: null });
  return redis;
}

let bullQueue: Queue | null = null;
function queue() {
  if (!bullQueue) bullQueue = new Queue(QUEUE_NAME, { connection: redisConnection() });
  return bullQueue;
}

export async function enqueue<T extends JobType>(
  type: T,
  payload: JobPayloads[T],
  opts: { delayMs?: number; maxAttempts?: number; dedupeId?: string } = {},
) {
  const attempts = opts.maxAttempts ?? 3;
  if (usingRedis()) {
    await queue().add(type, payload, {
      attempts,
      backoff: { type: "exponential", delay: 5000 },
      delay: opts.delayMs,
      jobId: opts.dedupeId,
      removeOnComplete: 1000,
      removeOnFail: 5000,
    });
    return;
  }
  await prisma.queueJob.create({
    data: {
      type,
      payload: payload as Prisma.InputJsonValue,
      maxAttempts: attempts,
      runAt: new Date(Date.now() + (opts.delayMs ?? 0)),
    },
  });
}

export async function queueStats() {
  if (usingRedis()) {
    const c = await queue().getJobCounts("waiting", "active", "delayed", "failed", "completed");
    return { backend: "redis" as const, pending: (c.waiting ?? 0) + (c.delayed ?? 0), running: c.active ?? 0, failed: c.failed ?? 0 };
  }
  const rows = await prisma.queueJob.groupBy({ by: ["status"], _count: true });
  const get = (s: string) => rows.find((r) => r.status === s)?._count ?? 0;
  return { backend: "postgres" as const, pending: get("PENDING"), running: get("RUNNING"), failed: get("FAILED") };
}
