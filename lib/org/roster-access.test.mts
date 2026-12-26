import { beforeEach, expect, test, vi } from "vitest";

const f = vi.hoisted(() => ({
  tenant: vi.fn(), session: vi.fn(), effective: vi.fn(), user: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: { user: { findFirst: f.user } } }));
vi.mock("@/lib/auth/get-request-auth-session", () => ({ getRequestAuthSession: f.session }));
vi.mock("@/lib/permissions/request-effective-permissions", () => ({ getRequestEffectivePermissions: f.effective }));
vi.mock("@/lib/tenants/active-tenant", () => ({ requireActiveTenantId: f.tenant }));

import { rosterActor } from "./roster-access";

beforeEach(() => {
  vi.resetAllMocks();
  f.tenant.mockResolvedValue("club");
  f.session.mockResolvedValue({ user: { id: "member" } });
  f.effective.mockResolvedValue({ tenant: ["org.view", "teams.view", "people.view"] });
  f.user.mockResolvedValue({ id: "member" });
});

test("requires effective permissions and fresh tenant-wide grants and membership", async () => {
  expect(await rosterActor("club")).toBe("member");
  const where = f.user.mock.calls[0][0].where;
  expect(where).toMatchObject({
    id: "member", isActive: true,
    tenantMemberships: { some: { tenantId: "club", isActive: true, tenant: { status: "ACTIVE" } } },
    userPermissionOverrides: { none: { tenantId: "club", effect: "DENY" } },
  });
  expect(where.AND).toHaveLength(3);
  expect(where.AND.every((entry: { userRoles: { some: { orgUnitId: string | null; scopeMode: string | null } } }) =>
    entry.userRoles.some.orgUnitId === null && entry.userRoles.some.scopeMode === null)).toBe(true);
  expect(await rosterActor("club", true)).toBeNull();
  f.effective.mockResolvedValue({ tenant: ["org.view", "teams.view", "people.view", "teams.manage"] });
  expect(await rosterActor("club", true)).toBe("member");
  expect(f.user.mock.lastCall?.[0].where.AND).toHaveLength(4);
  f.user.mockResolvedValue(null);
  expect(await rosterActor("club", true)).toBeNull();
});

test("rejects another tenant and switched or impersonated sessions before reading roster access", async () => {
  expect(await rosterActor("other")).toBeNull();
  f.session.mockResolvedValue({ user: { id: "member", effectiveUserId: "other" } });
  expect(await rosterActor("club")).toBeNull();
  f.session.mockResolvedValue({ user: { id: "member", isImpersonating: true } });
  expect(await rosterActor("club")).toBeNull();
  expect(f.effective).not.toHaveBeenCalled();
  expect(f.user).not.toHaveBeenCalled();
});
