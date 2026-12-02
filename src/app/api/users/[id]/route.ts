import { route, json, parseBody, clientIp, HttpError } from "@/server/http";
import { userUpdateSchema } from "@/lib/validators";
import { prisma } from "@/server/db";
import { hashPassword } from "@/server/auth";
import { canManageRole } from "@/lib/permissions";
import type { RoleKey } from "@/lib/constants";
import { audit } from "@/server/audit";

export const PATCH = route<{ id: string }>({ permission: "users.manage" }, async ({ req, user, params }) => {
  const body = await parseBody(req, userUpdateSchema);
  const target = await prisma.user.findUniqueOrThrow({ where: { id: params.id }, include: { role: true } });
  if (!canManageRole(user.role, target.role.name as RoleKey)) throw new HttpError(403, "Only a Super Admin can modify a Super Admin");
  if (body.role && !canManageRole(user.role, body.role)) throw new HttpError(403, "Only a Super Admin can grant Super Admin");
  if (target.id === user.id && (body.isActive === false || (body.role && body.role !== user.role)))
    throw new HttpError(400, "You cannot deactivate yourself or change your own role");
  if (target.role.name === "SUPER_ADMIN" && (body.isActive === false || (body.role && body.role !== "SUPER_ADMIN"))) {
    const others = await prisma.user.count({ where: { role: { name: "SUPER_ADMIN" }, isActive: true, id: { not: target.id } } });
    if (!others) throw new HttpError(400, "At least one active Super Admin is required");
  }
  const data: Record<string, unknown> = {};
  if (body.name) data.name = body.name;
  if (body.isActive !== undefined) data.isActive = body.isActive;
  if (body.password) data.passwordHash = await hashPassword(body.password);
  if (body.role) data.roleId = (await prisma.role.findUniqueOrThrow({ where: { name: body.role } })).id;
  await prisma.user.update({ where: { id: params.id }, data });
  await audit({
    userId: user.id,
    action: "user.update",
    entityType: "user",
    entityId: params.id,
    changes: { ...body, password: body.password ? "(changed)" : undefined },
    ip: clientIp(req),
  });
  return json({ ok: true });
});
