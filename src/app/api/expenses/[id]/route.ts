import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { apiError } from "@/lib/api-helper";
import { round2, toNum } from "@/lib/utils";

const updateExpenseSchema = z.object({
  expenseDate: z.string().min(1),
  categoryId: z.string().min(1),
  description: z.string().trim().min(1),
  amount: z.coerce.number().positive(),
  paymentMethod: z.enum(["CASH", "UPI", "BANK"]),
  vehicleId: z.string().optional().nullable(),
  outletId: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const user = await requireAuth();
    const { id } = await params;
    const body = updateExpenseSchema.parse(await req.json());
    const before = await prisma.expense.findUnique({ where: { id } });
    if (!before || before.isDeleted) {
      return NextResponse.json({ error: "Expense not found." }, { status: 404 });
    }

    const expense = await prisma.expense.update({
      where: { id },
      data: {
        expenseDate: new Date(body.expenseDate),
        categoryId: body.categoryId,
        description: body.description,
        amount: round2(body.amount),
        paymentMethod: body.paymentMethod,
        vehicleId: body.vehicleId || null,
        outletId: body.outletId || null,
        notes: body.notes || null,
      },
      include: { category: true, vehicle: true, outlet: true },
    });

    await writeAuditLog(prisma, {
      userId: user.userId,
      action: "UPDATE",
      entityType: "EXPENSE",
      entityId: id,
      summary: `Edited expense: ₹${round2(body.amount)} (${body.description})`,
      beforeData: { amount: toNum(before.amount), description: before.description },
      afterData: { amount: round2(body.amount), description: body.description },
    });

    return NextResponse.json({ expense });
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
    const before = await prisma.expense.findUnique({ where: { id } });
    if (!before || before.isDeleted) {
      return NextResponse.json({ error: "Expense not found." }, { status: 404 });
    }

    await prisma.expense.update({
      where: { id },
      data: { isDeleted: true },
    });

    await writeAuditLog(prisma, {
      userId: user.userId,
      action: "DELETE",
      entityType: "EXPENSE",
      entityId: id,
      summary: `Deleted expense: ₹${toNum(before.amount)} (${before.description})`,
      beforeData: { amount: toNum(before.amount), description: before.description },
    });

    return NextResponse.json({ deleted: true });
  } catch (err) {
    return apiError(err);
  }
}
