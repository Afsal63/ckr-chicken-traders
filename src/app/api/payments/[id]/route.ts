import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { getSystemSettings } from "@/lib/accounting";
import { apiError } from "@/lib/api-helper";
import { round2, toNum } from "@/lib/utils";

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireAuth();
    const { id } = await params;

    const [payment, business] = await Promise.all([
      prisma.payment.findUnique({
        where: { id },
        include: {
          outlet: true,
          supplier: true,
          sale: {
            select: {
              id: true,
              invoiceNo: true,
              saleDate: true,
              totalQuantityKg: true,
              ratePerKg: true,
              finalAmount: true,
              amountReceived: true,
              balanceAmount: true,
            },
          },
          purchase: {
            select: {
              id: true,
              invoiceNo: true,
              purchaseDate: true,
              totalQuantityKg: true,
              ratePerKg: true,
              totalAmount: true,
              amountPaid: true,
              balanceAmount: true,
            },
          },
          createdBy: { select: { name: true } },
        },
      }),
      getSystemSettings(),
    ]);

    if (!payment || payment.isDeleted) {
      return NextResponse.json({ error: "Payment receipt not found." }, { status: 404 });
    }

    const amount = round2(payment.amount);
    const payTime = new Date(payment.createdAt).getTime();
    const payDate = new Date(payment.paymentDate).getTime();

    let openingBalance = 0;
    let currentBalance = 0;
    let previousBalance = 0;
    let balanceAfter = 0;

    const isLater = (d: Date | string, c: Date | string) => {
      const dt = new Date(d).getTime();
      if (dt > payDate) return true;
      if (dt === payDate && new Date(c).getTime() > payTime) return true;
      return false;
    };

    if (payment.direction === "PAYMENT_TO_SUPPLIER" && payment.supplierId && payment.supplier) {
      openingBalance = round2(payment.supplier.openingBalance);
      const [allPurchases, allPayments] = await Promise.all([
        prisma.purchase.findMany({
          where: { supplierId: payment.supplierId, isDeleted: false },
          select: { purchaseDate: true, createdAt: true, totalAmount: true, balanceAmount: true },
        }),
        prisma.payment.findMany({
          where: {
            supplierId: payment.supplierId,
            direction: "PAYMENT_TO_SUPPLIER",
            isDeleted: false,
          },
          select: { id: true, paymentDate: true, createdAt: true, amount: true },
        }),
      ]);

      currentBalance = round2(
        openingBalance + allPurchases.reduce((s, p) => s + toNum(p.balanceAmount), 0)
      );

      const laterBills = allPurchases
        .filter((p) => isLater(p.purchaseDate, p.createdAt))
        .reduce((s, p) => s + toNum(p.totalAmount), 0);
      const laterPayments = allPayments
        .filter((p) => p.id !== payment.id && isLater(p.paymentDate, p.createdAt))
        .reduce((s, p) => s + toNum(p.amount), 0);

      balanceAfter = round2(Math.max(0, currentBalance - laterBills + laterPayments));
      previousBalance = round2(balanceAfter + amount);
    } else if (payment.direction === "RECEIPT_FROM_OUTLET" && payment.outletId && payment.outlet) {
      openingBalance = round2(payment.outlet.openingBalance);
      const [allSales, allReceipts] = await Promise.all([
        prisma.sale.findMany({
          where: { outletId: payment.outletId, isDeleted: false },
          select: { saleDate: true, createdAt: true, finalAmount: true, balanceAmount: true },
        }),
        prisma.payment.findMany({
          where: {
            outletId: payment.outletId,
            direction: "RECEIPT_FROM_OUTLET",
            isDeleted: false,
          },
          select: { id: true, paymentDate: true, createdAt: true, amount: true },
        }),
      ]);

      currentBalance = round2(
        openingBalance + allSales.reduce((s, sl) => s + toNum(sl.balanceAmount), 0)
      );

      const laterBills = allSales
        .filter((sl) => isLater(sl.saleDate, sl.createdAt))
        .reduce((s, sl) => s + toNum(sl.finalAmount), 0);
      const laterReceipts = allReceipts
        .filter((r) => r.id !== payment.id && isLater(r.paymentDate, r.createdAt))
        .reduce((s, r) => s + toNum(r.amount), 0);

      balanceAfter = round2(Math.max(0, currentBalance - laterBills + laterReceipts));
      previousBalance = round2(balanceAfter + amount);
    } else {
      previousBalance = amount;
      balanceAfter = 0;
    }

    const party =
      payment.direction === "PAYMENT_TO_SUPPLIER"
        ? payment.supplier
          ? {
              type: "SUPPLIER" as const,
              id: payment.supplier.id,
              name: payment.supplier.name,
              phone: payment.supplier.phone,
              address: payment.supplier.address,
              gstNumber: payment.supplier.gstNumber,
            }
          : null
        : payment.outlet
        ? {
            type: "OUTLET" as const,
            id: payment.outlet.id,
            name: payment.outlet.name,
            phone: payment.outlet.phone,
            address: payment.outlet.address,
            gstNumber: null,
          }
        : null;

    return NextResponse.json({
      receipt: {
        id: payment.id,
        paymentNo: payment.paymentNo,
        paymentDate: payment.paymentDate,
        direction: payment.direction,
        amount,
        paymentMethod: payment.paymentMethod,
        referenceNo: payment.referenceNo,
        notes: payment.notes,
        createdByName: payment.createdBy?.name ?? "Staff",
        createdAt: payment.createdAt,
        party,
        linkedInvoice: payment.purchase
          ? {
              type: "PURCHASE" as const,
              invoiceNo: payment.purchase.invoiceNo,
              date: payment.purchase.purchaseDate,
              quantityKg: toNum(payment.purchase.totalQuantityKg),
              ratePerKg: toNum(payment.purchase.ratePerKg),
              totalAmount: toNum(payment.purchase.totalAmount),
              balanceAmount: toNum(payment.purchase.balanceAmount),
            }
          : payment.sale
          ? {
              type: "SALE" as const,
              invoiceNo: payment.sale.invoiceNo,
              date: payment.sale.saleDate,
              quantityKg: toNum(payment.sale.totalQuantityKg),
              ratePerKg: toNum(payment.sale.ratePerKg),
              totalAmount: toNum(payment.sale.finalAmount),
              balanceAmount: toNum(payment.sale.balanceAmount),
            }
          : null,
        balances: {
          openingBalance,
          previousBalance,
          amountPaid: amount,
          balanceAfter,
          currentBalance,
        },
        business: {
          name: business.businessName,
          subtitle: business.businessSubtitle,
          phone: business.businessPhone,
          address: business.businessAddress,
        },
      },
    });
  } catch (err) {
    return apiError(err);
  }
}
