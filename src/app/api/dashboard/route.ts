import { NextResponse } from "next/server";
import { startOfDay, endOfDay, startOfMonth, endOfMonth } from "date-fns";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import {
  calculateProfitAndLoss,
  getRemainingStockSummary,
  getSystemSettings,
} from "@/lib/accounting";
import { apiError } from "@/lib/api-helper";
import { round2, round3, toNum } from "@/lib/utils";

export async function GET() {
  try {
    await requireAuth();
    const now = new Date();
    const todayStart = startOfDay(now);
    const todayEnd = endOfDay(now);
    const monthStart = startOfMonth(now);
    const monthEnd = endOfMonth(now);

    const [
      todayPnl,
      monthPnl,
      stock,
      settings,
      allOutletBalances,
      allSupplierBalances,
      recentPurchases,
      recentSales,
      recentExpenses,
      topOutletsRaw,
    ] = await Promise.all([
      calculateProfitAndLoss(todayStart, todayEnd),
      calculateProfitAndLoss(monthStart, monthEnd),
      getRemainingStockSummary(),
      getSystemSettings(),
      prisma.sale.aggregate({
        where: { isDeleted: false },
        _sum: { balanceAmount: true },
      }),
      prisma.purchase.aggregate({
        where: { isDeleted: false },
        _sum: { balanceAmount: true },
      }),
      prisma.purchase.findMany({
        where: { isDeleted: false },
        include: { supplier: { select: { name: true } } },
        orderBy: [{ purchaseDate: "desc" }, { createdAt: "desc" }],
        take: 5,
      }),
      prisma.sale.findMany({
        where: { isDeleted: false },
        include: { outlet: { select: { name: true } } },
        orderBy: [{ saleDate: "desc" }, { createdAt: "desc" }],
        take: 5,
      }),
      prisma.expense.findMany({
        where: { isDeleted: false },
        include: { category: { select: { name: true, group: true } } },
        orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
        take: 5,
      }),
      prisma.sale.groupBy({
        by: ["outletId"],
        where: { isDeleted: false, saleDate: { gte: monthStart, lte: monthEnd } },
        _sum: { finalAmount: true, totalQuantityKg: true, grossProfit: true },
        orderBy: { _sum: { finalAmount: "desc" } },
        take: 5,
      }),
    ]);

    // Include opening balances if any
    const [outletOpening, supplierOpening, outletNames] = await Promise.all([
      prisma.outlet.aggregate({ where: { isActive: true }, _sum: { openingBalance: true } }),
      prisma.supplier.aggregate({ where: { isActive: true }, _sum: { openingBalance: true } }),
      prisma.outlet.findMany({
        where: { id: { in: topOutletsRaw.map((t) => t.outletId) } },
        select: { id: true, name: true, type: true },
      }),
    ]);

    const nameMap = new Map(outletNames.map((o) => [o.id, o]));
    const topOutlets = topOutletsRaw.map((t) => ({
      outletId: t.outletId,
      name: nameMap.get(t.outletId)?.name ?? "Outlet",
      type: nameMap.get(t.outletId)?.type ?? "OUTLET",
      revenue: round2(t._sum.finalAmount),
      kg: round3(t._sum.totalQuantityKg),
      grossProfit: round2(t._sum.grossProfit),
    }));

    const outstandingCustomerPayments = round2(
      toNum(allOutletBalances._sum.balanceAmount) + toNum(outletOpening._sum.openingBalance)
    );
    const outstandingSupplierPayments = round2(
      toNum(allSupplierBalances._sum.balanceAmount) + toNum(supplierOpening._sum.openingBalance)
    );

    return NextResponse.json({
      today: todayPnl,
      month: monthPnl,
      stock,
      settings,
      outstandingCustomerPayments,
      outstandingSupplierPayments,
      recentPurchases,
      recentSales,
      recentExpenses,
      topOutlets,
    });
  } catch (err) {
    return apiError(err);
  }
}
