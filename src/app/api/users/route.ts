import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hashPassword, requireAdmin } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { apiError } from "@/lib/api-helper";

const createUserSchema = z.object({
  name: z.string().trim().min(1),
  username: z.string().trim().min(3).toLowerCase(),
  password: z.string().min(4),
  phone: z.string().trim().optional().nullable(),
  roleName: z.enum(["ADMIN", "STAFF"]),
});

const toggleUserSchema = z.object({
  id: z.string().min(1),
  isActive: z.boolean(),
});

export async function GET() {
  try {
    await requireAdmin();
    const users = await prisma.user.findMany({
      include: { role: true },
      orderBy: { createdAt: "asc" },
    });
    return NextResponse.json({
      users: users.map((u) => ({
        id: u.id,
        name: u.name,
        username: u.username,
        phone: u.phone,
        role: u.role.name,
        preferredLang: u.preferredLang,
        isActive: u.isActive,
        createdAt: u.createdAt,
      })),
    });
  } catch (err) {
    return apiError(err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const body = createUserSchema.parse(await req.json());
    const role = await prisma.role.findUnique({ where: { name: body.roleName } });
    if (!role) throw new Error("Role not found.");

    const passwordHash = await hashPassword(body.password);
    const created = await prisma.user.create({
      data: {
        name: body.name,
        username: body.username,
        phone: body.phone || null,
        passwordHash,
        roleId: role.id,
      },
      include: { role: true },
    });

    await writeAuditLog(prisma, {
      userId: admin.userId,
      action: "CREATE",
      entityType: "USER",
      entityId: created.id,
      summary: `Created ${body.roleName} user ${created.username}`,
    });

    return NextResponse.json(
      {
        user: {
          id: created.id,
          name: created.name,
          username: created.username,
          role: created.role.name,
          isActive: created.isActive,
        },
      },
      { status: 201 }
    );
  } catch (err) {
    return apiError(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const admin = await requireAdmin();
    const body = toggleUserSchema.parse(await req.json());
    if (body.id === admin.userId && !body.isActive) {
      throw new Error("You cannot deactivate your own active admin account.");
    }
    const updated = await prisma.user.update({
      where: { id: body.id },
      data: { isActive: body.isActive },
    });
    await writeAuditLog(prisma, {
      userId: admin.userId,
      action: "UPDATE",
      entityType: "USER",
      entityId: updated.id,
      summary: `${body.isActive ? "Activated" : "Deactivated"} user ${updated.username}`,
    });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return apiError(err);
  }
}
