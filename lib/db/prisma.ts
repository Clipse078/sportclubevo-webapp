import { capacityPreview, startupTimingPreview } from "./preview-capacity";
import { omittedRelations } from "@/lib/db/reader-exclusions";
import { needsFullReader, workspaceReaderTrial } from "./workspace-reader-trial";
import { PrismaClient as Reader } from "@/lib/db/reader-factory";
﻿import { PrismaPg } from "@/lib/db/driver";
import { PrismaClient, type Prisma } from "@prisma/client";
import { getPool } from "./runtime-pool";
import {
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
  meetingReader?: PrismaClient;
};
let modulePrisma: PrismaClient | undefined;

const workspaceReader = omittedRelations && process.env.VERCEL_REGION === "fra1" && workspaceReaderTrial(process.env)
  ? omittedRelations : null;
const previewReader = !!workspaceReader || process.env.VERCEL_ENV === "preview" &&
  process.env.SCE_MEETING_READER === "1" && !!process.env.SCE_ISOLATED_PREVIEW_FINGERPRINT;
const delegates = new Set([
  "tenant", "user", "tenantMembership", "role", "permission", "userRole",
  "rolePermission", "userPermissionOverride", "person", "personAssignment",
  "orgUnit", "orgUnitMembership", "targetGroup", "meeting", "season",
]);
if (workspaceReader) {
  for (const name of [
    "target", "targetMetric", "initiativeTargetLink", "initiative", "task", "clubStrategy",
    "clubStrategyFocusTarget", "developmentSprint", "developmentPlannedSprintRank",
  ]) delegates.add(name);
}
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
      if (workspaceReader && reader) {
        return (...args: unknown[]) => {
          const client = getPrismaClient(!needsFullReader(args, workspaceReader));
          const delegate = Reflect.get(client, model);
          return Reflect.apply(Reflect.get(delegate, method), delegate, args);
        };
      }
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
  if (read === previewReader && startupTimingPreview()) performance.mark("sce-client-start");
  const Client = read ? Reader : PrismaClient;
  // The chosen runtime constructor shares the canonical generated client type.
  // Explicit options avoid expanding the massive inferred delegate type when
  // assigning to PrismaClient (TS2589 in the full source diagnostics).
  let client: PrismaClient = new Client<Prisma.PrismaClientOptions>({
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
    if (read === previewReader && startupTimingPreview()) performance.mark("sce-client-ready");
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

export { startPreviewPool } from "./runtime-pool";

// Start only the selected QA read engine, overlapping session decoding and the
// existing bounded handshake. Normal authenticated reads still own error handling.
export function preparePreviewEngine() {
  if (!capacityPreview() || (previewReader ? globalForPrisma.meetingReader : globalForPrisma.prisma)) return;
  void getPrismaClient(previewReader).$connect().then(
    () => { performance.mark("sce-engine-ready"); },
    () => { console.warn("[SCE-DB] Preview engine startup failed"); },
  );
}
