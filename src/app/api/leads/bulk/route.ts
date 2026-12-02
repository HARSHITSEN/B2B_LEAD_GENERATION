import { route, json, parseBody, clientIp } from "@/server/http";
import { bulkActionSchema } from "@/lib/validators";
import { bulkAssign, bulkStatus, softDeleteLeads } from "@/server/services/leads";
import { requireUser } from "@/server/auth";
import { can } from "@/lib/permissions";
import { AuthError } from "@/server/auth";
import { audit } from "@/server/audit";
import { prisma } from "@/server/db";
import { enqueue } from "@/server/jobs/queue";

export const POST = route({ permission: "leads.write", limit: 30 }, async ({ req }) => {
  const user = await requireUser();
  const body = await parseBody(req, bulkActionSchema);
  const ip = clientIp(req);
  switch (body.action) {
    case "assign": {
      if (!can(user.role, "leads.assign")) throw new AuthError("You do not have permission to assign leads", 403);
      const n = await bulkAssign(body.ids, body.employeeId, user.id);
      await audit({ userId: user.id, action: "lead.bulk_assign", entityType: "lead", changes: { ids: body.ids, employeeId: body.employeeId }, ip });
      return json({ updated: n });
    }
    case "status": {
      const r = await bulkStatus(body.ids, body.status, user.id);
      await audit({ userId: user.id, action: "lead.bulk_status", entityType: "lead", changes: { ids: body.ids, status: body.status }, ip });
      return json(r);
    }
    case "delete": {
      if (!can(user.role, "leads.delete")) throw new AuthError("You do not have permission to delete leads", 403);
      const n = await softDeleteLeads(body.ids, user.id);
      await audit({ userId: user.id, action: "lead.bulk_delete", entityType: "lead", changes: { ids: body.ids }, ip });
      return json({ deleted: n });
    }
    case "analyze": {
      const leads = await prisma.lead.findMany({ where: { id: { in: body.ids }, deletedAt: null }, select: { businessId: true } });
      for (const l of leads) await enqueue("business.enrich", { businessId: l.businessId, analyze: true, contacts: true, userId: user.id });
      return json({ queued: leads.length });
    }
  }
});
