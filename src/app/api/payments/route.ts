import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { startOfDay, endOfDay, startOfWeek, endOfWeek } from "date-fns";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { getCashGpayTally, recordPaymentTx } from "@/lib/accounting";
import { apiError } from "@/lib/api-helper";
import { round2, toNum } from "@/lib/utils";

const paymentSchema = z.object({
  paymentDate: z.string().min(1),
  direction: z.enum(["RECEIPT_FROM_OUTLET", "PAYMENT_TO_SUPPLIER"]),
  amount: z.coerce.number().positive("Amount must be greater than 0"),
  paymentMethod: z.enum(["CASH", "UPI", "BANK"]).default("CASH"),
  outletId: z.string().optional().nullable(),
  supplierId: z.string().optional().nullable(),
  saleId: z.string().optional().nullable(),
  purchaseId: z.string().optional().nullable(),
  referenceNo: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  clientTxId: z.string().optional().nullable(),
});

export async function GET(req: NextRequest) {
  try {
    await requireAuth();
    const { searchParams } = new URL(req.url);
    const direction = searchParams.get("direction");
    const method = searchParams.get("method");

    const where: Record<string, unknown> = { isDeleted: false };
    if (direction && direction !== "ALL") where.direction = direction;
    if (method && method !== "ALL") where.paymentMethod = method;

    const now = new Date();

    const [
      payments,
      outletsWithDue,
      suppliersWithDue,
      todayTally,
      weekTally,
      allTimeTally,
      weekPurchasesAgg,
      weekSalesAgg,
    ] = await Promise.all([
      prisma.payment.findMany({
        where,
        include: {
          outlet: { select: { id: true, name: true } },
          supplier: { select: { id: true, name: true } },
          sale: { select: { id: true, invoiceNo: true } },
          purchase: { select: { id: true, invoiceNo: true } },
          createdBy: { select: { name: true } },
        },
        orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
        take: 250,
      }),
      prisma.outlet.findMany({
        where: { isActive: true },
        include: {
          sales: {
            where: { isDeleted: false, balanceAmount: { gt: 0 } },
            select: { id: true, invoiceNo: true, saleDate: true, balanceAmount: true },
          },
        },
      }),
      prisma.supplier.findMany({
        where: { isActive: true },
        include: {
          purchases: {
            where: { isDeleted: false, balanceAmount: { gt: 0 } },
            select: { id: true, invoiceNo: true, purchaseDate: true, balanceAmount: true },
          },
        },
      }),
      getCashGpayTally({ start: startOfDay(now), end: endOfDay(now) }),
      getCashGpayTally({
        start: startOfWeek(now, { weekStartsOn: 1 }),
        end: endOfWeek(now, { weekStartsOn: 1 }),
      }),
      getCashGpayTally(),
      prisma.purchase.aggregate({
        where: {
          isDeleted: false,
          purchaseDate: {
            gte: startOfWeek(now, { weekStartsOn: 1 }),
            lte: endOfWeek(now, { weekStartsOn: 1 }),
          },
        },
        _sum: { totalAmount: true, amountPaid: true, balanceAmount: true },
      }),
      prisma.sale.aggregate({
        where: {
          isDeleted: false,
          saleDate: {
            gte: startOfWeek(now, { weekStartsOn: 1 }),
            lte: endOfWeek(now, { weekStartsOn: 1 }),
          },
        },
        _sum: { finalAmount: true, amountReceived: true, balanceAmount: true },
      }),
    ]);

    const pendingOutlets = outletsWithDue
      .map((o) => {
        const openingBalance = round2(o.openingBalance);
        const invoiceBalance = round2(
          o.sales.reduce((acc, s) => acc + toNum(s.balanceAmount), 0)
        );
        return {
          id: o.id,
          name: o.name,
          phone: o.phone,
          openingBalance,
          invoiceBalance,
          outstanding: round2(openingBalance + invoiceBalance),
          openInvoices: o.sales,
        };
      })
      .filter((o) => o.outstanding > 0)
      .sort((a, b) => b.outstanding - a.outstanding);

    const pendingSuppliers = suppliersWithDue
      .map((s) => {
        const openingBalance = round2(s.openingBalance);
        const invoiceBalance = round2(
          s.purchases.reduce((acc, p) => acc + toNum(p.balanceAmount), 0)
        );
        return {
          id: s.id,
          name: s.name,
          phone: s.phone,
          openingBalance,
          invoiceBalance,
          outstanding: round2(openingBalance + invoiceBalance),
          openInvoices: s.purchases,
        };
      })
      .filter((s) => s.outstanding > 0)
      .sort((a, b) => b.outstanding - a.outstanding);

    return NextResponse.json({
      payments,
      pendingOutlets,
      pendingSuppliers,
      tally: {
        today: todayTally,
        week: weekTally,
        allTime: allTimeTally,
      },
      weekSummary: {
        purchasesTotal: round2(weekPurchasesAgg._sum.totalAmount),
        purchasesPaid: round2(weekPurchasesAgg._sum.amountPaid),
        purchasesPending: round2(weekPurchasesAgg._sum.balanceAmount),
        salesTotal: round2(weekSalesAgg._sum.finalAmount),
        salesReceived: round2(weekSalesAgg._sum.amountReceived),
        salesPending: round2(weekSalesAgg._sum.balanceAmount),
      },
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = paymentSchema.parse(await req.json());
    const payment = await recordPaymentTx(
      {
        ...body,
        paymentDate: new Date(body.paymentDate),
      },
      user.userId
    );
    return NextResponse.json({ payment }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}
