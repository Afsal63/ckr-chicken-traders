import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import {
  createPurchaseTx,
  createSaleTx,
  recordPaymentTx,
  recordWastageTx,
} from "@/lib/accounting";
import { writeAuditLog } from "@/lib/audit";
import { apiError } from "@/lib/api-helper";
import { round2 } from "@/lib/utils";

const syncItemSchema = z.object({
  clientTxId: z.string().min(1),
  type: z.enum(["PURCHASE", "SALE", "EXPENSE", "PAYMENT", "WASTAGE"]),
  payload: z.record(z.string(), z.unknown()),
});

const syncBatchSchema = z.object({
  items: z.array(syncItemSchema),
});

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const { items } = syncBatchSchema.parse(await req.json());

    const results: Array<{
      clientTxId: string;
      status: "SYNCED" | "ERROR";
      error?: string;
    }> = [];

    for (const item of items) {
      try {
        const p = item.payload;
        if (item.type === "PURCHASE") {
          await createPurchaseTx(
            {
              purchaseDate: new Date(String(p.purchaseDate)),
              supplierId: String(p.supplierId),
              totalQuantityKg: Number(p.totalQuantityKg),
              ratePerKg: Number(p.ratePerKg),
              additionalCharges: Number(p.additionalCharges || 0),
              amountPaid: Number(p.amountPaid || 0),
              paymentMethod: (p.paymentMethod as "CASH" | "UPI" | "BANK") || "CASH",
              notes: p.notes ? String(p.notes) : null,
              clientTxId: item.clientTxId,
            },
            user.userId
          );
        } else if (item.type === "SALE") {
          await createSaleTx(
            {
              saleDate: new Date(String(p.saleDate)),
              outletId: String(p.outletId),
              totalQuantityKg: Number(p.totalQuantityKg),
              ratePerKg: Number(p.ratePerKg),
              discountAmount: Number(p.discountAmount || 0),
              amountReceived: Number(p.amountReceived || 0),
              paymentMethod: (p.paymentMethod as "CASH" | "UPI" | "BANK") || "CASH",
              notes: p.notes ? String(p.notes) : null,
              clientTxId: item.clientTxId,
            },
            user.userId
          );
        } else if (item.type === "EXPENSE") {
          const existing = await prisma.expense.findUnique({
            where: { clientTxId: item.clientTxId },
          });
          if (!existing) {
            const exp = await prisma.expense.create({
              data: {
                expenseDate: new Date(String(p.expenseDate)),
                categoryId: String(p.categoryId),
                description: String(p.description),
                amount: round2(Number(p.amount)),
                paymentMethod: (p.paymentMethod as "CASH" | "UPI" | "BANK") || "CASH",
                vehicleId: p.vehicleId ? String(p.vehicleId) : null,
                outletId: p.outletId ? String(p.outletId) : null,
                notes: p.notes ? String(p.notes) : null,
                receiptUrl: p.receiptUrl ? String(p.receiptUrl) : null,
                clientTxId: item.clientTxId,
                createdById: user.userId,
              },
              include: { category: true },
            });
            await writeAuditLog(prisma, {
              userId: user.userId,
              action: "CREATE",
              entityType: "EXPENSE",
              entityId: exp.id,
              summary: `Synced offline expense (${exp.category.name}): ₹${round2(Number(p.amount))}`,
            });
          }
        } else if (item.type === "PAYMENT") {
          await recordPaymentTx(
            {
              paymentDate: new Date(String(p.paymentDate)),
              direction: p.direction as "RECEIPT_FROM_OUTLET" | "PAYMENT_TO_SUPPLIER",
              amount: Number(p.amount),
              paymentMethod: (p.paymentMethod as "CASH" | "UPI" | "BANK") || "CASH",
              outletId: p.outletId ? String(p.outletId) : null,
              supplierId: p.supplierId ? String(p.supplierId) : null,
              saleId: p.saleId ? String(p.saleId) : null,
              purchaseId: p.purchaseId ? String(p.purchaseId) : null,
              referenceNo: p.referenceNo ? String(p.referenceNo) : null,
              notes: p.notes ? String(p.notes) : null,
              clientTxId: item.clientTxId,
            },
            user.userId
          );
        } else if (item.type === "WASTAGE") {
          await recordWastageTx(
            {
              wastageDate: new Date(String(p.date)),
              quantityKg: Number(p.quantityKg),
              reason: p.reason as
                | "DEAD_BIRD"
                | "WEIGHT_SHRINKAGE"
                | "DRESSING_LOSS"
                | "SPOILAGE"
                | "OTHER",
              notes: p.notes ? String(p.notes) : null,
              clientTxId: item.clientTxId,
            },
            user.userId
          );
        }

        results.push({ clientTxId: item.clientTxId, status: "SYNCED" });
      } catch (err) {
        results.push({
          clientTxId: item.clientTxId,
          status: "ERROR",
          error: err instanceof Error ? err.message : "Sync failed",
        });
      }
    }

    return NextResponse.json({ results });
  } catch (err) {
    return apiError(err);
  }
}
