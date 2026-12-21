import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { apiError } from "@/lib/api-helper";
import { round2, round3, sumByPaymentMethod, toNum } from "@/lib/utils";

const createSupplierSchema = z.object({
  name: z.string().trim().min(1, "Supplier name is required"),
  phone: z.string().trim().optional().nullable(),
  address: z.string().trim().optional().nullable(),
  gstNumber: z.string().trim().optional().nullable(),
  openingBalance: z.coerce.number().min(0).default(0),
  notes: z.string().trim().optional().nullable(),
});

export async function GET() {
  try {
    await requireAuth();
    const suppliers = await prisma.supplier.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      include: {
        purchases: {
          where: { isDeleted: false },
          select: {
            totalQuantityKg: true,
            totalAmount: true,
            amountPaid: true,
            balanceAmount: true,
          },
        },
        payments: {
          where: { isDeleted: false, direction: "PAYMENT_TO_SUPPLIER" },
          select: { amount: true, paymentMethod: true },
        },
      },
    });

    const formatted = suppliers.map((s) => {
      const totalKg = round3(s.purchases.reduce((acc, p) => acc + toNum(p.totalQuantityKg), 0));
      const totalPurchased = round2(s.purchases.reduce((acc, p) => acc + toNum(p.totalAmount), 0));
      const totalPaid = round2(s.purchases.reduce((acc, p) => acc + toNum(p.amountPaid), 0));
      const openingBalance = round2(s.openingBalance);
      const invoiceBalance = round2(s.purchases.reduce((acc, p) => acc + toNum(p.balanceAmount), 0));
      const pendingBalance = round2(openingBalance + invoiceBalance);
      const paymentBreakdown = sumByPaymentMethod(s.payments);
      return {
        id: s.id,
        name: s.name,
        phone: s.phone,
        address: s.address,
        gstNumber: s.gstNumber,
        openingBalance,
        invoiceBalance,
        notes: s.notes,
        totalKg,
        totalPurchased,
        totalPaid,
        paymentBreakdown,
        pendingBalance,
        purchaseCount: s.purchases.length,
      };
    });

    return NextResponse.json({ suppliers: formatted });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = createSupplierSchema.parse(await req.json());

    const supplier = await prisma.supplier.create({
      data: {
        name: body.name,
        phone: body.phone || null,
        address: body.address || null,
        gstNumber: body.gstNumber || null,
        openingBalance: round2(body.openingBalance),
        notes: body.notes || null,
      },
    });

    await writeAuditLog(prisma, {
      userId: user.userId,
      action: "CREATE",
      entityType: "SUPPLIER",
      entityId: supplier.id,
      summary: `Created supplier ${supplier.name}`,
      afterData: supplier,
    });

    return NextResponse.json({ supplier }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}
