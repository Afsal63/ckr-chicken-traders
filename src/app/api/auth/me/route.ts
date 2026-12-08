import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { getSystemSettings } from "@/lib/accounting";

export async function GET() {
  const user = await getSessionUser();
  if (!user) {
    return NextResponse.json({ user: null }, { status: 401 });
  }
  const settings = await getSystemSettings();
  return NextResponse.json({ user, settings });
}
