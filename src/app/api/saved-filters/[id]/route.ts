import { route, json } from "@/server/http";
import { prisma } from "@/server/db";

export const DELETE = route<{ id: string }>({}, async ({ user, params }) => {
  await prisma.savedFilter.deleteMany({ where: { id: params.id, userId: user.id } });
  return json({ ok: true });
});
