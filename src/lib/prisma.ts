import { Prisma, PrismaClient } from "@prisma/client";
import { getMockPrisma } from "@/lib/mock-prisma";

const globalForPrisma = globalThis as unknown as {
  realPrisma: PrismaClient | undefined;
  useMockDb: boolean | undefined;
};

function isForceDummyMode(): boolean {
  return process.env.DUMMY_MODE === "true" || !process.env.DATABASE_URL;
}

export function isUsingMockDb(): boolean {
  return Boolean(globalForPrisma.useMockDb || isForceDummyMode());
}

function isDbUnavailableError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { name?: string; code?: string; message?: string };
  if (e.name === "PrismaClientInitializationError") return true;
  if (
    e.code &&
    ["P1000", "P1001", "P1002", "P1003", "P1008", "P1017", "P2021"].includes(e.code)
  ) {
    return true;
  }
  const msg = e.message || "";
  return /Can't reach database server|ECONNREFUSED|ENOTFOUND|ETIMEDOUT|Connection refused|does not exist|Environment variable not found/i.test(
    msg
  );
}

function switchToMockDb(reason: unknown) {
  if (!globalForPrisma.useMockDb) {
    globalForPrisma.useMockDb = true;
    const msg = reason instanceof Error ? reason.message.split("\n")[0] : String(reason);
    console.warn(`[CKR Demo Mode] Database unavailable (${msg}). Using in-memory dummy database.`);
  }
}

function getRealPrisma(): PrismaClient {
  if (!globalForPrisma.realPrisma) {
    globalForPrisma.realPrisma = new PrismaClient({
      log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
    });
  }
  return globalForPrisma.realPrisma;
}

function createFallbackProxy(): PrismaClient {
  const handler: ProxyHandler<Record<string, unknown>> = {
    get(_target, prop) {
      if (typeof prop === "symbol") return undefined;

      if (prop === "$transaction") {
        return async (
          fnOrPromises: ((tx: Prisma.TransactionClient) => Promise<unknown>) | unknown[],
          options?: { maxWait?: number; timeout?: number; isolationLevel?: Prisma.TransactionIsolationLevel }
        ) => {
          const mock = getMockPrisma();
          if (typeof fnOrPromises === "function") {
            if (isUsingMockDb()) {
              return mock.$transaction(fnOrPromises);
            }
            try {
              return await getRealPrisma().$transaction(fnOrPromises, options);
            } catch (err) {
              if (isDbUnavailableError(err)) {
                switchToMockDb(err);
                return mock.$transaction(fnOrPromises);
              }
              throw err;
            }
          }
          if (isUsingMockDb()) {
            return Promise.all(fnOrPromises);
          }
          try {
            return await getRealPrisma().$transaction(fnOrPromises as never);
          } catch (err) {
            if (isDbUnavailableError(err)) {
              switchToMockDb(err);
              return Promise.all(fnOrPromises);
            }
            throw err;
          }
        };
      }

      if (prop === "$connect" || prop === "$disconnect") {
        return async () => {
          if (isUsingMockDb()) return;
          try {
            await (getRealPrisma()[prop] as () => Promise<void>)();
          } catch (err) {
            if (isDbUnavailableError(err)) {
              switchToMockDb(err);
              return;
            }
            throw err;
          }
        };
      }

      // Model delegates
      return new Proxy(
        {},
        {
          get(_mTarget, methodProp) {
            if (typeof methodProp === "symbol") return undefined;
            return async (...args: unknown[]) => {
              const mock = getMockPrisma();
              const mockModel = (mock as unknown as Record<string, Record<string, (...a: unknown[]) => Promise<unknown>>>)[prop];
              if (isUsingMockDb() || !mockModel) {
                if (mockModel && typeof mockModel[methodProp] === "function") {
                  return mockModel[methodProp](...args);
                }
              }
              try {
                const realModel = (getRealPrisma() as unknown as Record<string, Record<string, (...a: unknown[]) => Promise<unknown>>>)[prop];
                return await realModel[methodProp](...args);
              } catch (err) {
                if (isDbUnavailableError(err) && mockModel && typeof mockModel[methodProp] === "function") {
                  switchToMockDb(err);
                  return mockModel[methodProp](...args);
                }
                throw err;
              }
            };
          },
        }
      );
    },
  };

  return new Proxy({}, handler) as unknown as PrismaClient;
}

export const prisma: PrismaClient = createFallbackProxy();
