import { NextResponse } from "next/server";
import {
  startOfDay,
  endOfDay,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
} from "date-fns";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import {
  calculateProfitAndLoss,
  getCashGpayTally,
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
    const weekStart = startOfWeek(now, { weekStartsOn: 1 });
    const weekEnd = endOfWeek(now, { weekStartsOn: 1 });
    const monthStart = startOfMonth(now);
    const monthEnd = endOfMonth(now);

    const [
      todayPnl,
      weekPnl,
      monthPnl,
      stock,
      settings,
      allOutletBalances,
      allSupplierBalances,
      recentPurchases,
      recentSales,
      recentExpenses,
      recentPayments,
      topOutletsRaw,
      todayTally,
      weekTally,
      allTimeTally,
      weekPurchasesAgg,
      weekSalesAgg,
    ] = await Promise.all([
      calculateProfitAndLoss(todayStart, todayEnd),
      calculateProfitAndLoss(weekStart, weekEnd),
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
      prisma.payment.findMany({
        where: { isDeleted: false },
        include: {
          outlet: { select: { name: true } },
          supplier: { select: { name: true } },
        },
        orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
        take: 6,
      }),
      prisma.sale.groupBy({
        by: ["outletId"],
        where: { isDeleted: false, saleDate: { gte: monthStart, lte: monthEnd } },
        _sum: { finalAmount: true, totalQuantityKg: true, grossProfit: true },
        orderBy: { _sum: { finalAmount: "desc" } },
        take: 5,
      }),
      getCashGpayTally({ start: todayStart, end: todayEnd }),
      getCashGpayTally({ start: weekStart, end: weekEnd }),
      getCashGpayTally(),
      prisma.purchase.aggregate({
        where: { isDeleted: false, purchaseDate: { gte: weekStart, lte: weekEnd } },
        _sum: { totalAmount: true, amountPaid: true, balanceAmount: true, totalQuantityKg: true },
      }),
      prisma.sale.aggregate({
        where: { isDeleted: false, saleDate: { gte: weekStart, lte: weekEnd } },
        _sum: { finalAmount: true, amountReceived: true, balanceAmount: true, totalQuantityKg: true },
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

    const netAvailableAfterPayables = round2(
      allTimeTally.net.total - outstandingSupplierPayments
    );

    return NextResponse.json({
      today: todayPnl,
      week: weekPnl,
      month: monthPnl,
      stock,
      settings,
      tally: {
        today: todayTally,
        week: weekTally,
        allTime: allTimeTally,
      },
      weekSettlement: {
        start: weekStart.toISOString(),
        end: weekEnd.toISOString(),
        purchases: {
          totalAmount: round2(weekPurchasesAgg._sum.totalAmount),
          amountPaid: round2(weekPurchasesAgg._sum.amountPaid),
          pendingBalance: round2(weekPurchasesAgg._sum.balanceAmount),
          totalKg: round3(weekPurchasesAgg._sum.totalQuantityKg),
        },
        sales: {
          totalAmount: round2(weekSalesAgg._sum.finalAmount),
          amountReceived: round2(weekSalesAgg._sum.amountReceived),
          pendingBalance: round2(weekSalesAgg._sum.balanceAmount),
          totalKg: round3(weekSalesAgg._sum.totalQuantityKg),
        },
        netAvailableAfterPayables,
      },
      outstandingCustomerPayments,
      outstandingSupplierPayments,
      recentPurchases,
      recentSales,
      recentExpenses,
      recentPayments,
      topOutlets,
    });
  } catch (err) {
    return apiError(err);
  }
}
