import { route, json, parseBody, notFound } from "@/server/http";
import { noteSchema } from "@/lib/validators";
import { prisma } from "@/server/db";
import { logActivity } from "@/server/services/activity";

export const POST = route<{ id: string }>({ permission: "leads.write" }, async ({ req, user, params }) => {
  const { content } = await parseBody(req, noteSchema);
  const lead = await prisma.lead.findFirst({ where: { id: params.id, deletedAt: null } });
  if (!lead) throw notFound("Lead");
  const note = await prisma.$transaction(async (tx) => {
    const n = await tx.note.create({ data: { leadId: params.id, content, userId: user.id } });
    await logActivity(tx, { leadId: params.id, type: "NOTE_ADDED", title: "Note added", description: content.slice(0, 280), userId: user.id });
    return n;
  });
  return json(note, { status: 201 });
});
