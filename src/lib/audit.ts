import type { DbTxClient } from "@/lib/db-types";
import { prisma } from "@/lib/prisma";

export type AuditTxClient = DbTxClient | typeof prisma;

export async function writeAuditLog(
  client: AuditTxClient,
  params: {
    userId: string;
    action: "CREATE" | "UPDATE" | "DELETE" | "LOGIN" | "SETTINGS_CHANGE";
    entityType: string;
    entityId: string;
    summary: string;
    beforeData?: unknown;
    afterData?: unknown;
  }
) {
  return client.auditLog.create({
    data: {
      userId: params.userId,
      action: params.action,
      entityType: params.entityType,
      entityId: params.entityId,
      summary: params.summary,
      beforeData: params.beforeData ?? undefined,
      afterData: params.afterData ?? undefined,
    },
  });
}
