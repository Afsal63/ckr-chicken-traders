import type { DbClient } from "@/lib/db-types";
import { getMockPrisma } from "@/lib/mock-prisma";

export function isUsingMockDb(): boolean {
  return false;
}

export const prisma: DbClient = getMockPrisma();
