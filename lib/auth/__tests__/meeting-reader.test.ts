import { afterEach, expect, it, vi } from "vitest";

const spies = vi.hoisted(() => ({
  checkout: vi.fn(), release: vi.fn(), history: vi.fn(), agenda: vi.fn(), early: vi.fn(), season: vi.fn(), participation: vi.fn(), count: vi.fn(), write: vi.fn(), ordinary: vi.fn(), pool: vi.fn(),
}));
vi.mock("pg", () => ({ Pool: class {
  constructor() { spies.pool(); }
  on = vi.fn();
  once = vi.fn();
  connect = async () => { spies.checkout(); return { release: spies.release }; };
} }));
vi.mock("@prisma/adapter-pg", () => ({ PrismaPg: class {} }));
vi.mock("@prisma/client", () => ({
  PrismaClient: class { $extends() { return this; } meetingAgendaItem = { create: spies.write, findMany: spies.ordinary }; userRole = { count: spies.ordinary, create: spies.write }; },
}));
vi.mock("@/lib/db/reader-factory", () => ({
  PrismaClient: class { $extends() { return this; } meetingLifecycleEvent = { findFirst: spies.history }; meetingAgendaItem = { findMany: spies.agenda }; $connect = async () => spies.early(); userRole = { count: spies.count }; season = { findFirst: spies.season }; $queryRaw = spies.participation; },
}));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetModules();
  vi.clearAllMocks();
});

it.each([
  ["preview", "1", "synthetic", true],
  ["production", "1", "synthetic", false],
  ["preview", "", "synthetic", false],
  ["preview", "1", "", false],
] as const)("gates role count routing for %s / %s / %s", async (environment, flag, fingerprint, compact) => {
  vi.stubEnv("VERCEL_ENV", environment);
  vi.stubEnv("SCE_MEETING_READER", flag);
  vi.stubEnv("SCE_ISOLATED_PREVIEW_FINGERPRINT", fingerprint);
  vi.stubEnv("TEST_DATABASE_URL", "postgresql://localhost/sce_test");
  for (const key of ["prisma", "prismaPool", "meetingReader"]) vi.stubGlobal(key, undefined);
  const { prisma } = await import("@/lib/db/prisma");
  const where = {
    tenantId: "tenant-a", userId: "actor-a",
    role: { key: "admin" },
    user: { tenantMemberships: { some: { tenantId: "tenant-a", isActive: true } } },
  };
  await prisma.userRole.count({ where });
  expect(compact ? spies.count : spies.ordinary).toHaveBeenCalledWith({ where });
  expect(compact ? spies.ordinary : spies.count).not.toHaveBeenCalled();
  if (compact) {
    await prisma.season.findFirst({ where: { isActive: true } });
    await prisma.$queryRaw`SELECT 1`;
    expect(spies.season).toHaveBeenCalledOnce();
    expect(spies.participation).toHaveBeenCalledOnce();
    expect(Reflect.get(globalThis, "prisma")).toBeUndefined();
  }
  expect(prisma.userRole.create).toBeDefined();
  expect(spies.pool).toHaveBeenCalledTimes(1);
});

it.each(["synthetic", "different"])("uses the extended reader only for matching isolated data (%s)", async fingerprint => {
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("SCE_MEETING_READER", "1");
  vi.stubEnv("SCE_CAPACITY_TRIAL", "1");
  vi.stubEnv("SCE_DATA_ENVIRONMENT", "PREVIEW");
  vi.stubEnv("SCE_ISOLATED_PREVIEW_FINGERPRINT", "synthetic");
  vi.stubEnv("SCE_DATA_DATABASE_FINGERPRINT", fingerprint);
  vi.stubEnv("TEST_DATABASE_URL", "postgresql://localhost/sce_test");
  for (const key of ["prisma", "prismaPool", "meetingReader"]) vi.stubGlobal(key, undefined);
  const { prisma, startPreviewPool, preparePreviewEngine } = await import("@/lib/db/prisma");
  startPreviewPool();
  preparePreviewEngine();
  startPreviewPool();
  preparePreviewEngine();
  const where = { meetingId: "test" };
  await prisma.meetingAgendaItem.findMany({ where });
  const compact = fingerprint === "synthetic";
  expect(spies.checkout).toHaveBeenCalledTimes(compact ? 1 : 0);
  // Pool monitoring resolves the checkout independently of the first query.
  await vi.waitFor(() => expect(spies.release).toHaveBeenCalledTimes(compact ? 1 : 0));
  expect(spies.early).toHaveBeenCalledTimes(compact ? 1 : 0);
  expect(compact ? spies.agenda : spies.ordinary).toHaveBeenCalledWith({ where });
  if (compact) {
    await prisma.meetingLifecycleEvent.findFirst({ where });
    expect(spies.history).toHaveBeenCalledWith({ where });
    expect(Reflect.get(globalThis, "prisma")).toBeUndefined();
  }
  expect(prisma.meetingAgendaItem.create).toBeDefined();
  expect(Reflect.get(globalThis, "prisma")).toBeDefined();
  expect(spies.pool).toHaveBeenCalledOnce();
});

it.each([
  ["preview", "fra1", "synthetic", "runtime", 1],
  ["production", "fra1", "synthetic", "runtime", 0],
  ["preview", "fra1", "other", "runtime", 0],
  ["preview", "iad1", "synthetic", "runtime", 0],
  ["preview", "fra1", "synthetic", "phase-production-build", 0],
] as const)("only overlaps the first live pool request in the isolated shell trial (%s %s %s %s)", async (env, region, fingerprint, phase, expected) => {
  vi.stubEnv("VERCEL_ENV", env);
  vi.stubEnv("VERCEL_REGION", region);
  vi.stubEnv("NEXT_PHASE", phase);
  vi.stubEnv("SCE_STREAM_SHELL_TRIAL", "1");
  vi.stubEnv("SCE_CAPACITY_TRIAL", "0");
  vi.stubEnv("SCE_DATA_ENVIRONMENT", "PREVIEW");
  vi.stubEnv("SCE_ISOLATED_PREVIEW_FINGERPRINT", "synthetic");
  vi.stubEnv("SCE_DATA_DATABASE_FINGERPRINT", fingerprint);
  vi.stubEnv("TEST_DATABASE_URL", "postgresql://localhost/sce_test");
  vi.stubGlobal("prismaPool", undefined);
  const { getPool, startPreviewPool } = await import("@/lib/db/runtime-pool");
  startPreviewPool();
  expect(spies.pool).not.toHaveBeenCalled();
  expect(getPool()).toBe(getPool());
  expect(spies.pool).toHaveBeenCalledOnce();
  expect(spies.checkout).toHaveBeenCalledTimes(expected);
  await Promise.resolve();
  expect(spies.release).toHaveBeenCalledTimes(expected);
});
