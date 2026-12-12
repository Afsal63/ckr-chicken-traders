import { SignJWT, jwtVerify } from "jose";
import { cookies, headers } from "next/headers";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import type { RoleName } from "@prisma/client";

const SESSION_COOKIE = "ckr_session";
const SECRET_BYTES = new TextEncoder().encode(
  process.env.JWT_SECRET || "ckr-chicken-traders-fallback-secret-2026"
);

export interface SessionPayload {
  userId: string;
  username: string;
  name: string;
  role: RoleName;
  preferredLang: string;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function signSessionToken(payload: SessionPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(SECRET_BYTES);
}

export async function verifySessionToken(token: string): Promise<SessionPayload | null> {
  try {
    const { payload } = await jwtVerify(token, SECRET_BYTES);
    if (!payload.userId || !payload.role) return null;
    return {
      userId: String(payload.userId),
      username: String(payload.username),
      name: String(payload.name),
      role: payload.role as RoleName,
      preferredLang: String(payload.preferredLang || "en"),
    };
  } catch {
    return null;
  }
}

export async function setSessionCookie(payload: SessionPayload): Promise<void> {
  const token = await signSessionToken(payload);
  const cookieStore = await cookies();
  const headerStore = await headers();
  const isHttps =
    headerStore.get("x-forwarded-proto") === "https" ||
    Boolean(headerStore.get("origin")?.startsWith("https://")) ||
    Boolean(headerStore.get("referer")?.startsWith("https://"));

  cookieStore.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && isHttps,
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE);
}

export async function getSessionUser(): Promise<SessionPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const parsed = await verifySessionToken(token);
  if (!parsed) return null;

  // Verify user still exists and is active
  const user = await prisma.user.findUnique({
    where: { id: parsed.userId },
    include: { role: true },
  });
  if (!user || !user.isActive) return null;

  return {
    userId: user.id,
    username: user.username,
    name: user.name,
    role: user.role.name,
    preferredLang: user.preferredLang,
  };
}

export async function requireAuth(): Promise<SessionPayload> {
  const user = await getSessionUser();
  if (!user) {
    throw new Error("UNAUTHORIZED");
  }
  return user;
}

export async function requireAdmin(): Promise<SessionPayload> {
  const user = await requireAuth();
  if (user.role !== "ADMIN") {
    throw new Error("FORBIDDEN");
  }
  return user;
}
