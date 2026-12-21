import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin, requireAuth } from "@/lib/auth";
import { getSystemSettings } from "@/lib/accounting";
import { writeAuditLog } from "@/lib/audit";
import { apiError } from "@/lib/api-helper";

const updateSettingsSchema = z.object({
  businessName: z.string().trim().min(1),
  businessSubtitle: z.string().trim().min(1),
  businessPhone: z.string().trim().min(1),
  businessAddress: z.string().trim().min(1),
  costingMethod: z.enum(["FIFO", "WEIGHTED_AVERAGE"]),
  inventoryTrackingEnabled: z.boolean(),
});

export async function GET() {
  try {
    await requireAuth();
    const settings = await getSystemSettings();
    return NextResponse.json({ settings });
  } catch (err) {
    return apiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const body = updateSettingsSchema.parse(await req.json());
    const before = await getSystemSettings();

    const settings = await prisma.systemSetting.update({
      where: { id: "default" },
      data: body,
    });

    await writeAuditLog(prisma, {
      userId: admin.userId,
      action: "SETTINGS_CHANGE",
      entityType: "SYSTEM_SETTING",
      entityId: "default",
      summary: `Updated business & costing settings (${body.costingMethod}, tracking=${body.inventoryTrackingEnabled})`,
      beforeData: before,
      afterData: settings,
    });

    return NextResponse.json({ settings });
  } catch (err) {
    return apiError(err);
  }
}
