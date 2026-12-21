import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import {
  getRemainingStockSummary,
  getSystemSettings,
  recordStockAdjustmentTx,
  recordWastageTx,
} from "@/lib/accounting";
import { apiError } from "@/lib/api-helper";

const inventoryActionSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("WASTAGE"),
    date: z.string().min(1),
    quantityKg: z.coerce.number().positive(),
    reason: z.enum(["DEAD_BIRD", "WEIGHT_SHRINKAGE", "DRESSING_LOSS", "SPOILAGE", "OTHER"]),
    notes: z.string().optional().nullable(),
    clientTxId: z.string().optional().nullable(),
  }),
  z.object({
    kind: z.literal("ADJUSTMENT"),
    date: z.string().min(1),
    adjustmentType: z.enum(["INCREASE", "DECREASE"]),
    quantityKg: z.coerce.number().positive(),
    reason: z.string().trim().min(1),
    unitCostPerKg: z.coerce.number().min(0).optional(),
    notes: z.string().optional().nullable(),
    clientTxId: z.string().optional().nullable(),
  }),
]);

export async function GET() {
  try {
    await requireAuth();
    const [stock, settings, openBatches, wastageRecords, adjustments, transactions] =
      await Promise.all([
        getRemainingStockSummary(),
        getSystemSettings(),
        prisma.purchaseItem.findMany({
          where: { remainingQtyKg: { gt: 0 }, purchase: { isDeleted: false } },
          include: {
            purchase: {
              select: {
                id: true,
                invoiceNo: true,
                purchaseDate: true,
                supplier: { select: { name: true } },
              },
            },
          },
          orderBy: [{ purchase: { purchaseDate: "asc" } }, { purchase: { createdAt: "asc" } }],
        }),
        prisma.wastageRecord.findMany({
          include: { createdBy: { select: { name: true } } },
          orderBy: { wastageDate: "desc" },
          take: 100,
        }),
        prisma.stockAdjustment.findMany({
          include: { createdBy: { select: { name: true } } },
          orderBy: { adjustmentDate: "desc" },
          take: 100,
        }),
        prisma.inventoryTransaction.findMany({
          include: { createdBy: { select: { name: true } } },
          orderBy: [{ txDate: "desc" }, { createdAt: "desc" }],
          take: 100,
        }),
      ]);

    return NextResponse.json({
      stock,
      settings,
      openBatches,
      wastageRecords,
      adjustments,
      transactions,
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = inventoryActionSchema.parse(await req.json());

    if (body.kind === "WASTAGE") {
      const wastage = await recordWastageTx(
        {
          wastageDate: new Date(body.date),
          quantityKg: body.quantityKg,
          reason: body.reason,
          notes: body.notes,
          clientTxId: body.clientTxId,
        },
        user.userId
      );
      return NextResponse.json({ wastage }, { status: 201 });
    } else {
      const adjustment = await recordStockAdjustmentTx(
        {
          adjustmentDate: new Date(body.date),
          adjustmentType: body.adjustmentType,
          quantityKg: body.quantityKg,
          reason: body.reason,
          unitCostPerKg: body.unitCostPerKg,
          notes: body.notes,
          clientTxId: body.clientTxId,
        },
        user.userId
      );
      return NextResponse.json({ adjustment }, { status: 201 });
    }
  } catch (err) {
    return apiError(err);
  }
}
