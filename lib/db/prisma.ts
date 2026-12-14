import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { Pool } from "pg";
import { requireSafeTestDatabaseUrlForPrisma } from "@/lib/test/safe-test-database";
import { getEffectivePrismaRuntimeConnectionSource } from "./runtime-connection";
import {
  recordSceHotfixLogin01DbClientReadyMs,
  recordSceHotfixLogin01FirstPrismaWaitMs,
  sceHotfixLogin01TraceEnabled,
} from "@/lib/incident/sce-hotfix-login-01-trace";
import { extendPrismaClientWithSceHotfixLogin01QueryTrace } from "./sce-hotfix-login-01-prisma-query-instrumentation";
import {
  extendPrismaClientWithWeekQueryProfile,
  isWeekQueryProfileEnabled,
} from "@/lib/diagnostics/week-query-profile";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  prismaPool?: Pool;
};
let modulePrisma: PrismaClient | undefined;

function getPool(): Pool {
  if (globalForPrisma.prismaPool) return globalForPrisma.prismaPool;
  // Vitest must never inherit a runtime DATABASE_URL. Any test that actually
  // uses the application client must first prove an explicit local test target.
  const runtimeConnection = getEffectivePrismaRuntimeConnectionSource();
  const connectionString =
    runtimeConnection.variable === "TEST_DATABASE_URL"
      ? requireSafeTestDatabaseUrlForPrisma()
      : runtimeConnection.value;

  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not configured. Database-backed runtime features are unavailable.",
    );
  }

  const poolInitStartedMs = sceHotfixLogin01TraceEnabled() ? Date.now() : 0;
  const pool = new Pool({ connectionString });
  if (sceHotfixLogin01TraceEnabled()) {
    pool.once("connect", () => {
      recordSceHotfixLogin01DbClientReadyMs(Date.now() - poolInitStartedMs);
    });
  }
  globalForPrisma.prismaPool = pool;
  return pool;
}

// Only the signed subject is accepted by the caller. Dispatch its mandatory
// live read before constructing Prisma. The adapter reuses this same pool.
// Prisma DateTime is timestamp without time zone, stored as UTC.
export async function readSessionActor(actorId: string) {
  const pending = getPool().query<{ isActive: boolean; passwordChangedAt: Date | null }>(
    `SELECT "isActive", "passwordChangedAt" AT TIME ZONE 'UTC' AS "passwordChangedAt"
       FROM "User" WHERE "id" = $1`,
    [actorId],
  );
  // Start the engine once while the first live actor read is in flight.
  // Only initialization is shared. Each caller has its own pending query.
  const [result] = await Promise.all([pending, connectSessionClient()]);
  return result.rows[0] ?? null;
}

let sessionClientReady: Promise<void> | undefined;
async function connectSessionClient() {
  if (!sessionClientReady) {
    sessionClientReady = getPrismaClient().$connect().catch((error: unknown) => {
      sessionClientReady = undefined;
      throw error;
    });
  }
  return sessionClientReady;
}

function getPrismaClient(): PrismaClient {
  const existing = modulePrisma ?? globalForPrisma.prisma;
  if (existing) {
    return existing;
  }

  const started = process.env.VERCEL_ENV === "preview" ? performance.now() : null;
  const pool = getPool();
  let client: PrismaClient = new PrismaClient({
    adapter: new PrismaPg(pool),
  });
  if (sceHotfixLogin01TraceEnabled()) {
    client = extendPrismaClientWithSceHotfixLogin01QueryTrace(client);
  }
  if (isWeekQueryProfileEnabled()) {
    client = extendPrismaClientWithWeekQueryProfile(client);
  }
  if (started !== null) {
    // Cumulative milestones. No connection strings, query text or user data.
    const elapsed = () => Math.round(performance.now() - started);
    const clientMs = elapsed();
    pool.once("connect", () => {
      const connectedMs = elapsed();
      pool.once("release", () => {
        console.info("[SCE-DB-START]", { clientMs, connectedMs, firstReleaseMs: elapsed() });
      });
    });
  }
  modulePrisma = client;
  globalForPrisma.prisma = client;

  return client;
}

/**
 * Import-safe Prisma facade.
 *
 * Next.js imports route modules while collecting build metadata. Constructing
 * the database client at module evaluation made credential-poor Preview builds
 * fail even though no database feature was invoked. The first actual property
 * access initializes the real client and still fails closed when DATABASE_URL
 * is absent.
 */
let firstPrismaProxyAccessMs: number | null = null;

export const prisma = new Proxy({} as PrismaClient, {
  get(_target, property) {
    if (sceHotfixLogin01TraceEnabled() && firstPrismaProxyAccessMs == null) {
      firstPrismaProxyAccessMs = Date.now();
    }
    const client = getPrismaClient();
    if (
      sceHotfixLogin01TraceEnabled() &&
      firstPrismaProxyAccessMs != null &&
      property !== "$connect"
    ) {
      recordSceHotfixLogin01FirstPrismaWaitMs(Date.now() - firstPrismaProxyAccessMs);
      firstPrismaProxyAccessMs = null;
    }
    const value = Reflect.get(client, property, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
