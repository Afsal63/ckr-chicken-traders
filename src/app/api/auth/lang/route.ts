import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAuth, setSessionCookie } from "@/lib/auth";
import { apiError } from "@/lib/api-helper";

const langSchema = z.object({
  lang: z.enum(["en", "ml"]),
});

export async function POST(req: NextRequest) {
  try {
    const session = await requireAuth();
    const { lang } = langSchema.parse(await req.json());

    await prisma.user.update({
      where: { id: session.userId },
      data: { preferredLang: lang },
    });

    await setSessionCookie({ ...session, preferredLang: lang });
    return NextResponse.json({ lang });
  } catch (err) {
    return apiError(err);
  }
}
