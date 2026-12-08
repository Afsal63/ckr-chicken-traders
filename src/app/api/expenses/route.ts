import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { startOfDay, endOfDay, startOfWeek, endOfWeek, startOfMonth, endOfMonth, startOfYear, endOfYear } from "date-fns";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { apiError } from "@/lib/api-helper";
import { round2 } from "@/lib/utils";

const createExpenseSchema = z.object({
  expenseDate: z.string().min(1),
  categoryId: z.string().min(1, "Expense category is required"),
  description: z.string().trim().min(1, "Description is required"),
  amount: z.coerce.number().positive("Amount must be greater than 0"),
  paymentMethod: z.enum(["CASH", "UPI", "BANK"]).default("CASH"),
  vehicleId: z.string().optional().nullable(),
  outletId: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  receiptUrl: z.string().optional().nullable(),
  clientTxId: z.string().optional().nullable(),
});

export async function GET(req: NextRequest) {
  try {
    await requireAuth();
    const { searchParams } = new URL(req.url);
    const start = searchParams.get("start");
    const end = searchParams.get("end");
    const categoryId = searchParams.get("categoryId");
    const group = searchParams.get("group");
    const vehicleId = searchParams.get("vehicleId");
    const outletId = searchParams.get("outletId");
    const q = searchParams.get("q")?.trim();

    const now = new Date();
    const where: Record<string, unknown> = { isDeleted: false };
    if (start || end) {
      where.expenseDate = {
        ...(start ? { gte: startOfDay(new Date(start)) } : {}),
        ...(end ? { lte: endOfDay(new Date(end)) } : {}),
      };
    }
    if (categoryId && categoryId !== "ALL") where.categoryId = categoryId;
    if (group && (group === "TRANSPORT" || group === "OPERATING")) {
      where.category = { group };
    }
    if (vehicleId && vehicleId !== "ALL") where.vehicleId = vehicleId;
    if (outletId && outletId !== "ALL") where.outletId = outletId;
    if (q) {
      where.OR = [
        { description: { contains: q, mode: "insensitive" } },
        { notes: { contains: q, mode: "insensitive" } },
        { category: { name: { contains: q, mode: "insensitive" } } },
      ];
    }

    const [expenses, dayAgg, weekAgg, monthAgg, yearAgg, dayTransAgg, monthTransAgg] =
      await Promise.all([
        prisma.expense.findMany({
          where,
          include: {
            category: true,
            vehicle: true,
            outlet: { select: { id: true, name: true } },
            createdBy: { select: { name: true } },
          },
          orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
          take: 300,
        }),
        prisma.expense.aggregate({
          where: { isDeleted: false, expenseDate: { gte: startOfDay(now), lte: endOfDay(now) } },
          _sum: { amount: true },
        }),
        prisma.expense.aggregate({
          where: {
            isDeleted: false,
            expenseDate: { gte: startOfWeek(now, { weekStartsOn: 1 }), lte: endOfWeek(now, { weekStartsOn: 1 }) },
          },
          _sum: { amount: true },
        }),
        prisma.expense.aggregate({
          where: { isDeleted: false, expenseDate: { gte: startOfMonth(now), lte: endOfMonth(now) } },
          _sum: { amount: true },
        }),
        prisma.expense.aggregate({
          where: { isDeleted: false, expenseDate: { gte: startOfYear(now), lte: endOfYear(now) } },
          _sum: { amount: true },
        }),
        prisma.expense.aggregate({
          where: {
            isDeleted: false,
            category: { group: "TRANSPORT" },
            expenseDate: { gte: startOfDay(now), lte: endOfDay(now) },
          },
          _sum: { amount: true },
        }),
        prisma.expense.aggregate({
          where: {
            isDeleted: false,
            category: { group: "TRANSPORT" },
            expenseDate: { gte: startOfMonth(now), lte: endOfMonth(now) },
          },
          _sum: { amount: true },
        }),
      ]);

    return NextResponse.json({
      expenses,
      summaries: {
        daily: round2(dayAgg._sum.amount),
        weekly: round2(weekAgg._sum.amount),
        monthly: round2(monthAgg._sum.amount),
        yearly: round2(yearAgg._sum.amount),
        dailyTransport: round2(dayTransAgg._sum.amount),
        monthlyTransport: round2(monthTransAgg._sum.amount),
      },
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireAuth();
    const body = createExpenseSchema.parse(await req.json());

    if (body.clientTxId) {
      const existing = await prisma.expense.findUnique({
        where: { clientTxId: body.clientTxId },
        include: { category: true, vehicle: true, outlet: true },
      });
      if (existing) return NextResponse.json({ expense: existing }, { status: 200 });
    }

    const expense = await prisma.expense.create({
      data: {
        expenseDate: new Date(body.expenseDate),
        categoryId: body.categoryId,
        description: body.description,
        amount: round2(body.amount),
        paymentMethod: body.paymentMethod,
        vehicleId: body.vehicleId || null,
        outletId: body.outletId || null,
        notes: body.notes || null,
        receiptUrl: body.receiptUrl || null,
        clientTxId: body.clientTxId || null,
        createdById: user.userId,
      },
      include: { category: true, vehicle: true, outlet: true },
    });

    await writeAuditLog(prisma, {
      userId: user.userId,
      action: "CREATE",
      entityType: "EXPENSE",
      entityId: expense.id,
      summary: `Added expense (${expense.category.name}): ₹${round2(body.amount)} - ${body.description}`,
      afterData: {
        category: expense.category.name,
        amount: round2(body.amount),
        description: body.description,
      },
    });

    return NextResponse.json({ expense }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}
