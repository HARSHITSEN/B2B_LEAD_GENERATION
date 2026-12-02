import { route, json, parseBody, clientIp } from "@/server/http";
import { employeeSchema } from "@/lib/validators";
import { prisma } from "@/server/db";
import { audit } from "@/server/audit";

export const GET = route({}, async () => json(await prisma.employee.findMany({ orderBy: { name: "asc" } })));

export const POST = route({ permission: "employees.manage" }, async ({ req, user }) => {
  const body = await parseBody(req, employeeSchema);
  const e = await prisma.employee.create({ data: body });
  await audit({ userId: user.id, action: "employee.create", entityType: "employee", entityId: e.id, ip: clientIp(req) });
  return json(e, { status: 201 });
});
