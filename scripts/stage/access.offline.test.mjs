// Real Prisma, role resolver, audit writer and server actions. Only sign-in and
// the connection provider are replaced. Never use the deployment's database.
import { afterAll, beforeAll, expect, test, vi } from "vitest";
import { removeTenantMembership, setTenantMembershipActive } from "../../lib/users/mutations";
import { getTenantUserDetail, getTenantUsersListData } from "../../lib/users/queries";
import { getEligibleTenantMembers, getTenantRoleAssignmentForUser, getTenantRoleDetail } from "../../lib/roles/tenant-queries";
import { GET as getRoles } from "../../app/api/admin/users/[userId]/roles/route";
import { accessDatabase } from "./access-memory.mjs";
import { readAccessMatrix, saveAccessMatrix, changeTenantAdmin, changeUnitScope, assignUnitAccess } from "../../lib/permissions/access-matrix-actions";
import { assignTenantRoleToUser, removeTenantRoleAssignment, setTenantUserRoles, setTenantRolePermissions } from "../../lib/roles/mutations";
import { assignScopedRoleToUser, getScopedAssignmentsForOrgUnit, getScopedAssignmentsForUser, removeScopedRoleAssignment } from "../../lib/roles/scoped-mutations";

const fixture = vi.hoisted(() => ({ user: { id: "admin", activeTenantId: "alpha" } }));
vi.mock("server-only", () => ({}));
vi.mock("@/auth", () => ({ auth: async () => ({ user: fixture.user }) }));
vi.mock("@/lib/db/prisma", () => ({ get prisma() { return fixture.db; } }));

let database;
const tenantId = "alpha";
const actorUserId = "admin";
const scope = { tenantId, actorUserId, userId: "player", roleId: "coaching", orgUnitId: "youth" };
const read = (id = "player") => readAccessMatrix(tenantId, id);
const auditCount = () => fixture.db.auditLog.count({ where: { tenantId } });

beforeAll(async () => {
  database = await accessDatabase();
  const db = fixture.db = database.db;
  await db.tenant.createMany({ data: ["alpha", "beta"].map(id => ({ id, key: id, name: id })) });
  const ids = ["admin", "player", "foreign", "helper", "blocked", "expired", "scoped", "backup", "edit", "stale", "damaged", "rollback", "revoked", "legacyteam"];
  await db.user.createMany({ data: ids.map(id => ({
    id, email: id + "@example.invalid", passwordHash: "!", firstName: "Test", lastName: id,
    isActive: id !== "blocked",
  })) });
  await db.tenantMembership.createMany({ data: [
    ...ids.filter(id => id !== "foreign").map(userId => ({ userId, tenantId, isActive: userId !== "expired" })),
    ...["player", "foreign", "edit", "expired"].map(userId => ({ userId, tenantId: "beta" })),
  ] });
  await db.orgUnit.createMany({ data: [
    { id: "youth", key: "youth", name: "Junioren", tenantId },
    { id: "other", key: "youth", name: "Fremde Einheit", tenantId: "beta" },
    { id: "old", key: "old", name: "Archiv", tenantId, archivedAt: new Date() },
  ] });
  await db.role.createMany({ data: [
    { id: "leader", key: "club_admin__alpha", name: "Admin", isSystem: true },
    { id: "custom", key: "helper", name: "Helper" },
    { id: "coaching", key: "coaching", name: "Training" },
    { id: "template", key: "template", name: "Template", isTemplate: true },
    { id: "other", key: "other", name: "Other", tenantId: "beta" },
    { id: "sensitive", key: "restricted", name: "Restricted" },
    { id: "legacy-team", key: "legacy-team", name: "Legacy team management" },
  ].map(role => ({ tenantId, scope: "TENANT", ...role })) });
  const keys = ["users.view", "users.manage_memberships", "roles.assign", "roles.view", "org.view", "teams.view", "teams.manage", "events.view", "trainings.view", "trainings.manage"];
  await db.permission.createMany({ data: [...keys, "teams.delete"].map(key => ({
    id: key, key, name: key, module: "USERS", grantableByAdmin: key !== "teams.delete",
  })) });
  await db.rolePermission.createMany({ data: [
    ...keys.flatMap(permissionId => ["leader", "custom"].map(roleId => ({ roleId, permissionId }))),
    { roleId: "coaching", permissionId: "teams.view" },
    { roleId: "sensitive", permissionId: "teams.delete" },
    { roleId: "legacy-team", permissionId: "teams.view" },
    { roleId: "legacy-team", permissionId: "teams.manage" },
  ] });
  await db.userRole.createMany({ data: [
    ...["admin", "blocked", "expired"].map(userId => ({ userId, roleId: "leader", tenantId })),
    { userId: "scoped", roleId: "leader", tenantId, orgUnitId: "youth", scopeMode: "THIS_ORG_UNIT" },
    { userId: "helper", roleId: "custom", tenantId },
    { userId: "edit", roleId: "coaching", tenantId },
    { userId: "edit", roleId: "other", tenantId: "beta" },
    { userId: "legacyteam", roleId: "legacy-team", tenantId },
  ] });
});

afterAll(async () => { await database?.close(); });

test("only active members in the selected club are visible to an eligible administrator", async () => {
  for (const user of ["blocked", "expired", "foreign"]) expect(await read(user)).toHaveProperty("error");
  expect(await readAccessMatrix("beta", "player")).toHaveProperty("error");
  expect(await read("admin")).toMatchObject({ review: { editable: [], role: "TENANT_ADMIN" } });
  try {
    for (const id of ["scoped", "helper", "player", "expired", "blocked"]) {
      fixture.user.id = id;
      expect(await read()).toHaveProperty("error");
    }
  } finally { fixture.user.id = actorUserId; }
});

test("both removal paths discount scoped, disabled and expired administrators", async () => {
  const before = await auditCount();
  const input = { tenantId, actorUserId, userId: "admin" };
  await expect(removeTenantRoleAssignment({ ...input, roleId: "leader" }))
    .rejects.toMatchObject({ code: "LAST_REQUIRED_ADMIN" });
  await expect(setTenantUserRoles({ ...input, roleIds: [] }))
    .rejects.toMatchObject({ code: "LAST_REQUIRED_ADMIN" });
  expect(await auditCount()).toBe(before);
  expect(await read("admin")).toMatchObject({ review: { role: "TENANT_ADMIN" } });
});

test("only a real second active administrator permits removal, and the survivor stays protected", async () => {
  const input = { tenantId, actorUserId, userId: "backup" };
  await setTenantUserRoles({ ...input, roleIds: ["leader"] });
  expect(await read("backup")).toMatchObject({ review: { role: "TENANT_ADMIN", editable: [] } });
  await setTenantUserRoles({ ...input, roleIds: [] });
  expect(await read("backup")).toMatchObject({ review: { role: "USER" } });
  await expect(setTenantUserRoles({ ...input, userId: "admin", roleIds: [] }))
    .rejects.toMatchObject({ code: "LAST_REQUIRED_ADMIN" });
});

test("unit grants stay scoped, duplicate requests are inert, and removal is bound to the selected member", async () => {
  const before = await auditCount();
  const grant = await assignScopedRoleToUser(scope);
  expect(grant.assigned).toBe(true);
  expect(await assignScopedRoleToUser(scope)).toEqual({ ...grant, assigned: false });
  await expect(assignScopedRoleToUser({ ...scope, scopeMode: "THIS_ORG_UNIT_AND_DESCENDANTS" }))
    .rejects.toMatchObject({ code: "SCOPE_MISMATCH" });
  const remove = { tenantId, actorUserId, userRoleId: grant.userRoleId, expectedUserId: "player" };
  expect(await removeScopedRoleAssignment({ ...remove, expectedUserId: "helper" })).toEqual({ removed: false });
  await expect(removeScopedRoleAssignment({ ...remove, tenantId: "beta" })).rejects.toThrow();
  fixture.user.activeTenantId = "beta";
  try {
    await expect(removeScopedRoleAssignment({ ...remove, tenantId: "beta" })).rejects.toMatchObject({ code: "DELEGATION_FORBIDDEN" });
  } finally { fixture.user.activeTenantId = tenantId; }
  expect(await removeScopedRoleAssignment({ ...remove, expectedOrgUnitId: "other" })).toEqual({ removed: false });
  expect(await read()).toMatchObject({ review: {
    role: "USER", current: [], scopedAssignments: [{ unit: "Junioren", includesChildren: false }],
  } });
  expect(await removeScopedRoleAssignment(remove)).toEqual({ removed: true });
  expect(await read()).toMatchObject({ review: { scopedAssignments: [] } });
  expect(await auditCount()).toBe(before + 2);
});

test.each([
  [{ userId: "expired" }, "USER_NOT_FOUND"], [{ userId: "blocked" }, "USER_NOT_FOUND"],
  [{ orgUnitId: "old" }, "VALIDATION_ERROR"], [{ orgUnitId: "other" }, "VALIDATION_ERROR"],
  [{ roleId: "leader" }, "SCOPE_MISMATCH"], [{ roleId: "other" }, "ROLE_NOT_FOUND"],
  [{ roleId: "template" }, "ROLE_NOT_FOUND"], [{ roleId: "sensitive" }, "DELEGATION_FORBIDDEN"],
])("rejects ineligible assignment %j without audit side effects", async (change, code) => {
  const before = await auditCount();
  await expect(assignScopedRoleToUser({ ...scope, ...change })).rejects.toMatchObject({ code });
  expect(await auditCount()).toBe(before);
});

test("an edit persists with its audit delta, preserves another club and rejects a stale tab", async () => {
  const db = fixture.db;
  const before = await auditCount();
  const { review } = await read("edit");
  expect(review.current).toEqual(["teams.view"]);
  expect(review.domainCapabilities.clubEventAudience).toEqual({ canView: false, canManage: false });
  const save = keys => saveAccessMatrix(tenantId, "edit", review.revision, keys);
  for (const keys of [["teams.manage"], ["teams.view", "teams.manage"], ["teams.delete"]]) expect(await save(keys)).toHaveProperty("error");
  const saved = await save(["events.view"]);
  expect(saved).toMatchObject({ review: {
    current: ["events.view"], inherited: ["teams.view"],
    domainCapabilities: { ...review.domainCapabilities, clubEventAudience: { canView: true, canManage: false } },
    individual: ["teams.view", "events.view"],
    history: [{ byMe: true, added: ["events.view"], removed: ["teams.view"] }],
  } });
  expect(await save([])).toHaveProperty("error");
  expect(await read("edit")).toEqual(saved);
  expect(await db.userRole.count({ where: { userId: "edit", tenantId: "beta" } })).toBe(1);
  expect(await db.userPermissionOverride.count({ where: { tenantId: "beta" } })).toBe(0);
  expect(await auditCount()).toBe(before + 1);
});

test("existing teams.manage is retained during an unrelated edit and cannot be delegated through the ordinary matrix", async () => {
  const userId = "legacyteam";
  const { review } = await read(userId);
  expect(review.current).toEqual(["teams.view", "teams.manage"]);
  expect(review.editable).not.toContain("teams.manage");
  const before = await auditCount();
  expect(await saveAccessMatrix(tenantId, userId, review.revision, ["teams.view"])).toHaveProperty("error");
  expect(await auditCount()).toBe(before);
  const options = await assignUnitAccess(tenantId, userId, review.revision, null);
  expect(options.options.roles.map(role => role.id)).not.toContain("legacy-team");
  const saved = await saveAccessMatrix(tenantId, userId, review.revision,
    ["teams.view", "teams.manage", "events.view"]);
  expect(saved).toMatchObject({ review: { current: ["teams.view", "teams.manage", "events.view"] } });
  expect(await fixture.db.userPermissionOverride.count({ where: { tenantId, userId, permissionId: "teams.manage" } })).toBe(0);
  expect(await auditCount()).toBe(before + 1);
});

test("rejoining invalidates a pending proposal and cannot silently reinstate it", async () => {
  const db = fixture.db;
  const { review } = await read("stale");
  const where = { tenantId_userId: { userId: "stale", tenantId } };
  await db.tenantMembership.update({ where, data: { isActive: false } });
  expect(await read("stale")).toHaveProperty("error");
  await db.tenantMembership.update({ where, data: { isActive: true } });
  expect(await saveAccessMatrix(tenantId, "stale", review.revision, ["teams.view"])).toHaveProperty("error");
  expect(await read("stale")).toMatchObject({ review: { current: [], history: [] } });
});

test("a unit-only grant never preselects a club-wide grant in either editor", async () => {
  const db = fixture.db;
  const userId = "scoped";
  const list = async () => {
    const response = await getRoles(null, { params: Promise.resolve({ userId }) });
    expect(response.status).toBe(200);
    return response.json();
  };
  // A scoped row and an orphaned scope flag must both stay out of club-wide selection.
  await db.userRole.create({ data: { tenantId, userId, roleId: "custom", scopeMode: "THIS_ORG_UNIT" } });
  await db.role.create({ data: {
    id: "archived", key: "archived", name: "Archiv", scope: "TENANT", tenantId, isArchived: true,
  } });
  await db.userRole.create({ data: { tenantId, userId, roleId: "archived" } });
  const response = await list();
  expect(response.assignedRoleIds).toEqual([]);
  const eligible = await getEligibleTenantMembers(tenantId);
  expect(eligible.find(user => user.userId === userId).roleIds).toEqual([]);
  expect((await getTenantUserDetail(tenantId, userId)).user.userRoles).toEqual([]);
  expect((await getTenantRoleDetail(tenantId, "leader", true)).assignedUsers.map(user => user.id)).not.toContain(userId);
  await expect(setTenantUserRoles({ tenantId, actorUserId, userId, roleIds: ["template"] }))
    .rejects.toMatchObject({ code: "ROLE_NOT_FOUND" });
  expect(response.roles.map(role => role.id)).not.toContain("template");
  expect((await getTenantRoleAssignmentForUser(tenantId, userId)).roleIds).toEqual([]);
  await db.userRole.create({ data: { tenantId, userId, roleId: "coaching" } });
  const withOrdinaryRole = await list();
  expect(withOrdinaryRole.assignedRoleIds).toEqual(["coaching"]);
  expect((await getTenantRoleAssignmentForUser(tenantId, userId)).roleIds).toEqual(["coaching"]);
  const sync = await setTenantUserRoles({ tenantId, actorUserId, userId, roleIds: withOrdinaryRole.assignedRoleIds });
  expect(sync).toEqual({ assigned: [], removed: [] });
  expect(await db.userRole.count({ where: { tenantId, userId } })).toBe(4);
});

test("a malformed pre-existing assignment cannot be silently moved between tenants", async () => {
  const db = fixture.db;
  const input = { tenantId, actorUserId, userId: "damaged", roleId: "coaching" };
  const before = await auditCount();
  await db.userRole.create({ data: { id: "wrong-club", userId: input.userId, roleId: input.roleId, tenantId: "beta" } });
  await expect(assignTenantRoleToUser(input)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  expect(await db.userRole.findUnique({ where: { id: "wrong-club" } })).toMatchObject({ tenantId: "beta" });
  expect((await read(input.userId)).review.current).toEqual([]);
  expect(await auditCount()).toBe(before);
});

test("an audit failure rolls back the proposed exceptions", async () => {
  const db = fixture.db;
  const { review } = await read("rollback");
  const before = await auditCount();
  // This constraint exists only in this isolated fixture and only for this target.
  await db.$executeRaw`ALTER TABLE "AuditLog" ADD CONSTRAINT "reject_one_actor_change" CHECK ("entityId" <> 'rollback')`;
  expect(await saveAccessMatrix(tenantId, "rollback", review.revision, ["events.view"])).toHaveProperty("error");
  expect(await db.userPermissionOverride.count({ where: { tenantId, userId: "rollback" } })).toBe(0);
  expect(await auditCount()).toBe(before);
  expect((await read("rollback")).review.current).toEqual([]);
});

test("an administrator losing authority after preview cannot apply the change", async () => {
  const db = fixture.db;
  const { review } = await read("revoked");
  const before = await auditCount();
  const exception = await db.userPermissionOverride.create({
    data: { tenantId, userId: actorUserId, permissionId: "users.manage_memberships", effect: "DENY",
      createdByUserId: actorUserId, updatedByUserId: actorUserId },
  });
  try {
    expect(await saveAccessMatrix(tenantId, "revoked", review.revision, ["events.view"])).toHaveProperty("error");
    expect(await read("revoked")).toHaveProperty("error");
    expect(await db.userPermissionOverride.count({ where: { tenantId, userId: "revoked" } })).toBe(0);
    expect(await auditCount()).toBe(before);
  } finally { await db.userPermissionOverride.delete({ where: { id: exception.id } }); }
});

test("the member directory separates invitations and scoped roles across clubs", async () => {
  const db = fixture.db;
  const userId = "player";
  await db.passwordResetToken.create({ data: {
    userId, tokenHash: "synthetic-only", isInvitation: true,
    invitationTenantId: "beta", expiresAt: new Date(Date.now() + 60_000),
  } });
  await db.userRole.createMany({ data: ["old", "other", "youth"].map(orgUnitId => ({
    tenantId, userId, roleId: "coaching", orgUnitId, scopeMode: "THIS_ORG_UNIT",
  })) });
  expect((await getScopedAssignmentsForUser(tenantId, userId)).map(row => row.orgUnitName)).toEqual(["Junioren"]);
  expect(await getScopedAssignmentsForOrgUnit(tenantId, "other")).toEqual([]);
  expect(await getScopedAssignmentsForOrgUnit(tenantId, "old")).toEqual([]);
  const directory = await getTenantUsersListData(tenantId);
  expect(directory.find(row => row.userId === userId)).toMatchObject({
    pendingInvitation: false, roles: [], scopedRoles: [{ orgUnitName: "Junioren" }],
  });
  expect((await getTenantUserDetail(tenantId, userId)).user.passwordResetTokens).toEqual([]);
  expect((await getTenantUserDetail("beta", userId)).user.passwordResetTokens).toHaveLength(1);
});

test.each(["deactivate", "remove"])("membership %s cannot rely on a scoped or inactive replacement", async action => {
  const db = fixture.db;
  const club = "club-" + action;
  const roleId = club + "-admin";
  await db.tenant.create({ data: { id: club, key: club, name: club } });
  await db.role.create({ data: {
    id: roleId, tenantId: club, key: "club_admin__" + club, name: "Admin", isSystem: true, scope: "TENANT",
  } });
  await db.orgUnit.create({ data: { id: club, key: "team", name: "Team", tenantId: club } });
  await db.tenantMembership.createMany({ data: ["admin", "blocked", "scoped", "expired", "helper"].map(userId =>
    ({ tenantId: club, userId, isActive: userId !== "expired" })) });
  await db.userRole.createMany({ data: [
    ...["admin", "blocked", "expired"].map(userId => ({ tenantId: club, roleId, userId })),
    { tenantId: club, roleId, userId: "scoped", orgUnitId: club, scopeMode: "THIS_ORG_UNIT" },
  ] });
  await db.role.create({ data: { id: club, key: "delegated-" + club, tenantId: club, scope: "TENANT", name: "Delegiert" } });
  await db.rolePermission.create({ data: { roleId: club, permissionId: "users.manage_memberships" } });
  await db.userRole.create({ data: { tenantId: club, userId: "helper", roleId: club } });
  const change = action === "remove"
    ? removeTenantMembership(club, "admin", "helper")
    : setTenantMembershipActive(club, "admin", false, "helper");
  await expect(change).rejects.toMatchObject({ code: "LAST_CLUB_ADMIN" });
  expect(await db.tenantMembership.count({ where: { tenantId: club, userId: "admin", isActive: true } })).toBe(1);
  expect(await db.auditLog.count({ where: { tenantId: club } })).toBe(0);
});

test("a membership change and its audit record succeed or roll back together", async () => {
  const db = fixture.db;
  const membership = { tenantId, userId: "helper" };
  const before = await db.tenantMembership.findFirstOrThrow({ where: membership });
  await setTenantMembershipActive(tenantId, "helper", false, actorUserId);
  expect(await db.auditLog.count({ where: { tenantId, entityId: before.id, actorUserId, action: "MEMBERSHIP_DEACTIVATED" } })).toBe(1);
  await setTenantMembershipActive(tenantId, "helper", true, actorUserId);
  await db.$executeRaw`ALTER TABLE "AuditLog" ADD CONSTRAINT "reject_membership_change" CHECK
    ("action" <> 'MEMBERSHIP_REMOVED')`;
  await expect(removeTenantMembership(tenantId, "helper", actorUserId)).rejects.toThrow();
  expect(await db.tenantMembership.count({ where: { ...membership, isActive: true } })).toBe(1);
  expect(await db.userRole.count({ where: { ...membership, roleId: "custom" } })).toBe(1);
});

test("the workspace promotes and demotes only the reviewed account, once, with two complete audit entries", async () => {
  const db = fixture.db;
  const id = "backup";
  const before = await auditCount();
  const initial = (await read(id)).review;
  expect(initial).toMatchObject({ canChangeAdmin: true, role: "USER" });
  const change = (review, confirmation = null) => changeTenantAdmin(tenantId, id, review.revision, confirmation);
  const { preview } = await change(initial);
  expect(preview).toMatchObject({ role: "TENANT_ADMIN", added: expect.arrayContaining(["users.manage_memberships"]), removed: [] });
  expect(await auditCount()).toBe(before);
  expect(await change(initial, "stale")).toHaveProperty("error");
  expect(await changeTenantAdmin(tenantId, "player", initial.revision, preview.revision)).toHaveProperty("error");
  expect(await changeTenantAdmin("beta", id, initial.revision, preview.revision)).toHaveProperty("error");
  expect(await change(initial, preview.revision)).toEqual({ saved: true });
  expect(await change(initial, preview.revision)).toHaveProperty("error");
  const promoted = (await read(id)).review;
  expect(promoted.role).toBe("TENANT_ADMIN");
  await expect(setTenantMembershipActive(tenantId, id, false, "helper")).rejects.toMatchObject({ code: "ACCESS_DENIED" });
  const { preview: demotion } = await change(promoted);
  expect(demotion).toMatchObject({ role: "USER", added: [], removed: preview.added });
  expect(await change(promoted, demotion.revision)).toEqual({ saved: true });
  expect((await read(id)).review).toMatchObject({ role: "USER", current: initial.current });
  expect(await db.auditLog.count({ where: { tenantId, entityId: id, actorUserId, action: "TENANT_ADMIN_CHANGE" } })).toBe(2);
  expect(await auditCount()).toBe(before + 2);
});

test("a nominal replacement whose membership administration is denied cannot protect a removal", async () => {
  const db = fixture.db;
  const second = await db.userRole.create({ data: { tenantId, userId: "backup", roleId: "leader" } });
  const denied = await db.userPermissionOverride.create({ data: { tenantId, userId: "backup",
    permissionId: "users.manage_memberships", effect: "DENY", createdByUserId: actorUserId, updatedByUserId: actorUserId } });
  const input = { tenantId, actorUserId, userId: "admin" };
  try {
    await expect(removeTenantRoleAssignment({ ...input, roleId: "leader" })).rejects.toMatchObject({ code: "LAST_REQUIRED_ADMIN" });
    await expect(setTenantUserRoles({ ...input, roleIds: [] })).rejects.toMatchObject({ code: "LAST_REQUIRED_ADMIN" });
    await expect(setTenantMembershipActive(tenantId, "admin", false, "helper")).rejects.toMatchObject({ code: "LAST_CLUB_ADMIN" });
    await expect(removeTenantMembership(tenantId, "admin", "helper")).rejects.toMatchObject({ code: "LAST_CLUB_ADMIN" });
  } finally {
    await db.userPermissionOverride.delete({ where: { id: denied.id } });
    await db.userRole.delete({ where: { id: second.id } });
  }
});

test("legacy single, bulk and unit assignment writes all roll back if their audit cannot be stored", async () => {
  const db = fixture.db;
  const userId = "audit-lock";
  await db.user.create({ data: { id: userId, firstName: "Test", lastName: "Audit",
    email: userId + "@example.invalid", passwordHash: "!" } });
  await db.tenantMembership.create({ data: { tenantId, userId, isActive: true } });
  const existing = { tenantId, userId, roleId: "coaching" };
  await db.userRole.create({ data: existing });
  const scoped = await db.userRole.create({ data: { ...existing, orgUnitId: "youth", scopeMode: "THIS_ORG_UNIT" } });
  await db.$executeRaw`ALTER TABLE "AuditLog" ADD CONSTRAINT "reject_role_change"
    CHECK (COALESCE("afterJson"->>'userId', "beforeJson"->>'userId', '') <> 'audit-lock')`;
  const before = await auditCount();
  const rows = () => db.userRole.findMany({ where: { tenantId, userId }, orderBy: { id: "asc" } });
  const initial = await rows();
  const request = { tenantId, userId, actorUserId, roleId: "custom" };
  for (const change of [
    () => assignTenantRoleToUser(request),
    () => removeTenantRoleAssignment({ ...existing, actorUserId }),
    () => setTenantUserRoles({ tenantId, userId, actorUserId, roleIds: ["custom"] }),
    () => assignScopedRoleToUser({ ...request, orgUnitId: "youth" }),
    () => removeScopedRoleAssignment({ tenantId, actorUserId, expectedUserId: userId, userRoleId: scoped.id }),
  ]) {
    await expect(change()).rejects.toThrow(/reject_role_change/);
    expect(await rows()).toEqual(initial);
    expect(await auditCount()).toBe(before);
  }
});

test("scoped mutations refuse an actor whose assignment authority was revoked", async () => {
  const db = fixture.db;
  const grant = await assignScopedRoleToUser(scope);
  const before = await auditCount();
  const deny = await db.userPermissionOverride.create({ data: {
    tenantId, userId: actorUserId, permissionId: "roles.assign", effect: "DENY",
  } });
  try {
    await expect(assignScopedRoleToUser({ ...scope, userId: "backup" }))
      .rejects.toMatchObject({ code: "DELEGATION_FORBIDDEN" });
    await expect(removeScopedRoleAssignment({ tenantId, actorUserId, userRoleId: grant.userRoleId }))
      .rejects.toMatchObject({ code: "DELEGATION_FORBIDDEN" });
    expect(await db.userRole.findUnique({ where: { id: grant.userRoleId } })).not.toBeNull();
    expect(await auditCount()).toBe(before);
  } finally {
    await db.userPermissionOverride.delete({ where: { id: deny.id } });
    await removeScopedRoleAssignment({ tenantId, actorUserId, userRoleId: grant.userRoleId });
  }
});

test("unit extension is bound to the assignment, revision, eligible rights and selected club", async () => {
  const db = fixture.db;
  const { userRoleId } = await assignScopedRoleToUser(scope);
  const initial = (await read()).review;
  const before = await auditCount();
  const id = scope.userId;
  const change = (revision, flag) => changeUnitScope(tenantId, id, revision, userRoleId, flag);
  expect(initial.scopedAssignments[0].edit).toMatchObject({ id: userRoleId, keys: ["teams.view"] });
  expect(await changeUnitScope("beta", id, initial.revision, userRoleId, true)).toHaveProperty("error");
  expect(await changeUnitScope(tenantId, "backup", initial.revision, userRoleId, true)).toHaveProperty("error");
  expect(await change(initial.revision, "false")).toHaveProperty("error");
  expect(await change(initial.revision, false)).toHaveProperty("error");
  expect(await auditCount()).toBe(before);
  const expanded = (await change(initial.revision, true)).review;
  expect(expanded.current).toEqual(initial.current);
  expect(expanded.scopedAssignments[0].includesChildren).toBe(true);
  expect(await change(initial.revision, false)).toHaveProperty("error");
  const grant = await db.rolePermission.create({ data: { roleId: "coaching", permissionId: "teams.delete" } });
  try {
    const restricted = (await read()).review;
    expect(restricted.scopedAssignments[0].edit).toBeUndefined();
    expect(await change(restricted.revision, false)).toHaveProperty("error");
    expect(await change(expanded.revision, false)).toHaveProperty("error");
  } finally { await db.rolePermission.delete({ where: { id: grant.id } }); }
  const narrowed = (await change((await read()).review.revision, false)).review;
  expect(narrowed.scopedAssignments[0].includesChildren).toBe(false);
  expect(narrowed.current).toEqual(initial.current);
  expect(await auditCount()).toBe(before + 2);
  await removeScopedRoleAssignment({ tenantId, actorUserId, userRoleId, expectedUserId: id });
});

test("unit preview excludes unsafe grants and refuses stale, duplicate or foreign assignments", async () => {
  const db = fixture.db;
  const { userId } = scope;
  const initial = (await read()).review;
  const before = await auditCount();
  const apply = choice => assignUnitAccess(tenantId, userId, initial.revision, choice);
  const deny = await db.userPermissionOverride.create({ data: { tenantId, userId: actorUserId,
    permissionId: "roles.view", effect: "DENY", createdByUserId: actorUserId, updatedByUserId: actorUserId } });
  try {
    const restricted = (await read()).review;
    expect(restricted.canAssignUnit).toBe(false);
    expect(await assignUnitAccess(tenantId, userId, restricted.revision, null)).toHaveProperty("error");
  } finally { await db.userPermissionOverride.delete({ where: { id: deny.id } }); }
  const { options } = await apply(null);
  expect(options.units.map(unit => unit.id)).toEqual(["youth"]);
  expect(options.roles).toContainEqual({ id: "coaching", name: "Training", keys: ["teams.view"] });
  const choice = { unitId: "youth", roleId: "coaching", descendants: false, catalogue: options.catalogue };
  for (const roleId of ["template", "sensitive", "leader", "other"]) {
    expect(options.roles.some(role => role.id === roleId)).toBe(false);
    expect(await apply({ ...choice, roleId })).toHaveProperty("error");
  }
  for (const unitId of ["other", "old"]) expect(await apply({ ...choice, unitId })).toHaveProperty("error");
  expect(await apply({ ...choice, descendants: "false" })).toHaveProperty("error");
  expect(await assignUnitAccess("beta", userId, initial.revision, null)).toHaveProperty("error");
  expect(await assignUnitAccess(tenantId, "foreign", initial.revision, null)).toHaveProperty("error");
  const extra = await db.rolePermission.create({ data: { roleId: "coaching", permissionId: "teams.delete" } });
  try {
    expect(await apply(choice)).toHaveProperty("error");
  } finally { await db.rolePermission.delete({ where: { id: extra.id } }); }
  expect(await auditCount()).toBe(before);
  const saved = (await apply(choice)).review;
  expect(saved.current).toEqual(initial.current);
  expect(saved.separate).toEqual(initial.separate);
  expect(saved.scopedAssignments).toHaveLength(1);
  const assignment = saved.scopedAssignments[0];
  expect(assignment.includesChildren).toBe(false);
  expect(await apply(choice)).toHaveProperty("error");
  const latest = await assignUnitAccess(tenantId, userId, saved.revision, null);
  expect(await assignUnitAccess(tenantId, userId, saved.revision, {
    ...choice, catalogue: latest.options.catalogue,
  })).toHaveProperty("error");
  expect(await auditCount()).toBe(before + 1);
  expect(await db.auditLog.count({ where: {
    tenantId, actorUserId, action: "UNIT_ACCESS_ASSIGNED", entityId: assignment.edit.id,
  } })).toBe(1);
  await removeScopedRoleAssignment({ tenantId, actorUserId, userRoleId: assignment.edit.id, expectedUserId: userId });
});

if (process.env.SCE_OFFLINE_BROWSER === "1") {
  test("browser review, stale tab, keyboard, batch template and protected role changes", async () => {
    const { temporaryReadAction } = await import("../../lib/permissions/temporary-read-action");
    const { exerciseAccessEditor } = await import("./access-browser.mjs");
    await assignScopedRoleToUser(scope);
    await exerciseAccessEditor({
      readRights: readAccessMatrix, saveRights: saveAccessMatrix, changeAdmin: changeTenantAdmin, changeScope: changeUnitScope, assignUnitAccess, temporaryReadAction, auditCount,
    });
  }, 90_000);
}

test("legacy role matrix rejects stale review and revoked authority, and audits atomically", async () => {
  const db = fixture.db;
  await db.permission.create({ data: {
    id: "roles.manage", key: "roles.manage", name: "Role editor", module: "ROLES", grantableByAdmin: true,
  } });
  const editorGrant = await db.rolePermission.create({ data: {
    roleId: "leader", permissionId: "roles.manage",
  } });
  await db.role.create({ data: { id: "matrix-test", key: "matrix-test", name: "Fictional matrix", tenantId, scope: "TENANT" } });
  await db.rolePermission.create({ data: { roleId: "matrix-test", permissionId: "teams.view" } });
  const before = await auditCount();
  const update = (expectedPermissionKeys, permissionKeys) => setTenantRolePermissions({
    tenantId, actorUserId, roleId: "matrix-test", expectedPermissionKeys, permissionKeys,
  });
  const stored = async () => (await db.rolePermission.findMany({
    where: { roleId: "matrix-test" }, select: { permission: { select: { key: true } } },
  })).map(row => row.permission.key).sort();
  try {
    await expect(update(["teams.view"], ["events.view"])).resolves.toEqual({ permissionKeys: ["events.view"] });
    expect(await stored()).toEqual(["events.view"]);
    await expect(update(["teams.view"], [])).rejects.toMatchObject({ code: "STALE_REVIEW" });
    expect(await stored()).toEqual(["events.view"]);
    const deny = await db.userPermissionOverride.create({ data: {
      tenantId, userId: actorUserId, permissionId: "roles.manage", effect: "DENY",
    } });
    try {
      await expect(update(["events.view"], [])).rejects.toMatchObject({ code: "DELEGATION_FORBIDDEN" });
    } finally { await db.userPermissionOverride.delete({ where: { id: deny.id } }); }
    expect(await stored()).toEqual(["events.view"]);
    expect(await auditCount()).toBe(before + 1);

    await db.$executeRaw`ALTER TABLE "AuditLog" ADD CONSTRAINT "reject_matrix_edit" CHECK ("entityId" <> 'matrix-test') NOT VALID`;
    try {
      await expect(update(["events.view"], [])).rejects.toThrow();
      expect(await stored()).toEqual(["events.view"]);
      expect(await auditCount()).toBe(before + 1);
    } finally { await db.$executeRaw`ALTER TABLE "AuditLog" DROP CONSTRAINT "reject_matrix_edit"`; }
    await expect(update(["events.view"], [])).resolves.toEqual({ permissionKeys: [] });
    expect(await stored()).toEqual([]);
    expect(await auditCount()).toBe(before + 2);
  } finally {
    await db.rolePermission.delete({ where: { id: editorGrant.id } });
  }
});

test("workflow diagnostics and live roster gate agree on individual, scoped, retired and current role grants", async () => {
  const { liveRosterActor } = await import("../../lib/org/roster-access");
  const { rolePrerequisiteState, workflowRolePrerequisites } = await import("../../lib/permissions/workflow-role-prerequisites");
  const db = fixture.db;
  const userId = "roster-review-test";
  const keys = workflowRolePrerequisites.rosterRead.keys;
  await db.user.create({ data: { id: userId, email: userId + "@example.invalid", passwordHash: "!", firstName: "Synthetic", lastName: "Roster" } });
  await db.tenantMembership.create({ data: { tenantId, userId } });
  await db.permission.createMany({ data: keys.filter(key => key === "people.view").map(key => ({ id: key, key, name: key, module: "PEOPLE", grantableByAdmin: true })), skipDuplicates: true });
  const role = await db.role.create({ data: { id: userId, key: userId, name: "Synthetic roster role", scope: "TENANT", tenantId } });
  await db.rolePermission.createMany({ data: keys.map(permissionId => ({ roleId: role.id, permissionId })) });
  const evaluate = async expected => {
    const result = await read(userId);
    expect(result).toHaveProperty("review");
    expect(keys.every(key => rolePrerequisiteState(result.review, key) === "met")).toBe(expected);
    expect(await liveRosterActor(db, tenantId, userId, false)).toBe(expected ? userId : null);
    expect(await liveRosterActor(db, tenantId, userId, true)).toBeNull();
    expect(await liveRosterActor(db, "beta", userId, false)).toBeNull();
    return result.review;
  };
  await db.userPermissionOverride.createMany({ data: keys.map(permissionId => ({ tenantId, userId, permissionId, effect: "ALLOW" })) });
  const override = await evaluate(false);
  expect(keys.map(key => rolePrerequisiteState(override, key))).toEqual(keys.map(() => "roleRequired"));
  const assignment = await db.userRole.create({ data: { tenantId, userId, roleId: role.id, orgUnitId: "youth", scopeMode: "THIS_ORG_UNIT" } });
  await evaluate(false);
  await db.userRole.update({ where: { id: assignment.id }, data: { orgUnitId: null, scopeMode: null } });
  await evaluate(true);
  await db.role.update({ where: { id: role.id }, data: { isTemplate: true } });
  await evaluate(false);
  await db.role.update({ where: { id: role.id }, data: { isTemplate: false, isArchived: true } });
  await evaluate(false);
  await db.role.update({ where: { id: role.id }, data: { isArchived: false } });
  await db.userPermissionOverride.updateMany({ where: { tenantId, userId, permissionId: "teams.view" }, data: { effect: "DENY" } });
  expect(rolePrerequisiteState(await evaluate(false), "teams.view")).toBe("denied");
  await db.userPermissionOverride.updateMany({ where: { tenantId, userId, permissionId: "teams.view" }, data: { effect: "ALLOW" } });
  await evaluate(true);
  await db.tenantMembership.updateMany({ where: { tenantId, userId }, data: { isActive: false } });
  expect(await read(userId)).toHaveProperty("error");
  expect(await liveRosterActor(db, tenantId, userId, false)).toBeNull();
});
