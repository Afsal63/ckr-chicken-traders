import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfYear, endOfYear } from "date-fns";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { createSaleTx } from "@/lib/accounting";
import { apiError } from "@/lib/api-helper";
import { round2, round3, sumByPaymentMethod, toNum } from "@/lib/utils";

const createSaleSchema = z.object({
  saleDate: z.string().min(1),
  outletId: z.string().min(1, "Customer / Outlet is required"),
  totalQuantityKg: z.coerce.number().positive("Quantity must be greater than 0"),
  ratePerKg: z.coerce.number().positive("Selling rate per KG must be greater than 0"),
  discountAmount: z.coerce.number().min(0).default(0),
  amountReceived: z.coerce.number().min(0).default(0),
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
    const outletId = searchParams.get("outletId");
    const status = searchParams.get("status");
    const q = searchParams.get("q")?.trim();

    const now = new Date();
    const where: Record<string, unknown> = { isDeleted: false };
    if (start || end) {
      where.saleDate = {
        ...(start ? { gte: startOfDay(new Date(start)) } : {}),
        ...(end ? { lte: endOfDay(new Date(end)) } : {}),
      };
    }
    if (outletId && outletId !== "ALL") where.outletId = outletId;
    if (status && status !== "ALL") where.paymentStatus = status;
    if (q) {
      where.OR = [
        { invoiceNo: { contains: q, mode: "insensitive" } },
        { notes: { contains: q, mode: "insensitive" } },
        { outlet: { name: { contains: q, mode: "insensitive" } } },
      ];
    }

    const [sales, dayAgg, weekAgg, monthAgg, yearAgg, weekReceipts] = await Promise.all([
      prisma.sale.findMany({
        where,
        include: {
          outlet: { select: { id: true, name: true, type: true, phone: true, openingBalance: true } },
          items: true,
          payments: {
            where: { isDeleted: false },
            select: { id: true, paymentNo: true, amount: true, paymentMethod: true, paymentDate: true },
            orderBy: { createdAt: "desc" },
          },
          createdBy: { select: { name: true } },
        },
        orderBy: [{ saleDate: "desc" }, { createdAt: "desc" }],
        take: 250,
      }),
      prisma.sale.aggregate({
        where: { isDeleted: false, saleDate: { gte: startOfDay(now), lte: endOfDay(now) } },
        _sum: { finalAmount: true, totalQuantityKg: true },
      }),
      prisma.sale.aggregate({
        where: {
          isDeleted: false,
          saleDate: { gte: startOfWeek(now, { weekStartsOn: 1 }), lte: endOfWeek(now, { weekStartsOn: 1 }) },
        },
        _sum: { finalAmount: true, totalQuantityKg: true },
      }),
      prisma.sale.aggregate({
        where: { isDeleted: false, saleDate: { gte: startOfMonth(now), lte: endOfMonth(now) } },
        _sum: { finalAmount: true, totalQuantityKg: true },
      }),
      prisma.sale.aggregate({
        where: { isDeleted: false, saleDate: { gte: startOfYear(now), lte: endOfYear(now) } },
        _sum: { finalAmount: true, totalQuantityKg: true },
      }),
      prisma.payment.findMany({
        where: {
          isDeleted: false,
          direction: "RECEIPT_FROM_OUTLET",
          paymentDate: { gte: startOfWeek(now, { weekStartsOn: 1 }), lte: endOfWeek(now, { weekStartsOn: 1 }) },
        },
        select: { amount: true, paymentMethod: true },
      }),
    ]);

    // Compute per-sale Old / Previous Balance & Running Balance per outlet
    const outletIds = Array.from(new Set(sales.map((s) => s.outletId)));
    const allOutletSales = outletIds.length
      ? await prisma.sale.findMany({
          where: { outletId: { in: outletIds }, isDeleted: false },
          select: { id: true, outletId: true, saleDate: true, createdAt: true, balanceAmount: true },
          orderBy: [{ saleDate: "asc" }, { createdAt: "asc" }],
        })
      : [];

    const runningMap = new Map<string, { previousBalance: number; runningBalance: number }>();
    const currentDueByOutlet = new Map<string, number>();

    for (const s of sales) {
      if (!currentDueByOutlet.has(s.outletId)) {
        currentDueByOutlet.set(s.outletId, round2(s.outlet.openingBalance));
      }
    }

    const salesByOutlet = new Map<string, typeof allOutletSales>();
    for (const row of allOutletSales) {
      const arr = salesByOutlet.get(row.outletId) || [];
      arr.push(row);
      salesByOutlet.set(row.outletId, arr);
    }

    for (const [oId, rows] of salesByOutlet.entries()) {
      rows.sort((a, b) => {
        const dt = new Date(a.saleDate).getTime() - new Date(b.saleDate).getTime();
        if (dt !== 0) return dt;
        return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      });
      let acc = currentDueByOutlet.get(oId) ?? 0;
      for (const r of rows) {
        const prev = round2(acc);
        const run = round2(prev + toNum(r.balanceAmount));
        runningMap.set(r.id, { previousBalance: prev, runningBalance: run });
        acc = run;
      }
    }

    const enrichedSales = sales.map((s) => {
      const bal = runningMap.get(s.id) ?? { previousBalance: 0, runningBalance: round2(s.balanceAmount) };
      const methodBreakdown = sumByPaymentMethod(s.payments);
      const uniqueMethods = Array.from(new Set(s.payments.map((p) => p.paymentMethod)));
      const primaryMethod =
        uniqueMethods.length === 0 ? null : uniqueMethods.length === 1 ? uniqueMethods[0] : "MIXED";
      return {
        ...s,
        previousBalance: bal.previousBalance,
        runningBalance: bal.runningBalance,
        primaryPaymentMethod: primaryMethod,
        methodBreakdown,
      };
    });

    return NextResponse.json({
      sales: enrichedSales,
      summaries: {
        daily: { amount: round2(dayAgg._sum.finalAmount), kg: round3(dayAgg._sum.totalQuantityKg) },
        weekly: { amount: round2(weekAgg._sum.finalAmount), kg: round3(weekAgg._sum.totalQuantityKg) },
        monthly: { amount: round2(monthAgg._sum.finalAmount), kg: round3(monthAgg._sum.totalQuantityKg) },
        yearly: { amount: round2(yearAgg._sum.finalAmount), kg: round3(yearAgg._sum.totalQuantityKg) },
        weeklyMethodBreakdown: sumByPaymentMethod(weekReceipts),
      },
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = createSaleSchema.parse(await req.json());
    const sale = await createSaleTx(
      {
        ...body,
        saleDate: new Date(body.saleDate),
      },
      user.userId
    );
    return NextResponse.json({ sale }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}
