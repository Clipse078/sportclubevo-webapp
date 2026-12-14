import { previewPoolOptions } from "./preview-pool-options";
﻿import { PrismaPg } from "@prisma/adapter-pg";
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

function getPrismaClient(): PrismaClient {
  const existing = modulePrisma ?? globalForPrisma.prisma;
  if (existing) {
    return existing;
  }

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
  const started = process.env.VERCEL_ENV === "preview" ? performance.now() : null;
  const poolOptions = previewPoolOptions(process.env.VERCEL_ENV, process.env.SCE_QA_POOL_TRIAL);
  const pool = new Pool({ connectionString, ...poolOptions });
  if (sceHotfixLogin01TraceEnabled()) {
    pool.once("connect", () => {
      recordSceHotfixLogin01DbClientReadyMs(Date.now() - poolInitStartedMs);
    });
  }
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
        console.info("[SCE-DB-START]", { clientMs, connectedMs, firstReleaseMs: elapsed(), max: pool.options.max });
      });
    });
  }
  modulePrisma = client;
  globalForPrisma.prisma = client;
  globalForPrisma.prismaPool = pool;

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
