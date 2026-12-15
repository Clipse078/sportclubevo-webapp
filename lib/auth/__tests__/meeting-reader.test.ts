import { afterEach, expect, it, vi } from "vitest";

const spies = vi.hoisted(() => ({
  season: vi.fn(), participation: vi.fn(), count: vi.fn(), write: vi.fn(), ordinary: vi.fn(), pool: vi.fn(),
}));
vi.mock("pg", () => ({ Pool: class {
  constructor() { spies.pool(); }
  once = vi.fn();
} }));
vi.mock("@prisma/adapter-pg", () => ({ PrismaPg: class {} }));
vi.mock("@prisma/client", () => ({
  PrismaClient: class { $extends() { return this; } userRole = { count: spies.ordinary, create: spies.write }; },
}));
vi.mock("@/lib/db/reader-factory", () => ({
  PrismaClient: class { $extends() { return this; } userRole = { count: spies.count }; season = { findFirst: spies.season }; $queryRaw = spies.participation; },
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
