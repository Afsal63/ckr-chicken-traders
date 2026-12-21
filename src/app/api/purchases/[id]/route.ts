import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { deletePurchaseTx, getSystemSettings, updatePurchaseTx } from "@/lib/accounting";
import { apiError } from "@/lib/api-helper";
import { round2, sumByPaymentMethod, toNum } from "@/lib/utils";

const updateSchema = z.object({
  purchaseDate: z.string().min(1),
  supplierId: z.string().min(1),
  totalQuantityKg: z.coerce.number().positive(),
  ratePerKg: z.coerce.number().positive(),
  additionalCharges: z.coerce.number().min(0).default(0),
  notes: z.string().optional().nullable(),
});

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireAuth();
    const { id } = await params;

    const [purchase, business] = await Promise.all([
      prisma.purchase.findUnique({
        where: { id },
        include: {
          supplier: true,
          items: true,
          payments: {
            where: { isDeleted: false },
            select: {
              id: true,
              paymentNo: true,
              paymentDate: true,
              amount: true,
              paymentMethod: true,
              referenceNo: true,
            },
            orderBy: { createdAt: "desc" },
          },
          createdBy: { select: { name: true } },
        },
      }),
      getSystemSettings(),
    ]);

    if (!purchase || purchase.isDeleted) {
      return NextResponse.json({ error: "Purchase bill not found." }, { status: 404 });
    }

    const allSupplierPurchases = await prisma.purchase.findMany({
      where: { supplierId: purchase.supplierId, isDeleted: false },
      select: { id: true, purchaseDate: true, createdAt: true, balanceAmount: true },
      orderBy: [{ purchaseDate: "asc" }, { createdAt: "asc" }],
    });

    allSupplierPurchases.sort((a, b) => {
      const dt = new Date(a.purchaseDate).getTime() - new Date(b.purchaseDate).getTime();
      if (dt !== 0) return dt;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });

    let previousBalance = round2(purchase.supplier?.openingBalance ?? 0);
    let runningBalance = round2(previousBalance + toNum(purchase.balanceAmount));
    let acc = previousBalance;
    for (const row of allSupplierPurchases) {
      const prev = round2(acc);
      const run = round2(prev + toNum(row.balanceAmount));
      if (row.id === purchase.id) {
        previousBalance = prev;
        runningBalance = run;
        break;
      }
      acc = run;
    }

    const uniqueMethods = Array.from(new Set(purchase.payments.map((p) => p.paymentMethod)));
    const primaryPaymentMethod =
      uniqueMethods.length === 0 ? null : uniqueMethods.length === 1 ? uniqueMethods[0] : "MIXED";

    const items =
      purchase.items && purchase.items.length > 0
        ? purchase.items.map((it) => ({
            id: it.id,
            itemName: it.itemName,
            quantityKg: toNum(it.quantityKg),
            ratePerKg: toNum(it.ratePerKg),
            amount: round2(it.amount),
          }))
        : [
            {
              id: `${purchase.id}-item`,
              itemName: "Live Broiler Chicken",
              quantityKg: toNum(purchase.totalQuantityKg),
              ratePerKg: toNum(purchase.ratePerKg),
              amount: round2(purchase.baseAmount),
            },
          ];

    return NextResponse.json({
      bill: {
        id: purchase.id,
        invoiceNo: purchase.invoiceNo,
        purchaseDate: purchase.purchaseDate,
        paymentStatus: purchase.paymentStatus,
        totalQuantityKg: toNum(purchase.totalQuantityKg),
        ratePerKg: toNum(purchase.ratePerKg),
        baseAmount: round2(purchase.baseAmount),
        additionalCharges: round2(purchase.additionalCharges),
        totalAmount: round2(purchase.totalAmount),
        amountPaid: round2(purchase.amountPaid),
        balanceAmount: round2(purchase.balanceAmount),
        previousBalance,
        runningBalance,
        primaryPaymentMethod,
        methodBreakdown: sumByPaymentMethod(purchase.payments),
        notes: purchase.notes,
        createdByName: purchase.createdBy?.name ?? "Staff",
        createdAt: purchase.createdAt,
        supplier: purchase.supplier
          ? {
              id: purchase.supplier.id,
              name: purchase.supplier.name,
              phone: purchase.supplier.phone,
              address: purchase.supplier.address,
              gstNumber: purchase.supplier.gstNumber,
            }
          : null,
        items,
        payments: purchase.payments.map((p) => ({
          id: p.id,
          paymentNo: p.paymentNo,
          paymentDate: p.paymentDate,
          amount: round2(p.amount),
          paymentMethod: p.paymentMethod,
          referenceNo: p.referenceNo,
        })),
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

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await params;
    const body = updateSchema.parse(await req.json());
    const purchase = await updatePurchaseTx(
      id,
      { ...body, purchaseDate: new Date(body.purchaseDate) },
      user.userId
    );
    return NextResponse.json({ purchase });
  } catch (err) {
    return apiError(err);
  }
}

export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await params;
    const res = await deletePurchaseTx(id, user.userId);
    return NextResponse.json(res);
  } catch (err) {
    return apiError(err);
  }
}
