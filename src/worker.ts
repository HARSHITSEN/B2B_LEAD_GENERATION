// Standalone background worker: `npm run worker`.
// Use this in production instead of RUN_WORKER_IN_PROCESS when running multiple web instances.
import "dotenv/config";
import { startWorker } from "./server/jobs/worker";

startWorker().catch((e) => {
  console.error("[worker] failed to start", e);
  process.exit(1);
});
