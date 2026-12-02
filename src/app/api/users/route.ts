import { route, json, parseBody, clientIp, HttpError } from "@/server/http";
import { userCreateSchema } from "@/lib/validators";
import { prisma } from "@/server/db";
import { hashPassword } from "@/server/auth";
import { canManageRole } from "@/lib/permissions";
import { audit } from "@/server/audit";

export const GET = route({ permission: "users.manage" }, async () => {
  const users = await prisma.user.findMany({ orderBy: { createdAt: "asc" }, include: { role: true } });
  return json(users.map(({ passwordHash: _p, ...u }) => u));
});

export const POST = route({ permission: "users.manage", limit: 20 }, async ({ req, user }) => {
  const body = await parseBody(req, userCreateSchema);
  if (!canManageRole(user.role, body.role)) throw new HttpError(403, "Only a Super Admin can create another Super Admin");
  const role = await prisma.role.findUniqueOrThrow({ where: { name: body.role } });
  const created = await prisma.$transaction(async (tx) => {
    const u = await tx.user.create({ data: { name: body.name, email: body.email, passwordHash: await hashPassword(body.password), roleId: role.id } });
    if (body.createEmployee) {
      const existing = await tx.employee.findUnique({ where: { email: body.email } });
      if (existing) await tx.employee.update({ where: { id: existing.id }, data: { userId: u.id } });
      else await tx.employee.create({ data: { name: body.name, email: body.email, userId: u.id, designation: role.label } });
    }
    return u;
  });
  await audit({ userId: user.id, action: "user.create", entityType: "user", entityId: created.id, changes: { email: body.email, role: body.role }, ip: clientIp(req) });
  return json({ id: created.id }, { status: 201 });
});
