import { route, json, parseBody, HttpError } from "@/server/http";
import { noteSchema } from "@/lib/validators";
import { prisma } from "@/server/db";
import { can } from "@/lib/permissions";

async function own(id: string, userId: string, role: Parameters<typeof can>[0]) {
  const note = await prisma.note.findUniqueOrThrow({ where: { id } });
  if (note.userId !== userId && !can(role, "leads.delete")) throw new HttpError(403, "You can only change your own notes");
  return note;
}

export const PATCH = route<{ id: string }>({ permission: "leads.write" }, async ({ req, user, params }) => {
  await own(params.id, user.id, user.role);
  const { content } = await parseBody(req, noteSchema);
  return json(await prisma.note.update({ where: { id: params.id }, data: { content } }));
});

export const DELETE = route<{ id: string }>({ permission: "leads.write" }, async ({ user, params }) => {
  await own(params.id, user.id, user.role);
  await prisma.note.delete({ where: { id: params.id } });
  return json({ ok: true });
});
