import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth } from "@/lib/auth";
import { apiError } from "@/lib/api-helper";

const vehicleSchema = z.object({
  registrationNo: z.string().trim().min(1),
  name: z.string().trim().min(1),
  driverName: z.string().trim().optional().nullable(),
  driverPhone: z.string().trim().optional().nullable(),
});

export async function GET() {
  try {
    await requireAuth();
    const vehicles = await prisma.vehicle.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
    });
    return NextResponse.json({ vehicles });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    await requireAuth();
    const body = vehicleSchema.parse(await req.json());
    const vehicle = await prisma.vehicle.create({
      data: {
        registrationNo: body.registrationNo.toUpperCase(),
        name: body.name,
        driverName: body.driverName || null,
        driverPhone: body.driverPhone || null,
      },
    });
    return NextResponse.json({ vehicle }, { status: 201 });
  } catch (err) {
    return apiError(err);
  }
}
