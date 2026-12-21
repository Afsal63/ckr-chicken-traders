import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { apiError } from "@/lib/api-helper";
import { round2, round3, sumByPaymentMethod, toNum } from "@/lib/utils";

const createOutletSchema = z.object({
  name: z.string().trim().min(1, "Outlet / Customer name is required"),
  type: z.enum(["OUTLET", "CUSTOMER", "WHOLESALE"]).default("OUTLET"),
  contactPerson: z.string().trim().optional().nullable(),
  phone: z.string().trim().optional().nullable(),
  address: z.string().trim().optional().nullable(),
  openingBalance: z.coerce.number().min(0).default(0),
  defaultRatePerKg: z.coerce.number().min(0).optional().nullable(),
  creditLimit: z.coerce.number().min(0).optional().nullable(),
  notes: z.string().trim().optional().nullable(),
});

export async function GET() {
  try {
    await requireAuth();
    const outlets = await prisma.outlet.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      include: {
        sales: {
          where: { isDeleted: false },
          select: {
            totalQuantityKg: true,
            finalAmount: true,
            amountReceived: true,
            balanceAmount: true,
            grossProfit: true,
          },
        },
        payments: {
          where: { isDeleted: false, direction: "RECEIPT_FROM_OUTLET" },
          select: { amount: true, paymentMethod: true },
        },
      },
    });

    const formatted = outlets.map((o) => {
      const totalKg = round3(o.sales.reduce((acc, s) => acc + toNum(s.totalQuantityKg), 0));
      const totalSales = round2(o.sales.reduce((acc, s) => acc + toNum(s.finalAmount), 0));
      const totalReceived = round2(o.sales.reduce((acc, s) => acc + toNum(s.amountReceived), 0));
      const invoiceBalance = round2(o.sales.reduce((acc, s) => acc + toNum(s.balanceAmount), 0));
      const openingBalance = round2(o.openingBalance);
      const outstandingBalance = round2(openingBalance + invoiceBalance);
      const grossProfit = round2(o.sales.reduce((acc, s) => acc + toNum(s.grossProfit), 0));
      const paymentBreakdown = sumByPaymentMethod(o.payments);
      return {
        id: o.id,
        name: o.name,
        type: o.type,
        contactPerson: o.contactPerson,
        phone: o.phone,
        address: o.address,
        openingBalance,
        invoiceBalance,
        defaultRatePerKg: o.defaultRatePerKg ? toNum(o.defaultRatePerKg) : null,
        creditLimit: o.creditLimit ? toNum(o.creditLimit) : null,
        notes: o.notes,
        totalKg,
        totalSales,
        totalReceived,
        paymentBreakdown,
        outstandingBalance,
        grossProfit,
        saleCount: o.sales.length,
      };
    });

    return NextResponse.json({ outlets: formatted });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = createOutletSchema.parse(await req.json());

    const outlet = await prisma.outlet.create({
      data: {
        name: body.name,
        type: body.type,
        contactPerson: body.contactPerson || null,
        phone: body.phone || null,
        address: body.address || null,
        openingBalance: round2(body.openingBalance),
        defaultRatePerKg: body.defaultRatePerKg ? round2(body.defaultRatePerKg) : null,
        creditLimit: body.creditLimit ? round2(body.creditLimit) : null,
        notes: body.notes || null,
      },
    });

    await writeAuditLog(prisma, {
      userId: user.userId,
      action: "CREATE",
      entityType: "OUTLET",
      entityId: outlet.id,
      summary: `Created outlet/customer ${outlet.name} (${outlet.type})`,
      afterData: outlet,
    });

    return NextResponse.json({ outlet }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}
