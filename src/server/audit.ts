import { prisma } from "./db";
import type { Prisma } from "@/generated/prisma/client";

export async function audit(params: {
  userId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  changes?: Prisma.InputJsonValue;
  ip?: string | null;
}) {
  try {
    await prisma.auditLog.create({
      data: {
        userId: params.userId ?? null,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId ?? null,
        changes: params.changes,
        ip: params.ip ?? null,
      },
    });
  } catch (e) {
    // Auditing must never break the user action; log and continue.
    console.error("[audit] failed to write audit log", e);
  }
}

/** Shallow diff of two plain objects, for audit "changes" payloads. */
export function diff(before: Record<string, unknown>, after: Record<string, unknown>): Prisma.InputJsonValue {
  const out: Record<string, { from: unknown; to: unknown }> = {};
  for (const k of Object.keys(after)) {
    const a = before[k];
    const b = after[k];
    if (JSON.stringify(a) !== JSON.stringify(b)) out[k] = { from: a ?? null, to: b ?? null };
  }
  return JSON.parse(JSON.stringify(out)) as Prisma.InputJsonValue;
}
