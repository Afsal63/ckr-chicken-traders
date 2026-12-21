import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { deleteSaleTx, getSystemSettings, updateSaleTx } from "@/lib/accounting";
import { apiError } from "@/lib/api-helper";
import { round2, sumByPaymentMethod, toNum } from "@/lib/utils";

const updateSaleSchema = z.object({
  saleDate: z.string().min(1),
  outletId: z.string().min(1),
  totalQuantityKg: z.coerce.number().positive(),
  ratePerKg: z.coerce.number().positive(),
  discountAmount: z.coerce.number().min(0).default(0),
  notes: z.string().optional().nullable(),
});

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireAuth();
    const { id } = await params;

    const [sale, business] = await Promise.all([
      prisma.sale.findUnique({
        where: { id },
        include: {
          outlet: true,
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

    if (!sale || sale.isDeleted) {
      return NextResponse.json({ error: "Sale bill not found." }, { status: 404 });
    }

    const allOutletSales = await prisma.sale.findMany({
      where: { outletId: sale.outletId, isDeleted: false },
      select: { id: true, saleDate: true, createdAt: true, balanceAmount: true },
      orderBy: [{ saleDate: "asc" }, { createdAt: "asc" }],
    });

    allOutletSales.sort((a, b) => {
      const dt = new Date(a.saleDate).getTime() - new Date(b.saleDate).getTime();
      if (dt !== 0) return dt;
      return new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
    });

    let previousBalance = round2(sale.outlet?.openingBalance ?? 0);
    let runningBalance = round2(previousBalance + toNum(sale.balanceAmount));
    let acc = previousBalance;
    for (const row of allOutletSales) {
      const prev = round2(acc);
      const run = round2(prev + toNum(row.balanceAmount));
      if (row.id === sale.id) {
        previousBalance = prev;
        runningBalance = run;
        break;
      }
      acc = run;
    }

    const uniqueMethods = Array.from(new Set(sale.payments.map((p) => p.paymentMethod)));
    const primaryPaymentMethod =
      uniqueMethods.length === 0 ? null : uniqueMethods.length === 1 ? uniqueMethods[0] : "MIXED";

    const items =
      sale.items && sale.items.length > 0
        ? sale.items.map((it) => ({
            id: it.id,
            itemName: it.itemName,
            quantityKg: toNum(it.quantityKg),
            ratePerKg: toNum(it.ratePerKg),
            amount: round2(it.amount),
          }))
        : [
            {
              id: `${sale.id}-item`,
              itemName: "Chicken",
              quantityKg: toNum(sale.totalQuantityKg),
              ratePerKg: toNum(sale.ratePerKg),
              amount: round2(sale.subtotalAmount),
            },
          ];

    return NextResponse.json({
      bill: {
        id: sale.id,
        invoiceNo: sale.invoiceNo,
        saleDate: sale.saleDate,
        paymentStatus: sale.paymentStatus,
        totalQuantityKg: toNum(sale.totalQuantityKg),
        ratePerKg: toNum(sale.ratePerKg),
        subtotalAmount: round2(sale.subtotalAmount),
        discountAmount: round2(sale.discountAmount),
        finalAmount: round2(sale.finalAmount),
        amountReceived: round2(sale.amountReceived),
        balanceAmount: round2(sale.balanceAmount),
        previousBalance,
        runningBalance,
        primaryPaymentMethod,
        methodBreakdown: sumByPaymentMethod(sale.payments),
        notes: sale.notes,
        createdByName: sale.createdBy?.name ?? "Staff",
        createdAt: sale.createdAt,
        outlet: sale.outlet
          ? {
              id: sale.outlet.id,
              name: sale.outlet.name,
              type: sale.outlet.type,
              contactPerson: sale.outlet.contactPerson,
              phone: sale.outlet.phone,
              address: sale.outlet.address,
            }
          : null,
        items,
        payments: sale.payments.map((p) => ({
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
    const body = updateSaleSchema.parse(await req.json());
    const sale = await updateSaleTx(
      id,
      { ...body, saleDate: new Date(body.saleDate) },
      user.userId
    );
    return NextResponse.json({ sale });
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
    const res = await deleteSaleTx(id, user.userId);
    return NextResponse.json(res);
  } catch (err) {
    return apiError(err);
  }
}
