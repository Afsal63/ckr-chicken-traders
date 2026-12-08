import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { deletePurchaseTx, updatePurchaseTx } from "@/lib/accounting";
import { apiError } from "@/lib/api-helper";

const updateSchema = z.object({
  purchaseDate: z.string().min(1),
  supplierId: z.string().min(1),
  totalQuantityKg: z.coerce.number().positive(),
  ratePerKg: z.coerce.number().positive(),
  additionalCharges: z.coerce.number().min(0).default(0),
  notes: z.string().optional().nullable(),
});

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
