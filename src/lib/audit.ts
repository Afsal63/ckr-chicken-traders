import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";

export type AuditTxClient = Prisma.TransactionClient | typeof prisma;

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
      beforeData: params.beforeData ? (params.beforeData as Prisma.InputJsonValue) : undefined,
      afterData: params.afterData ? (params.afterData as Prisma.InputJsonValue) : undefined,
    },
  });
}
