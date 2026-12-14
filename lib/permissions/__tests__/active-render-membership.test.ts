import { expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { getActiveRenderMembership } from "../active-render-membership";
import { createEffectivePermissionResolver } from "../services/effective-permission-resolver";

vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  cache: (read: (...args: unknown[]) => unknown) => {
    const byClient = new Map<unknown, Map<string, unknown>>();
    return (client: unknown, ...args: unknown[]) => {
      let cache = byClient.get(client);
      if (!cache) byClient.set(client, cache = new Map());
      const key = JSON.stringify(args);
      if (!cache.has(key)) cache.set(key, read(client, ...args));
      return cache.get(key);
    };
  },
}));

it("shares live membership with the request resolver while keeping the database, user and tenant isolated", async () => {
  const findFirst = vi.fn().mockResolvedValue(null);
  const db = {
    tenantMembership: { findFirst },
    userRole: { findMany: vi.fn().mockResolvedValue([]) },
    userPermissionOverride: { findMany: vi.fn().mockResolvedValue([
      { effect: "ALLOW", permission: { key: "meetings.view", grantableByAdmin: true, scope: "TENANT" } },
    ]) },
  } as unknown as PrismaClient;
  const resolver = createEffectivePermissionResolver(db, { requestScoped: true });
  const [row, denied] = await Promise.all([
    getActiveRenderMembership(db, "u", "a"),
    resolver.getEffectivePermissions({ userId: "u", tenantId: "a" }),
  ]);
  expect(row).toBeNull();
  expect(denied.tenant).toEqual([]);
  expect(findFirst).toHaveBeenCalledTimes(1);
  expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({
    where: { userId: "u", tenantId: "a", isActive: true, user: { isActive: true }, tenant: { status: "ACTIVE" } },
  }));
  await Promise.all([
    getActiveRenderMembership(db, "other", "a"),
    getActiveRenderMembership(db, "u", "b"),
    getActiveRenderMembership({ ...db } as PrismaClient, "u", "a"),
    getActiveRenderMembership(db, "", "a"),
  ]);
  expect(findFirst).toHaveBeenCalledTimes(4);
});

it("binds both identifiers and preserves the active tenant gate on isolated Preview", async () => {
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("SCE_SESSION_TRIAL", "1");
  try {
    const query = vi.fn().mockResolvedValueOnce([{ id: "m", key: "club" }])
      .mockResolvedValueOnce([]).mockRejectedValueOnce(new Error("offline"));
    const db = { $queryRaw: query } as unknown as PrismaClient;
    expect(await getActiveRenderMembership(db, "a", "t")).toEqual({ id: "m", tenant: { key: "club" } });
    expect(await getActiveRenderMembership(db, "b", "t")).toBeNull();
    await expect(getActiveRenderMembership(db, "a", "other")).rejects.toThrow("offline");
    expect(query.mock.calls.map(args => args.slice(1))).toEqual([["a", "t"], ["b", "t"], ["a", "other"]]);
    expect(query.mock.calls[0][0].join("?")).toContain("m.\"isActive\" AND u.\"isActive\" AND t.status = 'ACTIVE'");
  } finally {
    vi.unstubAllEnvs();
  }
});
