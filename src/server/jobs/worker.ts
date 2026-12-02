// Worker: consumes the queue (BullMQ or Postgres) and runs the scheduler for periodic jobs.
import { Worker } from "bullmq";
import { prisma } from "../db";
import { QUEUE_NAME, enqueue, redisConnection, usingRedis, type JobType } from "./queue";
import { runHandler } from "./handlers";

const POLL_MS = 2000;
const CONCURRENCY = 4;
const REMINDER_INTERVAL_MS = 10 * 60_000;
const STALE_LOCK_MS = 20 * 60_000;

let started = false;

export async function startWorker() {
  if (started) return;
  started = true;
  if (usingRedis()) await startBullWorker();
  else startPostgresWorker();
  console.log(`[worker] started (${usingRedis() ? "BullMQ/Redis" : "Postgres queue"})`);
}

async function startBullWorker() {
  const worker = new Worker(
    QUEUE_NAME,
    async (job) => {
      await runHandler(job.name as JobType, job.data);
    },
    { connection: redisConnection(), concurrency: CONCURRENCY },
  );
  worker.on("failed", (job, err) => console.error(`[worker] ${job?.name} failed:`, err.message));
  // Repeatable reminder scan
  const { Queue } = await import("bullmq");
  const q = new Queue(QUEUE_NAME, { connection: redisConnection() });
  await q.upsertJobScheduler("reminders-scan", { every: REMINDER_INTERVAL_MS }, { name: "reminders.scan", data: {} });
  await enqueue("reminders.scan", {});
}

function startPostgresWorker() {
  let active = 0;

  const tick = async () => {
    while (active < CONCURRENCY) {
      const job = await claimNext().catch((e) => {
        console.error("[worker] claim failed", e);
        return null;
      });
      if (!job) break;
      active++;
      void execute(job).finally(() => {
        active--;
      });
    }
  };

  setInterval(() => void tick(), POLL_MS);
  void tick();

  // Periodic: reminder scan + recover jobs whose worker died mid-run.
  const periodic = async () => {
    try {
      await prisma.queueJob.updateMany({
        where: { status: "RUNNING", lockedAt: { lt: new Date(Date.now() - STALE_LOCK_MS) } },
        data: { status: "PENDING", lockedAt: null },
      });
      await runHandler("reminders.scan", {});
    } catch (e) {
      console.error("[worker] periodic task failed", e);
    }
  };
  setInterval(() => void periodic(), REMINDER_INTERVAL_MS);
  void periodic();
}

interface ClaimedJob {
  id: string;
  type: string;
  payload: unknown;
  attempts: number;
  maxAttempts: number;
}

async function claimNext(): Promise<ClaimedJob | null> {
  const rows = await prisma.$queryRaw<ClaimedJob[]>`
    UPDATE queue_jobs SET status = 'RUNNING', "lockedAt" = now(), attempts = attempts + 1, "updatedAt" = now()
    WHERE id = (
      SELECT id FROM queue_jobs
      WHERE status = 'PENDING' AND "runAt" <= now()
      ORDER BY "runAt" ASC
      FOR UPDATE SKIP LOCKED
      LIMIT 1
    )
    RETURNING id, type, payload, attempts, "maxAttempts"`;
  return rows[0] ?? null;
}

async function execute(job: ClaimedJob) {
  try {
    await runHandler(job.type as JobType, job.payload as never);
    await prisma.queueJob.update({ where: { id: job.id }, data: { status: "DONE", lockedAt: null } });
  } catch (err) {
    const message = (err as Error).message ?? String(err);
    const giveUp = job.attempts >= job.maxAttempts;
    console.error(`[worker] ${job.type} attempt ${job.attempts} failed: ${message}`);
    await prisma.queueJob.update({
      where: { id: job.id },
      data: {
        status: giveUp ? "FAILED" : "PENDING",
        lockedAt: null,
        lastError: message.slice(0, 2000),
        runAt: new Date(Date.now() + 5000 * 2 ** job.attempts),
      },
    });
  }
}
