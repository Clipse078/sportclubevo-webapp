import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), tenant: vi.fn(), membership: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/auth", () => ({ auth: mocks.auth }));
vi.mock("@/lib/server/request-cache", () => ({ getCurrentTenantContextByIdCached: mocks.tenant }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { tenantMembership: { findFirst: mocks.membership } } }));

import { getNotificationRecipientContext } from "../server-context";

describe("notification identity on first load", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.tenant.mockImplementation(async (id: string) => ({ id }));
    mocks.membership.mockImplementation(async ({where})=>({id:where.id}));
  });

  it("resolves the active tenant and effective user from one authenticated session", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "recipient", actorUserId: "admin", activeTenantId: "a", activeMembershipId: "m-a" } });
    expect(await getNotificationRecipientContext()).toEqual({ tenantId: "a", userId: "recipient" });
    expect(mocks.auth).toHaveBeenCalledTimes(1);
    expect(mocks.tenant).not.toHaveBeenCalled();
    expect(mocks.membership).toHaveBeenCalledExactlyOnceWith({where:{
      id:"m-a",tenantId:"a",userId:"recipient",isActive:true,user:{isActive:true},tenant:{status:"ACTIVE"},
    },select:{id:true}});
  });

  it.each([null, { user: { id: "u" } }, { user: { activeTenantId: "a", activeMembershipId: "m-a" } }, {user:{id:"u",activeTenantId:"a"}}])(
    "does not query a tenant for a missing identity or active membership",
    async session => {
      mocks.auth.mockResolvedValue(session);
      expect(await getNotificationRecipientContext()).toBeNull();
      expect(mocks.tenant).not.toHaveBeenCalled();
      expect(mocks.membership).not.toHaveBeenCalled();
    },
  );

  it("rejects revoked and mismatched memberships immediately despite stale authenticated session", async () => {
    mocks.auth.mockResolvedValue({ user: { id: "u", activeTenantId: "a", activeMembershipId: "m-a" } });
    mocks.membership.mockResolvedValueOnce(null).mockResolvedValueOnce({id:"m-b"});
    expect(await getNotificationRecipientContext()).toBeNull();
    expect(await getNotificationRecipientContext()).toBeNull();
  });

  it("never shares identities across concurrent requests", async () => {
    mocks.auth.mockResolvedValueOnce({ user: { id: "u1", activeTenantId: "a", activeMembershipId: "m-a" } })
      .mockResolvedValueOnce({ user: { id: "u2", activeTenantId: "b", activeMembershipId:"m-b" } });
    const results = await Promise.all([getNotificationRecipientContext(), getNotificationRecipientContext()]);
    expect(results).toEqual([{ tenantId: "a", userId: "u1" }, { tenantId: "b", userId: "u2" }]);
    expect(mocks.auth).toHaveBeenCalledTimes(2);
  });
});
