import { prisma } from "../db";
import type { ActivityType, Prisma } from "@/generated/prisma/client";

type Tx = Prisma.TransactionClient | typeof prisma;

export function logActivity(
  tx: Tx,
  data: { leadId?: string | null; type: ActivityType; title: string; description?: string | null; userId?: string | null; metadata?: Prisma.InputJsonValue },
) {
  return tx.activity.create({
    data: {
      leadId: data.leadId ?? null,
      type: data.type,
      title: data.title,
      description: data.description ?? null,
      userId: data.userId ?? null,
      metadata: data.metadata,
    },
  });
}
