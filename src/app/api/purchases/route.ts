import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfYear, endOfYear } from "date-fns";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { createPurchaseTx } from "@/lib/accounting";
import { apiError } from "@/lib/api-helper";
import { round2, round3 } from "@/lib/utils";

const createPurchaseSchema = z.object({
  purchaseDate: z.string().min(1),
  supplierId: z.string().min(1, "Supplier is required"),
  totalQuantityKg: z.coerce.number().positive("Quantity must be greater than 0"),
  ratePerKg: z.coerce.number().positive("Rate per KG must be greater than 0"),
  additionalCharges: z.coerce.number().min(0).default(0),
  amountPaid: z.coerce.number().min(0).default(0),
  paymentMethod: z.enum(["CASH", "UPI", "BANK"]).default("CASH"),
  notes: z.string().optional().nullable(),
  itemName: z.string().optional(),
  clientTxId: z.string().optional().nullable(),
});

export async function GET(req: NextRequest) {
  try {
    await requireAuth();
    const { searchParams } = new URL(req.url);
    const start = searchParams.get("start");
    const end = searchParams.get("end");
    const supplierId = searchParams.get("supplierId");
    const status = searchParams.get("status");
    const q = searchParams.get("q")?.trim();

    const now = new Date();
    const where: Record<string, unknown> = { isDeleted: false };
    if (start || end) {
      where.purchaseDate = {
        ...(start ? { gte: startOfDay(new Date(start)) } : {}),
        ...(end ? { lte: endOfDay(new Date(end)) } : {}),
      };
    }
    if (supplierId && supplierId !== "ALL") where.supplierId = supplierId;
    if (status && status !== "ALL") where.paymentStatus = status;
    if (q) {
      where.OR = [
        { invoiceNo: { contains: q, mode: "insensitive" } },
        { notes: { contains: q, mode: "insensitive" } },
        { supplier: { name: { contains: q, mode: "insensitive" } } },
      ];
    }

    const [purchases, dayAgg, weekAgg, monthAgg, yearAgg] = await Promise.all([
      prisma.purchase.findMany({
        where,
        include: {
          supplier: { select: { id: true, name: true, phone: true } },
          items: true,
          createdBy: { select: { name: true } },
        },
        orderBy: [{ purchaseDate: "desc" }, { createdAt: "desc" }],
        take: 250,
      }),
      prisma.purchase.aggregate({
        where: { isDeleted: false, purchaseDate: { gte: startOfDay(now), lte: endOfDay(now) } },
        _sum: { totalAmount: true, totalQuantityKg: true },
      }),
      prisma.purchase.aggregate({
        where: {
          isDeleted: false,
          purchaseDate: { gte: startOfWeek(now, { weekStartsOn: 1 }), lte: endOfWeek(now, { weekStartsOn: 1 }) },
        },
        _sum: { totalAmount: true, totalQuantityKg: true },
      }),
      prisma.purchase.aggregate({
        where: { isDeleted: false, purchaseDate: { gte: startOfMonth(now), lte: endOfMonth(now) } },
        _sum: { totalAmount: true, totalQuantityKg: true },
      }),
      prisma.purchase.aggregate({
        where: { isDeleted: false, purchaseDate: { gte: startOfYear(now), lte: endOfYear(now) } },
        _sum: { totalAmount: true, totalQuantityKg: true },
      }),
    ]);

    return NextResponse.json({
      purchases,
      summaries: {
        daily: { amount: round2(dayAgg._sum.totalAmount), kg: round3(dayAgg._sum.totalQuantityKg) },
        weekly: { amount: round2(weekAgg._sum.totalAmount), kg: round3(weekAgg._sum.totalQuantityKg) },
        monthly: { amount: round2(monthAgg._sum.totalAmount), kg: round3(monthAgg._sum.totalQuantityKg) },
        yearly: { amount: round2(yearAgg._sum.totalAmount), kg: round3(yearAgg._sum.totalQuantityKg) },
      },
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = createPurchaseSchema.parse(await req.json());
    const purchase = await createPurchaseTx(
      {
        ...body,
        purchaseDate: new Date(body.purchaseDate),
      },
      user.userId
    );
    return NextResponse.json({ purchase }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}
