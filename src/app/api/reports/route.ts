import { NextRequest, NextResponse } from "next/server";
import {
  startOfDay,
  endOfDay,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  startOfYear,
  endOfYear,
  eachDayOfInterval,
  format,
} from "date-fns";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { calculateProfitAndLoss, getRemainingStockSummary } from "@/lib/accounting";
import { apiError } from "@/lib/api-helper";
import { round2, round3, toNum } from "@/lib/utils";

export async function GET(req: NextRequest) {
  try {
    await requireAuth();
    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type") || "daily-pnl";
    const startParam = searchParams.get("start");
    const endParam = searchParams.get("end");
    const q = searchParams.get("q")?.trim().toLowerCase() || "";
    const categoryId = searchParams.get("categoryId");
    const outletId = searchParams.get("outletId");
    const supplierId = searchParams.get("supplierId");
    const sortDir = searchParams.get("sortDir") === "asc" ? "asc" : "desc";

    const now = new Date();
    let defaultStart = startOfDay(now);
    let defaultEnd = endOfDay(now);
    if (type === "weekly-pnl") {
      defaultStart = startOfWeek(now, { weekStartsOn: 1 });
      defaultEnd = endOfWeek(now, { weekStartsOn: 1 });
    } else if (type === "monthly-pnl" || type === "purchase" || type === "sales" || type === "expense" || type === "transport-expense" || type === "supplier-wise" || type === "outlet-wise" || type === "stock-wastage") {
      defaultStart = startOfMonth(now);
      defaultEnd = endOfMonth(now);
    } else if (type === "yearly-pnl") {
      defaultStart = startOfYear(now);
      defaultEnd = endOfYear(now);
    }

    const start = startParam ? startOfDay(new Date(startParam)) : defaultStart;
    const end = endParam ? endOfDay(new Date(endParam)) : defaultEnd;

    if (
      type === "daily-pnl" ||
      type === "weekly-pnl" ||
      type === "monthly-pnl" ||
      type === "yearly-pnl"
    ) {
      const pnl = await calculateProfitAndLoss(start, end, outletId && outletId !== "ALL" ? outletId : null);
      const days = eachDayOfInterval({ start, end });
      const rows =
        days.length <= 45
          ? await Promise.all(
              days.map(async (d) => {
                const dayPnl = await calculateProfitAndLoss(
                  startOfDay(d),
                  endOfDay(d),
                  outletId && outletId !== "ALL" ? outletId : null
                );
                return {
                  date: format(d, "yyyy-MM-dd"),
                  label: format(d, "dd MMM yyyy"),
                  purchaseCost: dayPnl.purchaseCost,
                  salesRevenue: dayPnl.salesRevenue,
                  salesKg: dayPnl.salesKg,
                  cogs: dayPnl.cogs,
                  grossProfit: dayPnl.grossProfit,
                  transportExpenses: dayPnl.transportExpenses,
                  operatingExpenses: dayPnl.operatingExpenses,
                  netProfit: dayPnl.netProfit,
                };
              })
            )
          : [];
      return NextResponse.json({
        type,
        start: start.toISOString(),
        end: end.toISOString(),
        pnl,
        rows: sortDir === "asc" ? rows : [...rows].reverse(),
      });
    }

    if (type === "purchase") {
      const purchases = await prisma.purchase.findMany({
        where: {
          isDeleted: false,
          purchaseDate: { gte: start, lte: end },
          ...(supplierId && supplierId !== "ALL" ? { supplierId } : {}),
          ...(q
            ? {
                OR: [
                  { invoiceNo: { contains: q, mode: "insensitive" } },
                  { supplier: { name: { contains: q, mode: "insensitive" } } },
                ],
              }
            : {}),
        },
        include: { supplier: { select: { name: true } } },
        orderBy: { purchaseDate: sortDir },
      });
      return NextResponse.json({ type, start, end, rows: purchases });
    }

    if (type === "sales") {
      const sales = await prisma.sale.findMany({
        where: {
          isDeleted: false,
          saleDate: { gte: start, lte: end },
          ...(outletId && outletId !== "ALL" ? { outletId } : {}),
          ...(q
            ? {
                OR: [
                  { invoiceNo: { contains: q, mode: "insensitive" } },
                  { outlet: { name: { contains: q, mode: "insensitive" } } },
                ],
              }
            : {}),
        },
        include: { outlet: { select: { name: true, type: true } } },
        orderBy: { saleDate: sortDir },
      });
      return NextResponse.json({ type, start, end, rows: sales });
    }

    if (type === "expense" || type === "transport-expense") {
      const expenses = await prisma.expense.findMany({
        where: {
          isDeleted: false,
          expenseDate: { gte: start, lte: end },
          ...(type === "transport-expense" ? { category: { group: "TRANSPORT" } } : {}),
          ...(categoryId && categoryId !== "ALL" ? { categoryId } : {}),
          ...(outletId && outletId !== "ALL" ? { outletId } : {}),
          ...(q
            ? {
                OR: [
                  { description: { contains: q, mode: "insensitive" } },
                  { category: { name: { contains: q, mode: "insensitive" } } },
                ],
              }
            : {}),
        },
        include: {
          category: { select: { name: true, group: true } },
          vehicle: { select: { registrationNo: true, name: true } },
          outlet: { select: { name: true } },
        },
        orderBy: { expenseDate: sortDir },
      });
      return NextResponse.json({ type, start, end, rows: expenses });
    }

    if (type === "supplier-wise") {
      const suppliers = await prisma.supplier.findMany({
        where: {
          isActive: true,
          ...(supplierId && supplierId !== "ALL" ? { id: supplierId } : {}),
        },
        include: {
          purchases: {
            where: { isDeleted: false, purchaseDate: { gte: start, lte: end } },
          },
        },
      });
      const rows = suppliers
        .map((s) => {
          const totalKg = round3(s.purchases.reduce((a, p) => a + toNum(p.totalQuantityKg), 0));
          const totalAmount = round2(s.purchases.reduce((a, p) => a + toNum(p.totalAmount), 0));
          const amountPaid = round2(s.purchases.reduce((a, p) => a + toNum(p.amountPaid), 0));
          const balance = round2(s.purchases.reduce((a, p) => a + toNum(p.balanceAmount), 0));
          return {
            id: s.id,
            name: s.name,
            phone: s.phone,
            count: s.purchases.length,
            totalKg,
            avgRate: totalKg > 0 ? round2(totalAmount / totalKg) : 0,
            totalAmount,
            amountPaid,
            balance,
          };
        })
        .filter((r) => !q || r.name.toLowerCase().includes(q))
        .sort((a, b) =>
          sortDir === "asc" ? a.totalAmount - b.totalAmount : b.totalAmount - a.totalAmount
        );
      return NextResponse.json({ type, start, end, rows });
    }

    if (type === "outlet-wise") {
      const outlets = await prisma.outlet.findMany({
        where: {
          isActive: true,
          ...(outletId && outletId !== "ALL" ? { id: outletId } : {}),
        },
        include: {
          sales: {
            where: { isDeleted: false, saleDate: { gte: start, lte: end } },
          },
          expenses: {
            where: { isDeleted: false, expenseDate: { gte: start, lte: end } },
          },
        },
      });
      const rows = outlets
        .map((o) => {
          const totalKg = round3(o.sales.reduce((a, s) => a + toNum(s.totalQuantityKg), 0));
          const totalSales = round2(o.sales.reduce((a, s) => a + toNum(s.finalAmount), 0));
          const amountReceived = round2(
            o.sales.reduce((a, s) => a + toNum(s.amountReceived), 0)
          );
          const balance = round2(o.sales.reduce((a, s) => a + toNum(s.balanceAmount), 0));
          const cogs = round2(o.sales.reduce((a, s) => a + toNum(s.cogsAmount), 0));
          const directExp = round2(o.expenses.reduce((a, e) => a + toNum(e.amount), 0));
          const profitContribution = round2(totalSales - cogs - directExp);
          return {
            id: o.id,
            name: o.name,
            outletType: o.type,
            count: o.sales.length,
            totalKg,
            avgRate: totalKg > 0 ? round2(totalSales / totalKg) : 0,
            totalSales,
            amountReceived,
            balance,
            cogs,
            directExp,
            profitContribution,
          };
        })
        .filter((r) => !q || r.name.toLowerCase().includes(q))
        .sort((a, b) =>
          sortDir === "asc" ? a.totalSales - b.totalSales : b.totalSales - a.totalSales
        );
      return NextResponse.json({ type, start, end, rows });
    }

    if (type === "outstanding") {
      const [outlets, suppliers] = await Promise.all([
        prisma.outlet.findMany({
          where: { isActive: true },
          include: {
            sales: { where: { isDeleted: false, balanceAmount: { gt: 0 } } },
          },
        }),
        prisma.supplier.findMany({
          where: { isActive: true },
          include: {
            purchases: { where: { isDeleted: false, balanceAmount: { gt: 0 } } },
          },
        }),
      ]);
      const receivables = outlets
        .map((o) => ({
          id: o.id,
          partyType: "CUSTOMER / OUTLET",
          name: o.name,
          phone: o.phone,
          invoiceCount: o.sales.length,
          amount: round2(
            toNum(o.openingBalance) +
              o.sales.reduce((a, s) => a + toNum(s.balanceAmount), 0)
          ),
        }))
        .filter((r) => r.amount > 0 && (!q || r.name.toLowerCase().includes(q)));

      const payables = suppliers
        .map((s) => ({
          id: s.id,
          partyType: "SUPPLIER",
          name: s.name,
          phone: s.phone,
          invoiceCount: s.purchases.length,
          amount: round2(
            toNum(s.openingBalance) +
              s.purchases.reduce((a, p) => a + toNum(p.balanceAmount), 0)
          ),
        }))
        .filter((r) => r.amount > 0 && (!q || r.name.toLowerCase().includes(q)));

      return NextResponse.json({
        type,
        start,
        end,
        rows: [...receivables, ...payables].sort((a, b) =>
          sortDir === "asc" ? a.amount - b.amount : b.amount - a.amount
        ),
      });
    }

    // stock-wastage
    const [stock, wastage, adjustments] = await Promise.all([
      getRemainingStockSummary(),
      prisma.wastageRecord.findMany({
        where: { wastageDate: { gte: start, lte: end } },
        orderBy: { wastageDate: sortDir },
      }),
      prisma.stockAdjustment.findMany({
        where: { adjustmentDate: { gte: start, lte: end } },
        orderBy: { adjustmentDate: sortDir },
      }),
    ]);

    return NextResponse.json({
      type,
      start,
      end,
      stock,
      wastage,
      adjustments,
    });
  } catch (err) {
    return apiError(err);
  }
}
