import { expect, it, vi } from "vitest";

const fake = vi.hoisted(() => ({
  query: vi.fn(),
  pool: vi.fn(),
}));

vi.mock("pg", () => ({
  Pool: class {
    constructor() { fake.pool(); }
    query = fake.query;
    once = vi.fn();
  },
}));
vi.mock("@prisma/adapter-pg", () => ({ PrismaPg: class {} }));
vi.mock("@prisma/client", () => ({ PrismaClient: class { user = { findUnique: fake.query }; } }));

it("shares the lazy pool while running a fresh account lookup per user", async () => {
  vi.stubEnv("TEST_DATABASE_URL", "postgresql://localhost/sce_test");
  vi.stubGlobal("prisma", undefined);
  vi.stubGlobal("prismaPool", undefined);
  try {
    const { prisma } = await import("@/lib/db/prisma");
    expect(fake.pool).not.toHaveBeenCalled();
    fake.query.mockImplementation(async ({ where }: { where: { id: string } }) =>
      where.id === "missing" ? null : { isActive: where.id === "active", passwordChangedAt: null });
    const { applyTrustedJwtState } = await import("@/lib/auth/trusted-session-state");
    const read = (sub: string) => applyTrustedJwtState({
      token: { sub, authenticatedAt: Date.now(), actorUserId: "active" },
    }, prisma);
    expect(await Promise.all(["disabled", "missing", "disabled"].map(read))).toEqual([null, null, null]);
    expect(fake.query.mock.calls.map(([input]) => input.where.id)).toEqual(["disabled", "missing", "disabled"]);
    expect(fake.pool).toHaveBeenCalledTimes(1);
    expect(fake.query).toHaveBeenCalledTimes(3);
    fake.query.mockRejectedValueOnce(new Error("read failed"));
    await expect(read("active")).rejects.toThrow("read failed");
  } finally {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  }
});
