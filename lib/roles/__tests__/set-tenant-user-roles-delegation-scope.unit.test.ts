/**
 * Unit coverage for delegation call shape (no live DB).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const prismaMocks = vi.hoisted(() => ({
  tenantMembershipFindUnique: vi.fn(),
  roleFindMany: vi.fn(),
  owned: vi.fn(),
  assigned: vi.fn(),
  userRoleFindMany: vi.fn(),
  userRoleDelete: vi.fn(),
  userRoleCreate: vi.fn(),
  tenantFindUnique: vi.fn(),
  transaction: vi.fn(),
  candidates: vi.fn(),
}));

vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({
  readFreshRecordPermissions: vi.fn().mockResolvedValue({ platform: [], tenant: ["users.view", "users.manage_memberships", "roles.assign"] }),
}));

const delegationMock = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    tenantMembership: { findUnique: prismaMocks.tenantMembershipFindUnique },
    role: { findFirst: prismaMocks.owned, findMany: prismaMocks.roleFindMany },
    userRole: {
      findFirst: prismaMocks.assigned,
      findMany: prismaMocks.userRoleFindMany,
      delete: prismaMocks.userRoleDelete,
      create: prismaMocks.userRoleCreate,
    },
    tenant: { findUnique: prismaMocks.tenantFindUnique },
    $transaction: prismaMocks.transaction,
  },
}));

vi.mock("@/lib/roles/delegation", () => ({
  assertTenantDelegationAllowed: delegationMock,
}));

vi.mock("@/lib/audit/log-action", () => ({ requestAuditIdentity: async (input: unknown) => input, writeAuditRecord: vi.fn() }));

import { removeTenantRoleAssignment, setTenantUserRoles } from "@/lib/roles/mutations";

beforeEach(() => {
  vi.clearAllMocks();
  prismaMocks.tenantMembershipFindUnique.mockResolvedValue({ isActive: true });
  prismaMocks.roleFindMany.mockImplementation(
    async ({ where }: { where: { id: { in: string[] } } }) =>
      where.id.in.map((id) => ({
        id,
        name: id === "role-new" ? "Vorstandsmitglied" : "Existing",
        isSystem: false,
        isArchived: false,
      })),
  );
  prismaMocks.userRoleFindMany.mockResolvedValue([
    {
      id: "ur-1",
      roleId: "role-existing",
      role: { id: "role-existing", key: "existing", name: "Existing" },
    },
  ]);
  prismaMocks.tenantFindUnique.mockResolvedValue({ key: "tenant-key" });
  prismaMocks.userRoleDelete.mockResolvedValue({});
  prismaMocks.userRoleCreate.mockResolvedValue({});
  prismaMocks.transaction.mockImplementation(async (run) => run({
    tenantMembership: { findUnique: prismaMocks.tenantMembershipFindUnique },
    role: { findMany: prismaMocks.roleFindMany },
    tenant: { findUniqueOrThrow: prismaMocks.tenantFindUnique },
    userRole: { findMany: prismaMocks.candidates, delete: prismaMocks.userRoleDelete, create: prismaMocks.userRoleCreate },
  }));
  delegationMock.mockResolvedValue(undefined);
});

describe("setTenantUserRoles — delegation unit", () => {
  it("calls assertTenantDelegationAllowed only for newly added role ids", async () => {
    await setTenantUserRoles({
      tenantId: "tenant-a",
      userId: "user-target",
      roleIds: ["role-existing", "role-new"],
      actorUserId: "actor-a",
    });

    expect(delegationMock).toHaveBeenCalledTimes(1);
    expect(delegationMock).toHaveBeenCalledWith({
      tenantId: "tenant-a",
      actorUserId: "actor-a",
      roleIds: ["role-new"],
    });
  });

  it("skips delegation when the selection matches existing assignments", async () => {
    await setTenantUserRoles({
      tenantId: "tenant-a",
      userId: "user-target",
      roleIds: ["role-existing"],
      actorUserId: "actor-a",
    });

    expect(delegationMock).not.toHaveBeenCalled();
    expect(prismaMocks.transaction).not.toHaveBeenCalled();
  });

  it("delegates each batch of newly added roles in one assertTenantDelegationAllowed call", async () => {
    prismaMocks.roleFindMany.mockImplementation(
      async ({ where }: { where: { id: { in: string[] } } }) =>
        where.id.in.map((id) => ({
          id,
          name: id,
          isSystem: false,
          isArchived: false,
        })),
    );

    await setTenantUserRoles({
      tenantId: "tenant-a",
      userId: "user-target",
      roleIds: ["role-existing", "role-new-a", "role-new-b"],
      actorUserId: "actor-a",
    });

    expect(delegationMock).toHaveBeenCalledTimes(1);
    expect(delegationMock).toHaveBeenCalledWith({
      tenantId: "tenant-a",
      actorUserId: "actor-a",
      roleIds: ["role-new-a", "role-new-b"],
    });
  });

  it("does not re-delegate when only removing roles", async () => {
    await setTenantUserRoles({
      tenantId: "tenant-a",
      userId: "user-target",
      roleIds: [],
      actorUserId: "actor-a",
    });

    expect(delegationMock).not.toHaveBeenCalled();
    expect(prismaMocks.transaction).toHaveBeenCalled();
  });
});
it.each([0, 1])("requires another active tenant-wide admin inside the write transaction (%i remaining)", async remaining => {
  prismaMocks.userRoleFindMany.mockResolvedValue([{
    id: "assignment", roleId: "admin", role: { id: "admin", key: "club_admin__tenant-key", name: "Admin" },
  }]);
  prismaMocks.candidates.mockResolvedValue(remaining ? [{ userId: "survivor" }] : []);
  const change = setTenantUserRoles({
    tenantId: "tenant-a", userId: "target", roleIds: [], actorUserId: "actor-a",
  });
  if (remaining) await change;
  else await expect(change).rejects.toThrow(/letzte aktive/);
  expect(prismaMocks.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
  expect(prismaMocks.candidates).toHaveBeenCalledWith({ select: { userId: true }, where: {
    tenantId: "tenant-a", role: { tenantId: "tenant-a", key: "club_admin__tenant-key", scope: "TENANT", isSystem: true, isArchived: false, isTemplate: false },
    orgUnitId: null, scopeMode: null, userId: { not: "target" },
    user: { isActive: true, tenantMemberships: { some: { tenantId: "tenant-a", isActive: true } } },
  } });
  expect(prismaMocks.userRoleDelete).toHaveBeenCalledTimes(remaining);
});

it.each([0, 1])("protects the single-assignment removal path (%i remaining)", async remaining => {
  prismaMocks.owned.mockResolvedValue({ id: "admin", key: "club_admin__tenant-key", isSystem: true, tenantId: "tenant-a", name: "Admin" });
  prismaMocks.assigned.mockResolvedValue({ id: "assignment", tenantId: "tenant-a" });
  prismaMocks.candidates.mockResolvedValue(remaining ? [{ userId: "survivor" }] : []);
  const change = removeTenantRoleAssignment({
    tenantId: "tenant-a", roleId: "admin", userId: "target", actorUserId: "actor-a",
  });
  if (remaining) await expect(change).resolves.toEqual({ removed: true });
  else await expect(change).rejects.toThrow(/letzte aktive/);
  expect(prismaMocks.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
  expect(prismaMocks.userRoleDelete).toHaveBeenCalledTimes(remaining);
});
