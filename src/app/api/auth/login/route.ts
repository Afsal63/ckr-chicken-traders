import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { verifyPassword, setSessionCookie } from "@/lib/auth";
import { writeAuditLog } from "@/lib/audit";
import { apiError } from "@/lib/api-helper";

const loginSchema = z.object({
  username: z.string().trim().min(1, "Username is required"),
  password: z.string().min(1, "Password is required"),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { username, password } = loginSchema.parse(body);

    const user = await prisma.user.findUnique({
      where: { username: username.toLowerCase() },
      include: { role: true },
    });

    if (!user || !user.isActive) {
      return NextResponse.json({ error: "Invalid username or password." }, { status: 401 });
    }

    const ok = await verifyPassword(password, user.passwordHash);
    if (!ok) {
      return NextResponse.json({ error: "Invalid username or password." }, { status: 401 });
    }

    const sessionPayload = {
      userId: user.id,
      username: user.username,
      name: user.name,
      role: user.role.name,
      preferredLang: user.preferredLang,
    };

    await setSessionCookie(sessionPayload);

    await writeAuditLog(prisma, {
      userId: user.id,
      action: "LOGIN",
      entityType: "USER",
      entityId: user.id,
      summary: `User ${user.username} logged in`,
    });

    return NextResponse.json({ user: sessionPayload });
  } catch (err) {
    return apiError(err);
  }
}
