import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfYear, endOfYear } from "date-fns";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { createSaleTx } from "@/lib/accounting";
import { apiError } from "@/lib/api-helper";
import { round2, round3 } from "@/lib/utils";

const createSaleSchema = z.object({
  saleDate: z.string().min(1),
  outletId: z.string().min(1, "Customer / Outlet is required"),
  totalQuantityKg: z.coerce.number().positive("Quantity must be greater than 0"),
  ratePerKg: z.coerce.number().positive("Selling rate per KG must be greater than 0"),
  discountAmount: z.coerce.number().min(0).default(0),
  amountReceived: z.coerce.number().min(0).default(0),
  paymentMethod: z.enum(["CASH", "UPI", "BANK"]).default("CASH"),
  notes: z.string().optional().nullable(),
  itemName: z.string().optional(),
  clientTxId: z.string().optional().nullable(),
});

export async function GET(req: NextRequest) {
  try {
    await requireAuth();
    const { searchParams } = new URL(req.url);
    const start = searchParams.get("start");
    const end = searchParams.get("end");
    const outletId = searchParams.get("outletId");
    const status = searchParams.get("status");
    const q = searchParams.get("q")?.trim();

    const now = new Date();
    const where: Record<string, unknown> = { isDeleted: false };
    if (start || end) {
      where.saleDate = {
        ...(start ? { gte: startOfDay(new Date(start)) } : {}),
        ...(end ? { lte: endOfDay(new Date(end)) } : {}),
      };
    }
    if (outletId && outletId !== "ALL") where.outletId = outletId;
    if (status && status !== "ALL") where.paymentStatus = status;
    if (q) {
      where.OR = [
        { invoiceNo: { contains: q, mode: "insensitive" } },
        { notes: { contains: q, mode: "insensitive" } },
        { outlet: { name: { contains: q, mode: "insensitive" } } },
      ];
    }

    const [sales, dayAgg, weekAgg, monthAgg, yearAgg] = await Promise.all([
      prisma.sale.findMany({
        where,
        include: {
          outlet: { select: { id: true, name: true, type: true, phone: true } },
          items: true,
          createdBy: { select: { name: true } },
        },
        orderBy: [{ saleDate: "desc" }, { createdAt: "desc" }],
        take: 250,
      }),
      prisma.sale.aggregate({
        where: { isDeleted: false, saleDate: { gte: startOfDay(now), lte: endOfDay(now) } },
        _sum: { finalAmount: true, totalQuantityKg: true },
      }),
      prisma.sale.aggregate({
        where: {
          isDeleted: false,
          saleDate: { gte: startOfWeek(now, { weekStartsOn: 1 }), lte: endOfWeek(now, { weekStartsOn: 1 }) },
        },
        _sum: { finalAmount: true, totalQuantityKg: true },
      }),
      prisma.sale.aggregate({
        where: { isDeleted: false, saleDate: { gte: startOfMonth(now), lte: endOfMonth(now) } },
        _sum: { finalAmount: true, totalQuantityKg: true },
      }),
      prisma.sale.aggregate({
        where: { isDeleted: false, saleDate: { gte: startOfYear(now), lte: endOfYear(now) } },
        _sum: { finalAmount: true, totalQuantityKg: true },
      }),
    ]);

    return NextResponse.json({
      sales,
      summaries: {
        daily: { amount: round2(dayAgg._sum.finalAmount), kg: round3(dayAgg._sum.totalQuantityKg) },
        weekly: { amount: round2(weekAgg._sum.finalAmount), kg: round3(weekAgg._sum.totalQuantityKg) },
        monthly: { amount: round2(monthAgg._sum.finalAmount), kg: round3(monthAgg._sum.totalQuantityKg) },
        yearly: { amount: round2(yearAgg._sum.finalAmount), kg: round3(yearAgg._sum.totalQuantityKg) },
      },
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = createSaleSchema.parse(await req.json());
    const sale = await createSaleTx(
      {
        ...body,
        saleDate: new Date(body.saleDate),
      },
      user.userId
    );
    return NextResponse.json({ sale }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}
