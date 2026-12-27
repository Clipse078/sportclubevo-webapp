import { beforeEach, expect, it, vi } from "vitest";
import { assignScopedRoleToUser } from "../scoped-mutations";
import { activeRootedOrgUnitWhere } from "@/lib/org/active-unit-tree";

const f = vi.hoisted(() => ({
  role: vi.fn(), unit: vi.fn(), member: vi.fn(), existing: vi.fn(), create: vi.fn(), audit: vi.fn(), rights: vi.fn(), transaction: vi.fn(),
}));
import { prisma } from "@/lib/db/prisma";
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  $transaction: f.transaction,
  role: { findFirst: f.role }, tenant: { findUnique: async () => ({ key: "club" }) },
  orgUnit: { findFirst: f.unit }, tenantMembership: { findUnique: f.member },
  userRole: { findFirst: f.existing, create: f.create },
} }));
vi.mock("@/lib/audit/log-action", () => ({ requestAuditIdentity: async (input: unknown) => input, writeAuditRecord: f.audit }));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({ readFreshRecordPermissions: f.rights }));

const input = { tenantId: "club", userId: "person", actorUserId: "admin", roleId: "coach", orgUnitId: "F2" };
beforeEach(() => {
  vi.resetAllMocks();
  f.transaction.mockImplementation(async (fn: (client: unknown) => Promise<unknown>) => fn(prisma));
  f.rights.mockResolvedValue({ tenant: ["org.manage"], platform: [] });
  f.role.mockResolvedValue({ id: "coach", key: "coach" });
  f.unit.mockResolvedValue({ id: "F2", name: "F2" });
  f.member.mockResolvedValue({ id: "membership" });
  f.create.mockResolvedValue({ id: "new" });
});

it("only assigns non-template roles to active members and active units", async () => {
  await expect(assignScopedRoleToUser(input)).resolves.toEqual({ assigned: true, userRoleId: "new" });
  expect(f.role.mock.calls[0][0].where).toMatchObject({ tenantId: "club", scope: "TENANT", isTemplate: false });
  expect(f.unit.mock.calls[0][0].where).toEqual({ id: "F2", ...activeRootedOrgUnitWhere("club") });
  expect(f.member.mock.calls[0][0].where).toEqual({
    tenantId_userId: { tenantId: "club", userId: "person" }, isActive: true,
    user: { isActive: true }, tenant: { status: "ACTIVE" },
  });
  expect(f.create.mock.calls[0][0].data.scopeMode).toBe("THIS_ORG_UNIT");
  expect(f.audit).toHaveBeenCalledTimes(1);
});

it.each(["role", "unit", "member"] as const)("rejects an ineligible %s", async key => {
  f[key].mockResolvedValue(null);
  await expect(assignScopedRoleToUser(input)).rejects.toThrow();
  expect(f.create).not.toHaveBeenCalled();
  expect(f.audit).not.toHaveBeenCalled();
});

it("accepts an exact repeat but reports a conflicting scope without changing it", async () => {
  f.existing.mockResolvedValue({ id: "current", scopeMode: "THIS_ORG_UNIT_AND_DESCENDANTS" });
  await expect(assignScopedRoleToUser(input)).rejects.toThrow(/anderen Geltungsbereich/);
  await expect(assignScopedRoleToUser({ ...input, scopeMode: "THIS_ORG_UNIT_AND_DESCENDANTS" }))
    .resolves.toEqual({ assigned: false, userRoleId: "current" });
  expect(f.create).not.toHaveBeenCalled();
  expect(f.audit).not.toHaveBeenCalled();
});

it("checks live authority and delegation inside the serializable write", async () => {
  await expect(assignScopedRoleToUser(input)).resolves.toMatchObject({ assigned: true });
  expect(f.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
  expect(f.rights).toHaveBeenCalledWith(prisma, {
    tenantId: "club", tenantKey: "club", userId: "admin",
  });
  expect(f.role.mock.calls[1][0].where).toMatchObject({
    tenantId: "club", isTemplate: false, isArchived: false,
    rolePermissions: { every: { permission: {
      scope: "TENANT", grantableByAdmin: true, key: { in: ["org.manage"] },
    } } },
  });
});

it.each([null, { tenant: [], platform: [] }])("rejects missing or revoked editor authority (%j)", async rights => {
  f.rights.mockResolvedValue(rights);
  await expect(assignScopedRoleToUser(input)).rejects.toMatchObject({ status: 403 });
  expect(f.role).not.toHaveBeenCalled();
  expect(f.create).not.toHaveBeenCalled();
  expect(f.audit).not.toHaveBeenCalled();
});

it.each(["user-admin", "invitation"] as const)("does not substitute organisation rights in %s", async source => {
  await expect(assignScopedRoleToUser({ ...input, source })).rejects.toMatchObject({ status: 403 });
  expect(f.create).not.toHaveBeenCalled();
  expect(f.audit).not.toHaveBeenCalled();
});

it("permits the original invitation gate, but not a stronger role", async () => {
  f.rights.mockResolvedValue({ tenant: ["users.invite"], platform: [] });
  f.role.mockResolvedValueOnce({ id: "coach", key: "coach" }).mockResolvedValueOnce(null);
  await expect(assignScopedRoleToUser({ ...input, source: "invitation" })).rejects.toMatchObject({ status: 403 });
  expect(f.create).not.toHaveBeenCalled();
  expect(f.audit).not.toHaveBeenCalled();
});
