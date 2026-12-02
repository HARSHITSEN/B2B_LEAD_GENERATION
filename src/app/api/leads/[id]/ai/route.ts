import { z } from "zod";
import { route, json, parseBody } from "@/server/http";
import { AI_TASKS, runAiTask } from "@/server/ai/claude";

export const maxDuration = 120;

export const POST = route<{ id: string }>({ permission: "ai.use", limit: 20 }, async ({ req, user, params }) => {
  const { task } = await parseBody(req, z.object({ task: z.enum(AI_TASKS) }));
  return json(await runAiTask(params.id, task, user.id));
});
