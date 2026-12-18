import { Pool } from "@/lib/db/driver";
import { capacityPreview, startupTimingPreview, monitorPool, poolLimits } from "./preview-capacity";
import { requireSafeTestDatabaseUrlForPrisma } from "@/lib/test/safe-test-database";
import { getEffectivePrismaRuntimeConnectionSource } from "./runtime-connection";
import {
  recordSceHotfixLogin01DbClientReadyMs,
  sceHotfixLogin01TraceEnabled,
} from "@/lib/incident/sce-hotfix-login-01-trace";

// Keep this module free of Prisma runtime imports. Both paths share one bounded pool.
const globalForPrisma = globalThis as unknown as { prismaPool?: Pool };

export function getPool(): Pool {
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
  const limited = capacityPreview();
  const pool = new Pool({ connectionString, ...(limited ? poolLimits : {}) });
  if (limited) monitorPool(pool);
  if (sceHotfixLogin01TraceEnabled()) {
    pool.once("connect", () => {
      recordSceHotfixLogin01DbClientReadyMs(Date.now() - poolInitStartedMs);
    });
  }
  globalForPrisma.prismaPool = pool;
  if (startupTimingPreview()) {
    performance.mark("sce-pool-start");
    pool.once("connect", () => { performance.mark("sce-pool-connected"); });
  }
  // Frankfurt shell trial: overlap the first handshake with client construction.
  // Only when the application actually asks for a pool, never at registration.
  const overlap = process.env.SCE_STREAM_SHELL_TRIAL === "1" &&
    process.env.VERCEL_REGION === "fra1" && process.env.NEXT_PHASE !== "phase-production-build" &&
    startupTimingPreview();
  if (limited || overlap) {
    // Warm only one connection for the initial session lookup.
    // Release immediately. Never hold a connection across auth or user work.
    const started = performance.now();
    void pool.connect().then(client => {
      client.release();
      console.info("[SCE-POOL-START]", { ms: Math.round(performance.now() - started) });
    }, () => console.warn("[SCE-POOL-START]", { failed: true }));
  }
  return pool;
}

export function startPreviewPool() {
  if (capacityPreview() && !globalForPrisma.prismaPool) getPool();
}
