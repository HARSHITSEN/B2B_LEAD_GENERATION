import { z } from "zod";
import { route, json, parseBody } from "@/server/http";
import { prisma } from "@/server/db";

export const GET = route({ limit: 240 }, async ({ user }) => {
  const items = await prisma.notification.findMany({
    where: { OR: [{ userId: user.id }, { userId: null }] },
    orderBy: { createdAt: "desc" },
    take: 30,
  });
  return json({ items });
});

export const PATCH = route({}, async ({ req, user }) => {
  const body = await parseBody(req, z.object({ ids: z.array(z.string()).optional(), all: z.boolean().optional() }));
  await prisma.notification.updateMany({
    where: { OR: [{ userId: user.id }, { userId: null }], readAt: null, ...(body.all ? {} : { id: { in: body.ids ?? [] } }) },
    data: { readAt: new Date() },
  });
  return json({ ok: true });
});
