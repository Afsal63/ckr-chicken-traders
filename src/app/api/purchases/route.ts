import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfYear, endOfYear } from "date-fns";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { createPurchaseTx } from "@/lib/accounting";
import { apiError } from "@/lib/api-helper";
import { round2, round3, sumByPaymentMethod, toNum } from "@/lib/utils";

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

    const [purchases, dayAgg, weekAgg, monthAgg, yearAgg, weekPayments] = await Promise.all([
      prisma.purchase.findMany({
        where,
        include: {
          supplier: { select: { id: true, name: true, phone: true, openingBalance: true } },
          items: true,
          payments: {
            where: { isDeleted: false },
            select: { id: true, paymentNo: true, amount: true, paymentMethod: true, paymentDate: true },
            orderBy: { createdAt: "desc" },
          },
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
        _sum: { totalAmount: true, totalQuantityKg: true, balanceAmount: true },
      }),
      prisma.purchase.aggregate({
        where: { isDeleted: false, purchaseDate: { gte: startOfMonth(now), lte: endOfMonth(now) } },
        _sum: { totalAmount: true, totalQuantityKg: true },
      }),
      prisma.purchase.aggregate({
        where: { isDeleted: false, purchaseDate: { gte: startOfYear(now), lte: endOfYear(now) } },
        _sum: { totalAmount: true, totalQuantityKg: true },
      }),
      prisma.payment.findMany({
        where: {
          isDeleted: false,
          direction: "PAYMENT_TO_SUPPLIER",
          paymentDate: { gte: startOfWeek(now, { weekStartsOn: 1 }), lte: endOfWeek(now, { weekStartsOn: 1 }) },
        },
        select: { amount: true, paymentMethod: true },
      }),
    ]);

    // Compute per-purchase Old / Previous Balance & Running Payable per supplier
    const supplierIds = Array.from(new Set(purchases.map((p) => p.supplierId)));
    const allSupplierPurchases = supplierIds.length
      ? await prisma.purchase.findMany({
          where: { supplierId: { in: supplierIds }, isDeleted: false },
          select: { id: true, supplierId: true, purchaseDate: true, createdAt: true, balanceAmount: true },
          orderBy: [{ purchaseDate: "asc" }, { createdAt: "asc" }],
        })
      : [];

    const runningMap = new Map<string, { previousBalance: number; runningBalance: number }>();
    const openingBySupplier = new Map<string, number>();

    for (const p of purchases) {
      if (!openingBySupplier.has(p.supplierId)) {
        openingBySupplier.set(p.supplierId, round2(p.supplier.openingBalance));
      }
    }

    const purchasesBySupplier = new Map<string, typeof allSupplierPurchases>();
    for (const row of allSupplierPurchases) {
      const arr = purchasesBySupplier.get(row.supplierId) || [];
      arr.push(row);
      purchasesBySupplier.set(row.supplierId, arr);
    }

    for (const [sId, rows] of purchasesBySupplier.entries()) {
      rows.sort((a, b) => {
        const dt = new Date(a.purchaseDate).getTime() - new Date(b.purchaseDate).getTime();
        if (dt !== 0) return dt;
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      });
      let acc = openingBySupplier.get(sId) ?? 0;
      for (const r of rows) {
        const prev = round2(acc);
        const run = round2(prev + toNum(r.balanceAmount));
        runningMap.set(r.id, { previousBalance: prev, runningBalance: run });
        acc = run;
      }
    }

    const enrichedPurchases = purchases.map((p) => {
      const bal = runningMap.get(p.id) ?? { previousBalance: 0, runningBalance: round2(p.balanceAmount) };
      const methodBreakdown = sumByPaymentMethod(p.payments);
      const uniqueMethods = Array.from(new Set(p.payments.map((pay) => pay.paymentMethod)));
      const primaryMethod =
        uniqueMethods.length === 0 ? null : uniqueMethods.length === 1 ? uniqueMethods[0] : "MIXED";
      return {
        ...p,
        previousBalance: bal.previousBalance,
        runningBalance: bal.runningBalance,
        primaryPaymentMethod: primaryMethod,
        methodBreakdown,
      };
    });

    return NextResponse.json({
      purchases: enrichedPurchases,
      summaries: {
        daily: { amount: round2(dayAgg._sum.totalAmount), kg: round3(dayAgg._sum.totalQuantityKg) },
        weekly: {
          amount: round2(weekAgg._sum.totalAmount),
          kg: round3(weekAgg._sum.totalQuantityKg),
          pending: round2(weekAgg._sum.balanceAmount),
        },
        monthly: { amount: round2(monthAgg._sum.totalAmount), kg: round3(monthAgg._sum.totalQuantityKg) },
        yearly: { amount: round2(yearAgg._sum.totalAmount), kg: round3(yearAgg._sum.totalQuantityKg) },
        weeklyMethodBreakdown: sumByPaymentMethod(weekPayments),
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
