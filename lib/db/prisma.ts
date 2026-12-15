import { capacityPreview, monitorPool, poolLimits } from "./preview-capacity";
import { PrismaClient as Reader } from "@/lib/db/reader-factory";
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
  meetingReader?: PrismaClient;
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
  const limited = capacityPreview();
  const pool = new Pool({ connectionString, ...(limited ? poolLimits : {}) });
  if (limited) monitorPool(pool);
  if (sceHotfixLogin01TraceEnabled()) {
    pool.once("connect", () => {
      recordSceHotfixLogin01DbClientReadyMs(Date.now() - poolInitStartedMs);
    });
  }
  globalForPrisma.prismaPool = pool;
  if (limited) {
    // Start two of the eight bounded handshakes while Prisma initializes.
    // Release immediately. Never hold a connection across auth or user work.
    // Attach before either warm checkout. Later idle reconnects are not startup.
    performance.mark("sce-pool-start");
    pool.once("connect", () => { performance.mark("sce-pool-connected"); });
    const started = performance.now();
    for (let i = 0; i < 2; i++) {
      void pool.connect().then(client => {
        client.release();
        if (!i) console.info("[SCE-POOL-START]", { ms: Math.round(performance.now() - started) });
      }, () => console.warn("[SCE-POOL-START]", { failed: true }));
    }
  }
  return pool;
}

const previewReader = process.env.VERCEL_ENV === "preview" &&
  process.env.SCE_MEETING_READER === "1" && !!process.env.SCE_ISOLATED_PREVIEW_FINGERPRINT;
const delegates = new Set([
  "tenant", "user", "tenantMembership", "role", "permission", "userRole",
  "rolePermission", "userPermissionOverride", "person", "personAssignment",
  "orgUnit", "orgUnitMembership", "targetGroup", "meeting", "season",
]);
// Extended delegates are only available with the matching isolated QA schema.
if (previewReader && capacityPreview()) {
  for (const name of [
    "meetingAgendaItem", "meetingDecision", "meetingDecisionApprovalVote",
    "meetingProtocolApprovalVote", "meetingLifecycleEvent", "meetingAction", "meetingParticipant",
    "task", "taskAccessGrant", "taskAssignee",
  ]) delegates.add(name);
}
const reads = new Set(["findFirst", "findMany", "findUnique"]);

// Benchmark only. Pass the complete query through, including tenant and visibility
// filters. Mutations, transactions and all other delegates retain the full client.
function previewDelegate(model: string) {
  return new Proxy({}, {
    get(_, method) {
      const reader = (typeof method === "string" && reads.has(method)) ||
        (model === "userRole" && method === "count");
      const client = getPrismaClient(reader);
      const delegate = Reflect.get(client, model);
      const value = Reflect.get(delegate, method);
      return typeof value === "function" ? value.bind(delegate) : value;
    },
  });
}

function getPrismaClient(read = false): PrismaClient {
  const existing = read ? globalForPrisma.meetingReader : modulePrisma ?? globalForPrisma.prisma;
  if (existing) {
    return existing;
  }

  const started = process.env.VERCEL_ENV === "preview" ? performance.now() : null;
  const pool = getPool();
  if (read === previewReader && capacityPreview()) performance.mark("sce-client-start");
  const Client = read ? Reader : PrismaClient;
  let client: PrismaClient = new Client({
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
    if (previewReader) console.info("[SCE-READER]", { read, compact: Client !== PrismaClient, clientMs });
    if (read === previewReader && capacityPreview()) performance.mark("sce-client-ready");
  }
  if (read) {
    globalForPrisma.meetingReader = client;
    return client;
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
    if (previewReader && typeof property === "string" && delegates.has(property)) {
      return previewDelegate(property);
    }
    const client = getPrismaClient(previewReader && property === "$queryRaw");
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

// Explicit opt-in for the projected module reads. Other queries may need relations
// absent from the compact client and must continue through the normal facade.
export function moduleReadClient() {
  return previewReader && capacityPreview() ? getPrismaClient(true) : prisma;
}

export function startPreviewPool() {
  if (capacityPreview() && !globalForPrisma.prismaPool) getPool();
}

// Start only the selected QA read engine, overlapping session decoding and the
// existing bounded handshakes. Normal authenticated reads still own error handling.
export function preparePreviewEngine() {
  if (!capacityPreview() || (previewReader ? globalForPrisma.meetingReader : globalForPrisma.prisma)) return;
  void getPrismaClient(previewReader).$connect().then(
    () => { performance.mark("sce-engine-ready"); },
    () => { console.warn("[SCE-DB] Preview engine startup failed"); },
  );
}
