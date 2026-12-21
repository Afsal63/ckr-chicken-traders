import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { apiError } from "@/lib/api-helper";
import { round2, round3, sumByPaymentMethod, toNum, getDateRangeForPreset, DatePreset } from "@/lib/utils";

const updateSupplierSchema = z.object({
  name: z.string().trim().min(1).optional(),
  phone: z.string().trim().optional().nullable(),
  address: z.string().trim().optional().nullable(),
  gstNumber: z.string().trim().optional().nullable(),
  openingBalance: z.coerce.number().min(0).optional(),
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
    const allTime = searchParams.get("all") === "true";

    const supplier = await prisma.supplier.findUnique({ where: { id } });
    if (!supplier) {
      return NextResponse.json({ error: "Supplier not found." }, { status: 404 });
    }

    const range = allTime ? null : getDateRangeForPreset(preset, startParam, endParam);

    const purchases = await prisma.purchase.findMany({
      where: {
        supplierId: id,
        isDeleted: false,
        ...(range ? { purchaseDate: { gte: range.start, lte: range.end } } : {}),
      },
      orderBy: { purchaseDate: "desc" },
    });

    const payments = await prisma.payment.findMany({
      where: {
        supplierId: id,
        isDeleted: false,
        ...(range ? { paymentDate: { gte: range.start, lte: range.end } } : {}),
      },
      orderBy: { paymentDate: "desc" },
    });

    const totalKg = round3(purchases.reduce((s, p) => s + toNum(p.totalQuantityKg), 0));
    const totalPurchased = round2(purchases.reduce((s, p) => s + toNum(p.totalAmount), 0));
    const totalPaid = round2(purchases.reduce((s, p) => s + toNum(p.amountPaid), 0));
    const openingBalance = round2(supplier.openingBalance);
    const invoiceBalance = round2(purchases.reduce((s, p) => s + toNum(p.balanceAmount), 0));
    const balance = round2(openingBalance + invoiceBalance);
    const paymentMethodBreakdown = sumByPaymentMethod(payments);

    return NextResponse.json({
      supplier,
      summary: {
        openingBalance,
        invoiceBalance,
        totalKg,
        totalPurchased,
        totalPaid,
        paymentMethodBreakdown,
        balance,
        avgRate: totalKg > 0 ? round2(totalPurchased / totalKg) : 0,
      },
      purchases,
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
    const body = updateSupplierSchema.parse(await req.json());
    const before = await prisma.supplier.findUnique({ where: { id } });
    if (!before) {
      return NextResponse.json({ error: "Supplier not found." }, { status: 404 });
    }

    const supplier = await prisma.supplier.update({
      where: { id },
      data: body,
    });

    await writeAuditLog(prisma, {
      userId: user.userId,
      action: "UPDATE",
      entityType: "SUPPLIER",
      entityId: id,
      summary: `Updated supplier ${supplier.name}`,
      beforeData: before,
      afterData: supplier,
    });

    return NextResponse.json({ supplier });
  } catch (err) {
    return apiError(err);
  }
}
