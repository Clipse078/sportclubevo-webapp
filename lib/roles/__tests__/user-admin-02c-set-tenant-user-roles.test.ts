/**
 * USER-ADMIN-02C — setTenantUserRoles integration tests (lib/roles/mutations.ts)
 *
 * Requires disposable local PostgreSQL (TEST_DATABASE_URL). Each test creates its
 * own randomly-suffixed fixtures and tears them down in afterAll.
 *
 * Covers:
 *   SR-01  getTenantRolesOverview scope: active + archived for this tenant only
 *   SR-02  Assigns a tenant role to a user with active membership
 *   SR-03  Removes a tenant role from a user
 *   SR-04  Cross-tenant role ID is rejected (RoleNotFoundError)
 *   SR-05  PLATFORM-scoped role ID is rejected (RoleNotFoundError)
 *   SR-06  Cross-tenant user (no TenantMembership) is rejected (RoleUserNotFoundError)
 *   SR-07  Role can be ASSIGNED to inactive membership (no InactiveMembershipError)
 *   SR-08  Role can be REMOVED from inactive membership
 *   SR-09  Inactive membership remains inactive after role assignment
 *   SR-10  Inactive membership remains inactive after role removal
 *   SR-11  Last canonical Club Admin cannot be removed (LastRequiredAdminError)
 *   SR-12  Club Admin can be removed when another active Club Admin exists
 *   SR-13  Last holder of a non-Club-Admin isSystem role CAN be removed
 *   SR-14  Self removing own last Club Admin role is blocked (no other active CA)
 *   SR-15  Other tenant's TENANT roles are untouched after sync
 *   SR-16  PLATFORM UserRole records are untouched after sync
 *   SR-17  TenantMembership.isActive unchanged after role assignment/removal
 *          with active membership
 *   SR-18  Duplicate role in roleIds is idempotent
 *   SR-19  Archived role in roleIds is rejected (ArchivedRoleError)
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  readOverrideReview, OverrideReviewConflict, syncUserPermissionOverrides, UserPermissionOverrideError,
} from "@/lib/admin/people-access/user-permission-overrides";
import { applyOnboardRoleAssignments } from "@/lib/users/mutations";
import { assignTenantRoleToUser, removeTenantRoleAssignment, setTenantUserRoles } from "@/lib/roles/mutations";
import { getTenantRolesOverview } from "@/lib/roles/tenant-queries";
import { getTenantClubAdminRoleKey } from "@/lib/roles/tenant-role-keys";
import {
  ArchivedRoleError,
  DelegationForbiddenError,
  LastRequiredAdminError,
  RoleNotFoundError,
  RoleUserNotFoundError,
  toRoleApiErrorResponse,
} from "@/lib/roles/errors";
import {
  assignUserRoleFixture,
  cleanupTestFixtures,
  createRoleEditorFixture,
  createTenantRoleFixture,
  createTestMembership,
  createTestTenant,
  createTestUser,
  ensurePermission,
  prisma,
} from "./test-helpers";

/** Creates the canonical Club Admin role for a tenant (matching getTenantClubAdminRoleKey). */
async function createClubAdminRole(tenantId: string, tenantKey: string) {
  return prisma.role.upsert({
    where: { key: getTenantClubAdminRoleKey(tenantKey) },
    create: {
      key: getTenantClubAdminRoleKey(tenantKey),
      name: "Club Admin",
      scope: "TENANT",
      tenantId,
      isSystem: true,
      isArchived: false,
    },
    update: {},
  });
}

describe("USER-ADMIN-02C — setTenantUserRoles (local PostgreSQL)", () => {
  let editorId: string;
  let tenantA: { id: string; key: string };
  let tenantB: { id: string; key: string };
  let platformRole: { id: string };

  const createdTenantIds: string[] = [];
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    tenantA = await createTestTenant("02c-a");
    tenantB = await createTestTenant("02c-b");
    createdTenantIds.push(tenantA.id, tenantB.id);
    editorId = await createRoleEditorFixture(tenantA.id);
    createdUserIds.push(editorId);

    platformRole = await prisma.role.create({
      data: {
        key: `platform-role-02c-${Date.now()}`,
        name: "Platform Test Role 02C",
        scope: "PLATFORM",
        isSystem: false,
        isArchived: false,
      },
    });
  });

  afterAll(async () => {
    await prisma.role.deleteMany({ where: { id: platformRole.id } });
    await cleanupTestFixtures({ tenantIds: createdTenantIds, userIds: createdUserIds });
    await prisma.$disconnect();
  });

  it("SR-01: getTenantRolesOverview returns all TENANT roles (active + archived) for this tenant only", async () => {
    const roleA = await createTenantRoleFixture({ tenantId: tenantA.id, name: "SR01 Role A" });
    const archivedA = await createTenantRoleFixture({
      tenantId: tenantA.id,
      name: "SR01 Archived",
      isArchived: true,
    });
    const roleB = await createTenantRoleFixture({ tenantId: tenantB.id, name: "SR01 Role B" });

    const overview = await getTenantRolesOverview(tenantA.id);
    const ids = overview.map((r) => r.id);

    expect(ids).toContain(roleA.id);
    expect(ids).toContain(archivedA.id);
    expect(ids).not.toContain(roleB.id);
    expect(ids).not.toContain(platformRole.id);
    const archivedRow = overview.find((r) => r.id === archivedA.id);
    expect(archivedRow?.isArchived).toBe(true);
  });

  it("SR-02: assigns a tenant role to a user with active membership", async () => {
    const user = await createTestUser("sr02");
    createdUserIds.push(user.id);
    await createTestMembership(tenantA.id, user.id, true);
    const role = await createTenantRoleFixture({ tenantId: tenantA.id, name: "SR02 Role" });

    const result = await setTenantUserRoles({
      tenantId: tenantA.id,
      userId: user.id,
      roleIds: [role.id],
      actorUserId: editorId,
    });

    expect(result.assigned).toEqual([role.name]);
    expect(result.removed).toEqual([]);

    const ur = await prisma.userRole.findFirst({
      where: { userId: user.id, roleId: role.id, orgUnitId: null },
    });
    expect(ur).not.toBeNull();
    expect(ur?.tenantId).toBe(tenantA.id);
  });

  it("SR-03: removes a tenant role from a user", async () => {
    const user = await createTestUser("sr03");
    createdUserIds.push(user.id);
    await createTestMembership(tenantA.id, user.id, true);
    const roleToKeep = await createTenantRoleFixture({ tenantId: tenantA.id, name: "SR03 Keep" });
    const roleToRemove = await createTenantRoleFixture({ tenantId: tenantA.id, name: "SR03 Remove" });
    await assignUserRoleFixture({ userId: user.id, roleId: roleToKeep.id, tenantId: tenantA.id });
    await assignUserRoleFixture({ userId: user.id, roleId: roleToRemove.id, tenantId: tenantA.id });

    const result = await setTenantUserRoles({
      tenantId: tenantA.id,
      userId: user.id,
      roleIds: [roleToKeep.id],
      actorUserId: editorId,
    });

    expect(result.removed).toEqual([roleToRemove.name]);
    expect(result.assigned).toEqual([]);

    const removed = await prisma.userRole.findFirst({
      where: { userId: user.id, roleId: roleToRemove.id, orgUnitId: null },
    });
    expect(removed).toBeNull();

    const kept = await prisma.userRole.findFirst({
      where: { userId: user.id, roleId: roleToKeep.id, orgUnitId: null },
    });
    expect(kept).not.toBeNull();
  });

  it("SR-04: cross-tenant role ID is rejected with RoleNotFoundError", async () => {
    const user = await createTestUser("sr04");
    createdUserIds.push(user.id);
    await createTestMembership(tenantA.id, user.id, true);
    const roleTenantB = await createTenantRoleFixture({ tenantId: tenantB.id, name: "SR04 TenantB Role" });

    await expect(
      setTenantUserRoles({
        tenantId: tenantA.id,
        userId: user.id,
        roleIds: [roleTenantB.id],
        actorUserId: editorId,
      }),
    ).rejects.toBeInstanceOf(RoleNotFoundError);
  });

  it("SR-05: PLATFORM-scoped role ID is rejected with RoleNotFoundError", async () => {
    const user = await createTestUser("sr05");
    createdUserIds.push(user.id);
    await createTestMembership(tenantA.id, user.id, true);

    await expect(
      setTenantUserRoles({
        tenantId: tenantA.id,
        userId: user.id,
        roleIds: [platformRole.id],
        actorUserId: editorId,
      }),
    ).rejects.toBeInstanceOf(RoleNotFoundError);
  });

  it("SR-06: user with no TenantMembership in this tenant is rejected", async () => {
    const user = await createTestUser("sr06");
    createdUserIds.push(user.id);
    const role = await createTenantRoleFixture({ tenantId: tenantA.id, name: "SR06 Role" });

    await expect(
      setTenantUserRoles({
        tenantId: tenantA.id,
        userId: user.id,
        roleIds: [role.id],
        actorUserId: editorId,
      }),
    ).rejects.toBeInstanceOf(RoleUserNotFoundError);
  });

  // ── Correction 2: inactive membership allows role changes ─────────────────

  it("SR-07: role can be ASSIGNED to a user with inactive membership", async () => {
    const user = await createTestUser("sr07");
    createdUserIds.push(user.id);
    await createTestMembership(tenantA.id, user.id, false); // inactive
    const role = await createTenantRoleFixture({ tenantId: tenantA.id, name: "SR07 Role" });

    const result = await setTenantUserRoles({
      tenantId: tenantA.id,
      userId: user.id,
      roleIds: [role.id],
      actorUserId: editorId,
    });

    expect(result.assigned).toEqual([role.name]);
    const ur = await prisma.userRole.findFirst({
      where: { userId: user.id, roleId: role.id, orgUnitId: null },
    });
    expect(ur).not.toBeNull();
  });

  it("SR-08: role can be REMOVED from a user with inactive membership", async () => {
    const user = await createTestUser("sr08");
    createdUserIds.push(user.id);
    await createTestMembership(tenantA.id, user.id, false); // inactive
    const role = await createTenantRoleFixture({ tenantId: tenantA.id, name: "SR08 Role" });
    await assignUserRoleFixture({ userId: user.id, roleId: role.id, tenantId: tenantA.id });

    const result = await setTenantUserRoles({
      tenantId: tenantA.id,
      userId: user.id,
      roleIds: [],
      actorUserId: editorId,
    });

    expect(result.removed).toEqual([role.name]);
    const ur = await prisma.userRole.findFirst({
      where: { userId: user.id, roleId: role.id, orgUnitId: null },
    });
    expect(ur).toBeNull();
  });

  it("SR-09: inactive membership remains inactive after role assignment", async () => {
    const user = await createTestUser("sr09");
    createdUserIds.push(user.id);
    await createTestMembership(tenantA.id, user.id, false);
    const role = await createTenantRoleFixture({ tenantId: tenantA.id, name: "SR09 Role" });

    await setTenantUserRoles({
      tenantId: tenantA.id,
      userId: user.id,
      roleIds: [role.id],
      actorUserId: editorId,
    });

    const mem = await prisma.tenantMembership.findUnique({
      where: { tenantId_userId: { tenantId: tenantA.id, userId: user.id } },
      select: { isActive: true },
    });
    expect(mem?.isActive).toBe(false);
  });

  it("SR-10: inactive membership remains inactive after role removal", async () => {
    const user = await createTestUser("sr10");
    createdUserIds.push(user.id);
    await createTestMembership(tenantA.id, user.id, false);
    const role = await createTenantRoleFixture({ tenantId: tenantA.id, name: "SR10 Role" });
    await assignUserRoleFixture({ userId: user.id, roleId: role.id, tenantId: tenantA.id });

    await setTenantUserRoles({
      tenantId: tenantA.id,
      userId: user.id,
      roleIds: [],
      actorUserId: editorId,
    });

    const mem = await prisma.tenantMembership.findUnique({
      where: { tenantId_userId: { tenantId: tenantA.id, userId: user.id } },
      select: { isActive: true },
    });
    expect(mem?.isActive).toBe(false);
  });

  // ── Correction 1: canonical Club Admin last-holder protection ─────────────
  // Each test uses its own tenant to avoid key-uniqueness collisions between
  // tests sharing the same canonical club_admin__<tenantKey> role.

  it("SR-11: removing the last active canonical Club Admin is blocked (LastRequiredAdminError)", async () => {
    const tenant = await createTestTenant("sr11ca");
    createdTenantIds.push(tenant.id);
    const localEditor = await createRoleEditorFixture(tenant.id);
    createdUserIds.push(localEditor);
    const user = await createTestUser("sr11");
    createdUserIds.push(user.id);
    await createTestMembership(tenant.id, user.id, true);
    const caRole = await createClubAdminRole(tenant.id, tenant.key);
    await assignUserRoleFixture({ userId: user.id, roleId: caRole.id, tenantId: tenant.id });

    await expect(
      setTenantUserRoles({
        tenantId: tenant.id,
        userId: user.id,
        roleIds: [],
        actorUserId: localEditor,
      }),
    ).rejects.toBeInstanceOf(LastRequiredAdminError);
  });

  it("SR-12: Club Admin can be removed when another active Club Admin exists", async () => {
    const tenant = await createTestTenant("sr12ca");
    createdTenantIds.push(tenant.id);
    const localEditor = await createRoleEditorFixture(tenant.id);
    createdUserIds.push(localEditor);
    const userA = await createTestUser("sr12a");
    const userB = await createTestUser("sr12b");
    createdUserIds.push(userA.id, userB.id);
    await createTestMembership(tenant.id, userA.id, true);
    await createTestMembership(tenant.id, userB.id, true);
    const caRole = await createClubAdminRole(tenant.id, tenant.key);
    await assignUserRoleFixture({ userId: userA.id, roleId: caRole.id, tenantId: tenant.id });
    await assignUserRoleFixture({ userId: userB.id, roleId: caRole.id, tenantId: tenant.id });

    // A second role label alone does not provide a recovery path.
    const change = { tenantId: tenant.id, userId: userA.id, roleIds: [], actorUserId: localEditor };
    await expect(setTenantUserRoles(change)).rejects.toBeInstanceOf(LastRequiredAdminError);
    for (const key of ["users.view", "users.manage_memberships"]) {
      const permission = await ensurePermission(key, { module: "USERS" });
      await prisma.rolePermission.create({ data: { roleId: caRole.id, permissionId: permission.id } });
    }
    const result = await setTenantUserRoles(change);
    const audit = await prisma.auditLog.findMany({
      where: { tenantId: tenant.id, entityId: `${userA.id}:${caRole.id}`, action: "USER_REMOVED" },
      select: { actorUserId: true },
    });
    expect(audit).toEqual([{ actorUserId: localEditor }]);
    expect(result.removed).toEqual(["Club Admin"]);
    const ur = await prisma.userRole.findFirst({
      where: { userId: userA.id, roleId: caRole.id, orgUnitId: null },
    });
    expect(ur).toBeNull();
  });

  it.each(["single", "sync"])("rechecks the editor before %s removal and leaves no partial audit", async path => {
    const tenantId = tenantA.id;
    const user = await createTestUser("remove-target");
    const member = await createTestUser("remove-member");
    const revoked = await createRoleEditorFixture(tenantId);
    const foreign = await createRoleEditorFixture(tenantB.id);
    createdUserIds.push(user.id, member.id, revoked, foreign);
    await createTestMembership(tenantId, user.id, true);
    await createTestMembership(tenantId, member.id, true);
    const role = await createTenantRoleFixture({ tenantId, name: "Removal " + path });
    await assignUserRoleFixture({ tenantId, userId: user.id, roleId: role.id });
    await prisma.tenantMembership.update({
      where: { tenantId_userId: { tenantId, userId: revoked } }, data: { isActive: false },
    });
    for (const actorUserId of [member.id, revoked, foreign]) {
      const input = { tenantId, userId: user.id, actorUserId };
      const change = path === "single"
        ? removeTenantRoleAssignment({ ...input, roleId: role.id })
        : setTenantUserRoles({ ...input, roleIds: [] });
      await expect(change).rejects.toBeInstanceOf(DelegationForbiddenError);
    }
    expect(await prisma.userRole.count({ where: { tenantId, userId: user.id, roleId: role.id } })).toBe(1);
    expect(await prisma.auditLog.count({
      where: { tenantId, entityId: user.id + ":" + role.id, action: "USER_REMOVED" },
    })).toBe(0);
  });

  it("binds a review to one membership and rejects stale writes, self-edits and implicit grants", async () => {
    const tenantId = tenantA.id;
    const target = await createTestUser("review");
    createdUserIds.push(target.id);
    await createTestMembership(tenantId, target.id);
    await createTestMembership(tenantB.id, target.id);
    await ensurePermission("users.manage_memberships", { module: "USERS" });
    const permission = await ensurePermission("teams.manage");
    const actorUserId = await createRoleEditorFixture(tenantId, ["users.manage_memberships", "teams.manage"]);
    const limited = await createRoleEditorFixture(tenantId, ["users.manage_memberships"]);
    createdUserIds.push(actorUserId, limited);
    const userId = target.id;
    const input = { tenantId, userId, actorUserId };
    const ownReview = await readOverrideReview(tenantId, actorUserId);
    await expect(syncUserPermissionOverrides({
      ...input, userId: actorUserId, revision: ownReview!.revision, overrides: [],
    })).rejects.toBeInstanceOf(UserPermissionOverrideError);
    const a = await readOverrideReview(tenantId, userId);
    const b = await readOverrideReview(tenantB.id, userId);
    await expect(syncUserPermissionOverrides({
      ...input, revision: b!.revision, overrides: [],
    })).rejects.toBeInstanceOf(OverrideReviewConflict);
    const save = await syncUserPermissionOverrides({
      ...input, revision: a!.revision, overrides: [{ permissionKey: permission.key, effect: "DENY" }],
    });
    expect(save.revision).not.toEqual(a!.revision);
    await expect(syncUserPermissionOverrides({
      ...input, revision: a!.revision, overrides: [],
    })).rejects.toBeInstanceOf(OverrideReviewConflict);
    await expect(syncUserPermissionOverrides({
      ...input, actorUserId: limited, revision: save.revision, overrides: [],
    })).rejects.toBeInstanceOf(UserPermissionOverrideError);
    expect(await readOverrideReview(tenantId, userId)).toEqual({
      revision: save.revision, overrides: [{ permissionKey: permission.key, effect: "DENY" }],
    });
    const where = { tenantId, entityId: userId, action: "PERMISSION_OVERRIDES_SYNC" };
    expect(await prisma.auditLog.count({ where })).toBe(1);
    await syncUserPermissionOverrides({ ...input, revision: save.revision, overrides: [] });
    expect((await readOverrideReview(tenantId, userId))?.overrides).toEqual([]);
    expect(await prisma.auditLog.count({ where })).toBe(2);
    expect(await readOverrideReview(tenantB.id, userId)).toEqual(b);
  });

  it("adds invitation selections once and preserves existing roles and overrides", async () => {
    const tenantId = tenantA.id;
    const target = await createTestUser("existing");
    createdUserIds.push(target.id);
    await createTestMembership(tenantId, target.id);
    const keys = ["users.invite", "users.manage_memberships", "teams.view", "teams.manage"];
    for (const key of keys) await ensurePermission(key);
    const actor = await createRoleEditorFixture(tenantId, keys);
    createdUserIds.push(actor);
    const existing = await createTenantRoleFixture({ tenantId, name: "Original" });
    const extra = await createTenantRoleFixture({ tenantId, name: "Additional" });
    await assignUserRoleFixture({ tenantId, roleId: existing.id, userId: target.id });
    const denied = await prisma.userPermissionOverride.create({
      data: { tenantId, userId: target.id, effect: "DENY",
        permissionId: (await ensurePermission("teams.manage")).id },
    });
    const submit = () => applyOnboardRoleAssignments(tenantId, target.id, actor, {
      roleIds: [extra.id], permissionOverrides: [{ permissionKey: "teams.view", effect: "ALLOW" }],
    });
    await submit();
    await submit();
    const where = { tenantId, userId: target.id };
    const assigned = await prisma.userRole.findMany({ where, select: { roleId: true } });
    expect(assigned.map(r => r.roleId).sort()).toEqual([existing.id, extra.id].sort());
    expect(await prisma.userPermissionOverride.findUnique({ where: { id: denied.id } })).toEqual(denied);
    expect(await prisma.userPermissionOverride.count({ where })).toBe(2);
    expect(await prisma.auditLog.count({
      where: { tenantId, actorUserId: actor, entityId: target.id + ":" + extra.id, action: "USER_ASSIGNED" },
    })).toBe(1);
    expect(await prisma.auditLog.count({
      where: { tenantId, actorUserId: actor, entityId: target.id, action: "PERMISSION_OVERRIDES_SYNC" },
    })).toBe(1);
    await expect(applyOnboardRoleAssignments(tenantId, target.id, actor, {
      permissionOverrides: [{ permissionKey: "teams.manage", effect: "ALLOW" }],
    })).rejects.toThrow();
    expect(await prisma.userPermissionOverride.findUnique({ where: { id: denied.id } })).toEqual(denied);
  });

  it.each(["single", "sync"])("does not mistake an empty role for %s assignment authority", async path => {
    const tenantId = tenantA.id;
    const user = await createTestUser("assign-target");
    const member = await createTestUser("assign-member");
    createdUserIds.push(user.id, member.id);
    await createTestMembership(tenantId, user.id);
    await createTestMembership(tenantId, member.id);
    const role = await createTenantRoleFixture({ tenantId, name: "Empty " + path });
    const input = { tenantId, userId: user.id, actorUserId: member.id };
    const change = path === "single"
      ? assignTenantRoleToUser({ ...input, roleId: role.id })
      : setTenantUserRoles({ ...input, roleIds: [role.id] });
    await expect(change).rejects.toBeInstanceOf(DelegationForbiddenError);
    expect(await prisma.userRole.count({ where: { tenantId, userId: user.id } })).toBe(0);
    expect(await prisma.auditLog.count({
      where: { tenantId, entityId: user.id + ":" + role.id, action: "USER_ASSIGNED" },
    })).toBe(0);
  });

  it("honours the distinct single-role and membership-sync gates on removal", async () => {
    const tenantId = tenantA.id;
    const actor = await createTestUser("sync-only");
    const user = await createTestUser("sync-target");
    createdUserIds.push(actor.id, user.id);
    await createTestMembership(tenantId, actor.id, true);
    await createTestMembership(tenantId, user.id, true);
    await ensurePermission("users.manage_memberships", { module: "USERS" });
    const editor = await createTenantRoleFixture({
      tenantId, name: "Membership editor", permissionKeys: ["users.manage_memberships"],
    });
    const role = await createTenantRoleFixture({ tenantId, name: "Sync assignment" });
    await assignUserRoleFixture({ tenantId, userId: actor.id, roleId: editor.id });
    await assignUserRoleFixture({ tenantId, userId: user.id, roleId: role.id });
    const input = { tenantId, userId: user.id, actorUserId: actor.id };
    await expect(removeTenantRoleAssignment({ ...input, roleId: role.id }))
      .rejects.toBeInstanceOf(DelegationForbiddenError);
    await expect(setTenantUserRoles({ ...input, roleIds: [] }))
      .resolves.toEqual({ assigned: [], removed: [role.name] });
    expect(await prisma.auditLog.count({
      where: { tenantId, entityId: user.id + ":" + role.id, action: "USER_REMOVED" },
    })).toBe(1);
  });

  it("serializes two concurrent admin removals and audits only the committed one", async () => {
    const tenant = await createTestTenant("race");
    createdTenantIds.push(tenant.id);
    const actorUserId = await createRoleEditorFixture(tenant.id);
    createdUserIds.push(actorUserId);
    const admin = await createClubAdminRole(tenant.id, tenant.key);
    for (const key of ["users.view", "users.manage_memberships"]) {
      const permission = await ensurePermission(key, { module: "USERS" });
      await prisma.rolePermission.create({ data: { roleId: admin.id, permissionId: permission.id } });
    }
    const holders = await Promise.all(["race-a", "race-b"].map(async label => {
      const { id } = await createTestUser(label);
      createdUserIds.push(id);
      await createTestMembership(tenant.id, id);
      await assignUserRoleFixture({ tenantId: tenant.id, roleId: admin.id, userId: id });
      return id;
    }));
    const attempts = await Promise.allSettled(holders.map(userId =>
      setTenantUserRoles({ tenantId: tenant.id, userId, roleIds: [], actorUserId }),
    ));
    expect(attempts.filter(result => result.status === "fulfilled")).toHaveLength(1);
    const survivor = attempts.findIndex(result => result.status === "rejected");
    const rejected = attempts[survivor] as PromiseRejectedResult;
    if (!(rejected.reason instanceof LastRequiredAdminError)) {
      // The pg adapter can surface a conflict either at the write or at COMMIT.
      expect(toRoleApiErrorResponse(rejected.reason).status).toBe(409);
      expect([rejected.reason.code, rejected.reason.cause?.originalCode]).toEqual(
        expect.arrayContaining([expect.stringMatching(/^(P2034|40001|40P01)$/)]),
      );
    }
    expect(await prisma.userRole.findMany({
      where: { tenantId: tenant.id, roleId: admin.id }, select: { userId: true },
    })).toEqual([{ userId: holders[survivor] }]);
    expect(await prisma.auditLog.findMany({
      where: { tenantId: tenant.id, action: "USER_REMOVED" }, select: { actorUserId: true, entityId: true },
    })).toEqual([{ actorUserId, entityId: `${holders[1 - survivor]}:${admin.id}` }]);
  });

  it("SR-13: last holder of a non-Club-Admin isSystem role CAN be removed", async () => {
    const user = await createTestUser("sr13");
    createdUserIds.push(user.id);
    await createTestMembership(tenantA.id, user.id, true);
    const systemRole = await createTenantRoleFixture({
      tenantId: tenantA.id,
      name: "SR13 Other System Role",
      isSystem: true,
    });
    await assignUserRoleFixture({ userId: user.id, roleId: systemRole.id, tenantId: tenantA.id });

    // No LastRequiredAdminError — this is not the canonical Club Admin role
    const result = await setTenantUserRoles({
      tenantId: tenantA.id,
      userId: user.id,
      roleIds: [],
      actorUserId: editorId,
    });

    expect(result.removed).toEqual([systemRole.name]);
    const ur = await prisma.userRole.findFirst({
      where: { userId: user.id, roleId: systemRole.id, orgUnitId: null },
    });
    expect(ur).toBeNull();
  });

  it("SR-14: self removing own last Club Admin role is blocked (no other active CA)", async () => {
    const tenant = await createTestTenant("sr14ca");
    createdTenantIds.push(tenant.id);
    const actor = await createTestUser("sr14");
    createdUserIds.push(actor.id);
    await createTestMembership(tenant.id, actor.id, true);
    const caRole = await createClubAdminRole(tenant.id, tenant.key);
    for (const key of ["users.view", "users.manage_memberships"]) {
      const permission = await ensurePermission(key, { module: "USERS" });
      await prisma.rolePermission.create({ data: { roleId: caRole.id, permissionId: permission.id } });
    }
    await assignUserRoleFixture({ userId: actor.id, roleId: caRole.id, tenantId: tenant.id });

    await expect(
      setTenantUserRoles({
        tenantId: tenant.id,
        userId: actor.id,
        roleIds: [],
        actorUserId: actor.id,
      }),
    ).rejects.toBeInstanceOf(LastRequiredAdminError);
  });

  it("SR-15: other tenant's TENANT roles are untouched after sync", async () => {
    const user = await createTestUser("sr15");
    createdUserIds.push(user.id);
    await createTestMembership(tenantA.id, user.id, true);
    await createTestMembership(tenantB.id, user.id, true);

    const roleA = await createTenantRoleFixture({ tenantId: tenantA.id, name: "SR15 TenantA" });
    const roleB = await createTenantRoleFixture({ tenantId: tenantB.id, name: "SR15 TenantB" });

    await assignUserRoleFixture({ userId: user.id, roleId: roleA.id, tenantId: tenantA.id });
    await assignUserRoleFixture({ userId: user.id, roleId: roleB.id, tenantId: tenantB.id });

    await setTenantUserRoles({
      tenantId: tenantA.id,
      userId: user.id,
      roleIds: [],
      actorUserId: editorId,
    });

    const tenantBAssignment = await prisma.userRole.findFirst({
      where: { userId: user.id, roleId: roleB.id, orgUnitId: null },
    });
    expect(tenantBAssignment).not.toBeNull();
    expect(tenantBAssignment?.tenantId).toBe(tenantB.id);
  });

  it("SR-16: PLATFORM UserRole records are untouched after sync", async () => {
    const user = await createTestUser("sr16");
    createdUserIds.push(user.id);
    await createTestMembership(tenantA.id, user.id, true);

    const platformUserRole = await prisma.userRole.create({
      data: { userId: user.id, roleId: platformRole.id, tenantId: null },
    });

    const roleA = await createTenantRoleFixture({ tenantId: tenantA.id, name: "SR16 Role" });

    await setTenantUserRoles({
      tenantId: tenantA.id,
      userId: user.id,
      roleIds: [roleA.id],
      actorUserId: editorId,
    });

    const platformStillAssigned = await prisma.userRole.findUnique({
      where: { id: platformUserRole.id },
    });
    expect(platformStillAssigned).not.toBeNull();

    await prisma.userRole.delete({ where: { id: platformUserRole.id } });
  });

  it("SR-17: TenantMembership.isActive unchanged after role changes with active membership", async () => {
    const user = await createTestUser("sr17");
    createdUserIds.push(user.id);
    await createTestMembership(tenantA.id, user.id, true);
    const role = await createTenantRoleFixture({ tenantId: tenantA.id, name: "SR17 Role" });

    await setTenantUserRoles({
      tenantId: tenantA.id,
      userId: user.id,
      roleIds: [role.id],
      actorUserId: editorId,
    });

    let mem = await prisma.tenantMembership.findUnique({
      where: { tenantId_userId: { tenantId: tenantA.id, userId: user.id } },
      select: { isActive: true },
    });
    expect(mem?.isActive).toBe(true);

    await setTenantUserRoles({
      tenantId: tenantA.id,
      userId: user.id,
      roleIds: [],
      actorUserId: editorId,
    });

    mem = await prisma.tenantMembership.findUnique({
      where: { tenantId_userId: { tenantId: tenantA.id, userId: user.id } },
      select: { isActive: true },
    });
    expect(mem?.isActive).toBe(true);
  });

  it("SR-18: duplicate role in roleIds (already assigned) is idempotent", async () => {
    const user = await createTestUser("sr18");
    createdUserIds.push(user.id);
    await createTestMembership(tenantA.id, user.id, true);
    const role = await createTenantRoleFixture({ tenantId: tenantA.id, name: "SR18 Role" });
    await assignUserRoleFixture({ userId: user.id, roleId: role.id, tenantId: tenantA.id });

    const result = await setTenantUserRoles({
      tenantId: tenantA.id,
      userId: user.id,
      roleIds: [role.id],
      actorUserId: editorId,
    });

    expect(result.assigned).toEqual([]);
    expect(result.removed).toEqual([]);

    const rows = await prisma.userRole.findMany({ where: { userId: user.id, roleId: role.id } });
    expect(rows).toHaveLength(1);
  });

  it("SR-19: archived role in roleIds is rejected (ArchivedRoleError)", async () => {
    const user = await createTestUser("sr19");
    createdUserIds.push(user.id);
    await createTestMembership(tenantA.id, user.id, true);
    const archivedRole = await createTenantRoleFixture({
      tenantId: tenantA.id,
      name: "SR19 Archived",
      isArchived: true,
    });

    await expect(
      setTenantUserRoles({
        tenantId: tenantA.id,
        userId: user.id,
        roleIds: [archivedRole.id],
        actorUserId: editorId,
      }),
    ).rejects.toBeInstanceOf(ArchivedRoleError);
  });
});
