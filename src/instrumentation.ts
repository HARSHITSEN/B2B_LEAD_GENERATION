// Starts the background worker inside the Next.js server when RUN_WORKER_IN_PROCESS=true
// (convenient for development / single-instance deployments). In production you can instead run
// `npm run worker` as a separate process.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs" && process.env.RUN_WORKER_IN_PROCESS === "true") {
    const { startWorker } = await import("./server/jobs/worker");
    await startWorker();
  }
}
