import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { apiError } from "@/lib/api-helper";
import { round2, round3, sumByPaymentMethod, toNum, getDateRangeForPreset, DatePreset } from "@/lib/utils";

const updateOutletSchema = z.object({
  name: z.string().trim().min(1).optional(),
  type: z.enum(["OUTLET", "CUSTOMER", "WHOLESALE"]).optional(),
  contactPerson: z.string().trim().optional().nullable(),
  phone: z.string().trim().optional().nullable(),
  address: z.string().trim().optional().nullable(),
  openingBalance: z.coerce.number().min(0).optional(),
  defaultRatePerKg: z.coerce.number().min(0).optional().nullable(),
  creditLimit: z.coerce.number().min(0).optional().nullable(),
  notes: z.string().trim().optional().nullable(),
  isActive: z.boolean().optional(),
});

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireAuth();
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const preset = (searchParams.get("preset") as DatePreset) || "month";
    const startParam = searchParams.get("start");
    const endParam = searchParams.get("end");

    const outlet = await prisma.outlet.findUnique({ where: { id } });
    if (!outlet) {
      return NextResponse.json({ error: "Outlet not found." }, { status: 404 });
    }

    const { start, end } = getDateRangeForPreset(preset, startParam, endParam);

    const [sales, expenses, payments, allTimeSales] = await Promise.all([
      prisma.sale.findMany({
        where: {
          outletId: id,
          isDeleted: false,
          saleDate: { gte: start, lte: end },
        },
        orderBy: { saleDate: "desc" },
      }),
      prisma.expense.findMany({
        where: {
          outletId: id,
          isDeleted: false,
          expenseDate: { gte: start, lte: end },
        },
        include: { category: true, vehicle: true },
        orderBy: { expenseDate: "desc" },
      }),
      prisma.payment.findMany({
        where: {
          outletId: id,
          isDeleted: false,
          paymentDate: { gte: start, lte: end },
        },
        orderBy: { paymentDate: "desc" },
      }),
      prisma.sale.aggregate({
        where: { outletId: id, isDeleted: false },
        _sum: { balanceAmount: true },
      }),
    ]);

    const totalKg = round3(sales.reduce((s, row) => s + toNum(row.totalQuantityKg), 0));
    const totalSalesAmount = round2(sales.reduce((s, row) => s + toNum(row.finalAmount), 0));
    const totalPaymentsReceived = round2(
      sales.reduce((s, row) => s + toNum(row.amountReceived), 0)
    );
    const periodOutstanding = round2(
      sales.reduce((s, row) => s + toNum(row.balanceAmount), 0)
    );
    const totalCogs = round2(sales.reduce((s, row) => s + toNum(row.cogsAmount), 0));
    const grossProfit = round2(totalSalesAmount - totalCogs);
    const outletExpenses = round2(expenses.reduce((s, row) => s + toNum(row.amount), 0));
    const profitContribution = round2(grossProfit - outletExpenses);
    const averageSellingRate = totalKg > 0 ? round2(totalSalesAmount / totalKg) : 0;
    const openingBalance = round2(outlet.openingBalance);
    const totalOutstandingAllTime = round2(
      openingBalance + toNum(allTimeSales._sum.balanceAmount)
    );
    const paymentMethodBreakdown = sumByPaymentMethod(payments);

    return NextResponse.json({
      outlet,
      period: { start: start.toISOString(), end: end.toISOString(), preset },
      summary: {
        openingBalance,
        totalKg,
        totalSalesAmount,
        totalPaymentsReceived,
        paymentMethodBreakdown,
        periodOutstanding,
        totalOutstandingAllTime,
        averageSellingRate,
        totalCogs,
        grossProfit,
        outletExpenses,
        profitContribution,
      },
      sales,
      expenses,
      payments,
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await params;
    const body = updateOutletSchema.parse(await req.json());
    const before = await prisma.outlet.findUnique({ where: { id } });
    if (!before) {
      return NextResponse.json({ error: "Outlet not found." }, { status: 404 });
    }

    const outlet = await prisma.outlet.update({
      where: { id },
      data: body,
    });

    await writeAuditLog(prisma, {
      userId: user.userId,
      action: "UPDATE",
      entityType: "OUTLET",
      entityId: id,
      summary: `Updated outlet ${outlet.name}`,
      beforeData: before,
      afterData: outlet,
    });

    return NextResponse.json({ outlet });
  } catch (err) {
    return apiError(err);
  }
}
