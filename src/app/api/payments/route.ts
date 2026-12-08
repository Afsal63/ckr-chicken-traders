import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { recordPaymentTx } from "@/lib/accounting";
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

    const where: Record<string, unknown> = { isDeleted: false };
    if (direction && direction !== "ALL") where.direction = direction;

    const [payments, outletsWithDue, suppliersWithDue] = await Promise.all([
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
        take: 200,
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
    ]);

    const pendingOutlets = outletsWithDue
      .map((o) => ({
        id: o.id,
        name: o.name,
        phone: o.phone,
        outstanding: round2(
          toNum(o.openingBalance) +
            o.sales.reduce((acc, s) => acc + toNum(s.balanceAmount), 0)
        ),
        openInvoices: o.sales,
      }))
      .filter((o) => o.outstanding > 0)
      .sort((a, b) => b.outstanding - a.outstanding);

    const pendingSuppliers = suppliersWithDue
      .map((s) => ({
        id: s.id,
        name: s.name,
        phone: s.phone,
        outstanding: round2(
          toNum(s.openingBalance) +
            s.purchases.reduce((acc, p) => acc + toNum(p.balanceAmount), 0)
        ),
        openInvoices: s.purchases,
      }))
      .filter((s) => s.outstanding > 0)
      .sort((a, b) => b.outstanding - a.outstanding);

    return NextResponse.json({
      payments,
      pendingOutlets,
      pendingSuppliers,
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
