import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { deleteSaleTx, updateSaleTx } from "@/lib/accounting";
import { apiError } from "@/lib/api-helper";

const updateSaleSchema = z.object({
  saleDate: z.string().min(1),
  outletId: z.string().min(1),
  totalQuantityKg: z.coerce.number().positive(),
  ratePerKg: z.coerce.number().positive(),
  discountAmount: z.coerce.number().min(0).default(0),
  notes: z.string().optional().nullable(),
});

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
