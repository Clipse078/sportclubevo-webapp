import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), tenant: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/server/request-cache", () => ({ getCurrentTenantContextByIdCached: mocks.tenant }));
vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));

import { getNotificationRecipientContext } from "../server-context";

describe("notification identity on first load", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.tenant.mockImplementation(async (id: string) => ({ id }));
  });

  it("resolves the active tenant and effective user from one authenticated session", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "recipient", actorUserId: "admin", activeTenantId: "a" } });
    expect(await getNotificationRecipientContext()).toEqual({ tenantId: "a", userId: "recipient" });
    expect(mocks.auth).toHaveBeenCalledTimes(1);
    expect(mocks.tenant).toHaveBeenCalledExactlyOnceWith("a");
  });

  it.each([null, { user: { id: "u" } }, { user: { activeTenantId: "a" } }])(
    "does not query a tenant for a missing identity or active membership",
    async session => {
      mocks.auth.mockResolvedValue(session);
      expect(await getNotificationRecipientContext()).toBeNull();
      expect(mocks.tenant).not.toHaveBeenCalled();
    },
  );

  it("rejects missing, inactive and mismatched tenant lookups", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "u", activeTenantId: "a" } });
    mocks.tenant.mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "b" });
    expect(await getNotificationRecipientContext()).toBeNull();
    expect(await getNotificationRecipientContext()).toBeNull();
  });

  it("never shares identities across concurrent requests", async () => {
    mocks.auth.mockResolvedValueOnce({ user: { id: "u1", activeTenantId: "a" } })
      .mockResolvedValueOnce({ user: { id: "u2", activeTenantId: "b" } });
    const results = await Promise.all([getNotificationRecipientContext(), getNotificationRecipientContext()]);
    expect(results).toEqual([{ tenantId: "a", userId: "u1" }, { tenantId: "b", userId: "u2" }]);
    expect(mocks.auth).toHaveBeenCalledTimes(2);
  });
});
