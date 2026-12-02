import { z } from "zod";
import { route, json, parseBody, clientIp, HttpError } from "@/server/http";
import { retryFailed, setJobState } from "@/server/services/discovery";
import { audit } from "@/server/audit";

export const POST = route<{ id: string }>({ permission: "discovery.run" }, async ({ req, user, params }) => {
  const { action } = await parseBody(req, z.object({ action: z.enum(["pause", "resume", "cancel", "retry"]) }));
  let result: unknown;
  try {
    result = action === "retry" ? await retryFailed(params.id, user.id) : await setJobState(params.id, action);
  } catch (e) {
    if (e instanceof Error && !("code" in e)) throw new HttpError(409, e.message);
    throw e;
  }
  await audit({ userId: user.id, action: `discovery.${action}`, entityType: "discovery_job", entityId: params.id, ip: clientIp(req) });
  return json(result);
});
