import type { JobPayloads, JobType } from "./queue";
import { runDiscoveryJob } from "../services/discovery";
import { enrichBusiness } from "../services/enrichment";
import { scanFollowUpReminders } from "../services/followups";
import { recomputeAllScores } from "../services/business";

export async function runHandler<T extends JobType>(type: T, payload: JobPayloads[T]) {
  switch (type) {
    case "discovery.run":
      return runDiscoveryJob((payload as JobPayloads["discovery.run"]).jobId);
    case "business.enrich": {
      const p = payload as JobPayloads["business.enrich"];
      return enrichBusiness(p.businessId, { analyze: p.analyze, contacts: p.contacts, userId: p.userId });
    }
    case "reminders.scan":
      return scanFollowUpReminders();
    case "business.rescore-all":
      return recomputeAllScores();
    default:
      throw new Error(`Unknown job type: ${type}`);
  }
}
