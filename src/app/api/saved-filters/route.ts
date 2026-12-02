import { z } from "zod";
import { route, json, parseBody } from "@/server/http";
import { prisma } from "@/server/db";

export const GET = route({}, async ({ req, user }) => {
  const scope = new URL(req.url).searchParams.get("scope") ?? "leads";
  return json(await prisma.savedFilter.findMany({ where: { userId: user.id, scope }, orderBy: { createdAt: "asc" } }));
});

export const POST = route({ limit: 30 }, async ({ req, user }) => {
  const body = await parseBody(req, z.object({ name: z.string().trim().min(1).max(60), scope: z.string().default("leads"), query: z.string().max(2000) }));
  return json(await prisma.savedFilter.create({ data: { ...body, userId: user.id } }), { status: 201 });
});
