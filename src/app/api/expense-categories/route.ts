import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { apiError } from "@/lib/api-helper";

const catSchema = z.object({
  name: z.string().trim().min(1),
  nameMl: z.string().trim().optional().nullable(),
  group: z.enum(["TRANSPORT", "OPERATING"]),
});

export async function GET() {
  try {
    await requireAuth();
    const categories = await prisma.expenseCategory.findMany({
      where: { isActive: true },
      orderBy: [{ group: "asc" }, { name: "asc" }],
    });
    return NextResponse.json({ categories });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireAuth();
    const body = catSchema.parse(await req.json());
    const category = await prisma.expenseCategory.create({
      data: {
        name: body.name,
        nameMl: body.nameMl || null,
        group: body.group,
        isSystem: false,
      },
    });
    return NextResponse.json({ category }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}
