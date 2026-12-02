import { route, json, parseBody, clientIp } from "@/server/http";
import { employeeSchema } from "@/lib/validators";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit";

export const PATCH = route<{ id: string }>({ permission: "employees.manage" }, async ({ req, user, params }) => {
  const body = await parseBody(req, employeeSchema.partial());
  const e = await prisma.employee.update({ where: { id: params.id }, data: body });
  await audit({ userId: user.id, action: "employee.update", entityType: "employee", entityId: params.id, changes: body, ip: clientIp(req) });
  return json(e);
});

// Employees are deactivated rather than deleted so assignment history stays intact.
export const DELETE = route<{ id: string }>({ permission: "employees.manage" }, async ({ req, user, params }) => {
  await prisma.employee.update({ where: { id: params.id }, data: { isActive: false } });
  await audit({ userId: user.id, action: "employee.deactivate", entityType: "employee", entityId: params.id, ip: clientIp(req) });
  return json({ ok: true });
});
