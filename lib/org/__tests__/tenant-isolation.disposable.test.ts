/**
 * Explicitly opt-in synthetic PostgreSQL test. Never run against a hosted DB.
 * Corrupt foreign/unowned links are created solely in the disposable fixture.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  cleanupTestFixtures, createTestTenant, createTestUser, createTestMembership, createRoleEditorFixture,
  createTenantRoleFixture, ensurePermission, prisma,
} from "@/lib/roles/__tests__/test-helpers";
import { assignScopedRoleToUser, getScopedAssignmentsForUser } from "@/lib/roles/scoped-mutations";
import { OrgUnitPermissionResolver } from "@/lib/permissions/services/org-unit-permission-resolver";
import { getOrgUnitById, getOrgUnits, getOrgUnitMembershipHistory, loadOrgUnitIds } from "../queries";

const mocks = vi.hoisted(() => ({ tenantId: "", tenantKey: "", actorId: "", allowed: true }));
vi.mock("@/lib/permissions/require-api-permission", () => ({
  requireApiPermission: async () => mocks.allowed
    ? { ok: true, session: { user: { id: mocks.actorId, activeTenantId: mocks.tenantId } } }
    : { ok: false, status: 403, error: "Forbidden" },
}));
vi.mock("@/lib/permissions/require-api-tenant-context", () => ({
  requireApiTenantPermissionContext: async () => mocks.allowed
    ? { ok: true, context: { tenantId: mocks.tenantId, tenantPermissionKeys: ["org.manage"] } }
    : { ok: false, status: 403, error: "Forbidden" },
}));
vi.mock("@/lib/tenants/queries", () => ({
  getTenantFromSession: async (tenantId: string) => ({ id: tenantId, key: mocks.tenantKey }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { PUT, DELETE as archiveUnit } from "@/app/api/org-units/[id]/route";
import { POST as createUnit } from "@/app/api/org-units/route";
import { POST as restoreUnit } from "@/app/api/org-units/[id]/restore/route";
import { PATCH } from "@/app/api/org-units/[id]/memberships/[membershipId]/route";

const disposable = process.env.SCE_DISPOSABLE_ORG_TEST === "1";
describe.runIf(disposable)("Organisation: disposable two-tenant isolation", () => {
  let identityVerified = false;
  const tenantIds: string[] = [], userIds: string[] = [], unitIds: string[] = [];
  let uaId = "", a = "", b = "", root = "", otherRoot = "", localChild = "", foreignChild = "",
    unowned = "", badParent = "", goodMember = "", foreignMember = "", nullMember = "", wrongPerson = "", ubId = "";
  async function unit(tenantId: string | null, key: string, parentId: string | null = null, level = 0) {
    const row = await prisma.orgUnit.create({ data: { tenantId, key, name: "Synthetic " + key, parentId, level } });
    unitIds.push(row.id);
    return row.id;
  }
  function req(body: object) {
    return new NextRequest("http://localhost/api/org-units/test", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
    });
  }
  beforeAll(async () => {
    // Check connection URL before any query and actual DB identity before mutations.
    const url = new URL(process.env.DATABASE_URL ?? "");
    if (url.hostname !== "127.0.0.1" || url.pathname !== "/sce_disposable_role_test") {
      throw new Error("Disposable loopback test database required");
    }
    const [identity] = await prisma.$queryRaw<Array<{ db: string; host: string; actor: string }>>`
      SELECT current_database() db, host(inet_server_addr()) host, current_user actor`;
    if (identity?.db !== "sce_disposable_role_test" || identity.host !== "127.0.0.1" || identity.actor !== "sce_test") {
      throw new Error("Disposable database identity mismatch");
    }
    identityVerified = true;
    const tenantA = await createTestTenant("org-a"); a = tenantA.id; mocks.tenantKey = tenantA.key; tenantIds.push(a);
    b = (await createTestTenant("org-b")).id; tenantIds.push(b);
    mocks.tenantId = a;
    await ensurePermission("org.manage", { module: "ROLES" });
    mocks.actorId = await createRoleEditorFixture(a, ["org.manage"]); userIds.push(mocks.actorId);
    root = await unit(a, "root");
    otherRoot = await unit(a, "other-root");
    localChild = await unit(a, "local-child", root, 1);
    foreignChild = await unit(b, "foreign-child", root, 1);
    unowned = await unit(null, "unowned");
    badParent = await unit(a, "bad-parent", foreignChild, 2);
    const ua = await createTestUser("org-a"); userIds.push(ua.id); uaId = ua.id;
    const ub = await createTestUser("org-b"); userIds.push(ub.id); ubId = ub.id;
    await createTestMembership(a, ua.id);
    await createTestMembership(b, ub.id);
    const foreignPerson = await prisma.person.create({ data: {
      tenantId: b, firstName: "Synthetic", lastName: "Foreign", email: "foreign@example.test",
    } });
    const data = { orgUnitId: root, notes: "Synthetic private note" };
    goodMember = (await prisma.orgUnitMembership.create({ data: { ...data, tenantId: a, userId: ua.id } })).id;
    foreignMember = (await prisma.orgUnitMembership.create({ data: { ...data, tenantId: a, userId: ub.id } })).id;
    nullMember = (await prisma.orgUnitMembership.create({ data: { ...data, tenantId: null, userId: ua.id } })).id;
    wrongPerson = (await prisma.orgUnitMembership.create({ data: { ...data, tenantId: a, personId: foreignPerson.id } })).id;
  }, 30_000);
  afterAll(async () => {
    if (!identityVerified) return;
    if (unitIds.length) {
      await prisma.personAssignment.deleteMany({ where: { orgUnitId: { in: unitIds } } });
      await prisma.orgUnitMembership.deleteMany({ where: { orgUnitId: { in: unitIds } } });
      await prisma.orgUnit.deleteMany({ where: { id: { in: unitIds } } });
    }
    await cleanupTestFixtures({ tenantIds, userIds });
    await prisma.$disconnect();
  }, 30_000);
  it("excludes foreign, unowned and mis-parented units and counts", async () => {
    const rows = await getOrgUnits(a);
    expect(rows.map(row => row.id).sort()).toEqual([root, otherRoot, localChild].sort());
    expect(rows.find(row => row.id === root)?._count).toEqual({ children: 1, memberships: 1 });
    expect(await getOrgUnits(null)).toEqual([]);
    for (const id of [foreignChild, unowned, badParent]) expect(await getOrgUnitById(id, a)).toBeNull();
  });
  it("projects only local membership identities and strips manager-only details", async () => {
    const reader = await getOrgUnitById(root, a);
    expect(reader?.children.map(row => row.id)).toEqual([localChild]);
    expect(reader?.memberships.map(row => row.id)).toEqual([goodMember]);
    expect(reader?.memberships[0]).not.toHaveProperty("notes");
    expect(reader?.memberships[0].user).not.toHaveProperty("email");
    const manager = await getOrgUnitById(root, a, true);
    expect(manager?.memberships[0].notes).toBe("Synthetic private note");
    expect(manager?.memberships[0].user?.email).toMatch(/@example\.test$/);
  });
  it("scopes history before fetching private notes", async () => {
    const history = await getOrgUnitMembershipHistory(root, a);
    expect(history.map(row => row.id)).toEqual([goodMember]);
    expect(history[0]).not.toHaveProperty("notes");
    expect(history[0].user).not.toHaveProperty("email");
    expect(await getOrgUnitMembershipHistory(root, b)).toEqual([]);
    expect(await getOrgUnitMembershipHistory(badParent, a)).toEqual([]);
  });
  it("refuses corrupt cross-tenant subtree reparenting without updating either tenant", async () => {
    const response = await PUT(req({ parentId: otherRoot }), { params: Promise.resolve({ id: root }) });
    expect(response.status).toBe(400);
    expect((await prisma.orgUnit.findUnique({ where: { id: root } }))?.parentId).toBeNull();
    expect((await prisma.orgUnit.findUnique({ where: { id: foreignChild } }))?.level).toBe(1);
  });
  it("permits a safe same-tenant reparent with correct depth", async () => {
    const response = await PUT(req({ parentId: otherRoot }), { params: Promise.resolve({ id: localChild }) });
    expect(response.status).toBe(200);
    expect(await prisma.orgUnit.findUnique({ where: { id: localChild }, select: { parentId: true, level: true } })).toEqual({ parentId: otherRoot, level: 1 });
  });
  it("rejects foreign and unowned membership updates and accepts matching tenant rows", async () => {
    for (const membershipId of [foreignMember, nullMember, wrongPerson]) {
      const r = await PATCH(req({ notes: "Must not change" }), { params: Promise.resolve({ id: root, membershipId }) });
      expect(r.status).toBe(404);
      expect((await prisma.orgUnitMembership.findUnique({ where: { id: membershipId } }))?.notes).toBe("Synthetic private note");
    }
    const r = await PATCH(req({ notes: "Reviewed synthetic note" }), { params: Promise.resolve({ id: root, membershipId: goodMember }) });
    expect(r.status).toBe(200);
    expect((await prisma.orgUnitMembership.findUnique({ where: { id: goodMember } }))?.notes).toBe("Reviewed synthetic note");
  });
  it("actor scope excludes future, expired, foreign and unowned memberships", async () => {
    await prisma.orgUnitMembership.createMany({ data: [
      { tenantId: a, orgUnitId: otherRoot, userId: uaId, startsAt: new Date("2099-01-01") },
      { tenantId: a, orgUnitId: localChild, userId: uaId, endsAt: new Date("2000-01-01") },
      { tenantId: a, orgUnitId: foreignChild, userId: uaId },
      { tenantId: a, orgUnitId: unowned, userId: uaId },
      { tenantId: a, orgUnitId: badParent, userId: uaId },
    ] });
    expect(await loadOrgUnitIds(uaId, a)).toEqual([root]);
    expect(await loadOrgUnitIds(uaId)).toEqual([]);
  });
  it("live visibility uses only rooted active units and the same current tenant identity", async () => {
    const inactive = await unit(a, "inactive-root");
    const branch = await unit(a, "branch", inactive, 1);
    const leaf = await unit(a, "leaf", branch, 2);
    await prisma.orgUnit.update({ where: { id: inactive }, data: { status: "INACTIVE" } });
    const mismatch = await unit(a, "identity-mismatch");
    const linkedUnit = await unit(a, "linked-person-unit");
    const staffUnit = await unit(a, "staff-unit");
    const linked = await prisma.person.create({ data: {
      tenantId: a, userId: uaId, firstName: "Synthetic", lastName: "Linked",
    } });
    const notLinked = await prisma.person.create({ data: {
      tenantId: a, firstName: "Synthetic", lastName: "Unlinked",
    } });
    await prisma.orgUnitMembership.createMany({ data: [
      { tenantId: a, orgUnitId: leaf, userId: uaId },
      { tenantId: a, orgUnitId: mismatch, userId: uaId, personId: notLinked.id },
      { tenantId: a, orgUnitId: mismatch, userId: ubId, personId: linked.id },
      { tenantId: a, orgUnitId: linkedUnit, personId: linked.id },
    ] });
    await prisma.personAssignment.createMany({ data: [
      { tenantId: a, orgUnitId: leaf, personId: linked.id, functionKey: "TRAINER" },
      { tenantId: a, orgUnitId: staffUnit, personId: linked.id, functionKey: "TRAINER" },
    ] });
    const expected = [root, linkedUnit, staffUnit].sort();
    expect((await loadOrgUnitIds(uaId, a)).sort()).toEqual(expected);
    await prisma.tenantMembership.updateMany({ where: { tenantId: a, userId: uaId }, data: { isActive: false } });
    try {
      expect(await loadOrgUnitIds(uaId, a)).toEqual([]);
    } finally {
      await prisma.tenantMembership.updateMany({ where: { tenantId: a, userId: uaId }, data: { isActive: true } });
    }
    expect((await loadOrgUnitIds(uaId, a)).sort()).toEqual(expected);
  });
  it("invalid unit assignments stay recorded but are not effective or newly assignable", async () => {
    const parent = await unit(a, "scope-parent");
    const child = await unit(a, "scope-child", parent, 1);
    await ensurePermission("teams.view", { module: "TEAMS" });
    const actor = await createRoleEditorFixture(a, ["teams.view"]);
    userIds.push(actor);
    const role = await createTenantRoleFixture({ tenantId: a, name: "Synthetic scope", permissionKeys: ["teams.view"] });
    const input = { tenantId: a, userId: uaId, actorUserId: actor, roleId: role.id, orgUnitId: child };
    const assignment = await assignScopedRoleToUser(input);
    const resolver = new OrgUnitPermissionResolver(prisma);
    const canRead = () => resolver.hasPermissionInOrgUnit({ userId: uaId, tenantId: a, orgUnitId: child, permission: "teams.view" });
    expect(await canRead()).toBe(true);
    expect((await getScopedAssignmentsForUser(a, uaId)).map(r => r.id)).toContain(assignment.userRoleId);
    await prisma.orgUnit.update({ where: { id: parent }, data: { status: "INACTIVE" } });
    expect(await canRead()).toBe(false);
    expect((await getScopedAssignmentsForUser(a, uaId)).map(r => r.id)).not.toContain(assignment.userRoleId);
    await expect(assignScopedRoleToUser(input)).rejects.toThrow(/Organisationseinheit/);
    expect(await prisma.userRole.findUnique({ where: { id: assignment.userRoleId } })).not.toBeNull();
    await prisma.orgUnit.update({ where: { id: parent }, data: { status: "ACTIVE" } });
    expect(await canRead()).toBe(true);
  });
  it("creation uses real ancestry, rejects foreign/inactive/deep parents and validates request fields", async () => {
    const staleRoot = await unit(a, "stale-level-root", null, 9);
    const inactive = await unit(a, "inactive-create-parent");
    await prisma.orgUnit.update({ where: { id: inactive }, data: { status: "INACTIVE" } });
    const rootDepth2 = await unit(a, "depth-two", staleRoot, 0);
    const rootDepth3 = await unit(a, "depth-three", rootDepth2, 0);
    for (const parentId of [inactive, badParent, foreignChild, rootDepth3]) {
      expect((await createUnit(req({ name: "Invalid", parentId }))).status).toBe(400);
    }
    for (const body of [{ name: 12 }, { name: "Invalid", parentId: {} }, { name: "Invalid", sortOrder: "1" }]) {
      expect((await createUnit(req(body))).status).toBe(400);
    }
    const response = await createUnit(req({ name: "Valid child", key: "valid-child", parentId: staleRoot }));
    expect(response.status).toBe(201);
    const saved = (await response.json()).orgUnit;
    unitIds.push(saved.id);
    expect(saved.level).toBe(1);
    expect(await prisma.auditLog.count({ where: { tenantId: a, actorUserId: mocks.actorId, entityId: saved.id, action: "ORG_UNIT_CREATED" } })).toBe(1);
    expect((await createUnit(req({ name: "Valid child", key: "valid-child", parentId: staleRoot }))).status).toBe(409);
  });
  it("reparenting rejects descendant and invalid destinations and preserves partial edits", async () => {
    const original = await unit(a, "move-root");
    const destination = await unit(a, "destination", null, 7);
    const child = await unit(a, "move-child", original, 1);
    const descendant = await unit(a, "move-descendant", child, 8);
    await prisma.orgUnit.update({ where: { id: child }, data: { description: "Synthetic description" } });
    const move = (body: object) => PUT(req(body), { params: Promise.resolve({ id: child }) });
    for (const parentId of [descendant, badParent, foreignChild, child]) expect((await move({ parentId })).status).toBe(400);
    expect((await move({ name: 12 })).status).toBe(400);
    expect((await move({ parentId: destination, sortOrder: 2 })).status).toBe(200);
    expect(await prisma.orgUnit.findUnique({ where: { id: child }, select: { parentId: true, level: true, description: true } })).toEqual({
      parentId: destination, level: 1, description: "Synthetic description",
    });
    expect((await prisma.orgUnit.findUnique({ where: { id: descendant } }))?.level).toBe(2);
  });
  it("restore requires an active rooted parent and leaves child archive status unchanged", async () => {
    const parent = await unit(a, "parent-restore");
    const archived = await unit(a, "archived-restore", parent, 9);
    const child = await unit(a, "restored-descendant", archived, 9);
    await prisma.orgUnit.updateMany({ where: { id: { in: [parent, archived, child] } }, data: { status: "ARCHIVED", archivedAt: new Date() } });
    const restore = () => restoreUnit(req({}), { params: Promise.resolve({ id: archived }) });
    expect((await restore()).status).toBe(409);
    expect((await PUT(req({ status: "ACTIVE" }), { params: Promise.resolve({ id: archived }) })).status).toBe(400);
    await prisma.orgUnit.update({ where: { id: parent }, data: { status: "ACTIVE", archivedAt: null } });
    expect((await restore()).status).toBe(200);
    expect((await prisma.orgUnit.findUnique({ where: { id: archived } }))?.level).toBe(1);
    expect(await prisma.orgUnit.findUnique({ where: { id: child }, select: { level: true, status: true } })).toEqual({ level: 2, status: "ARCHIVED" });
  });
  it("archive is idempotent and a revoked actor cannot mutate through a previously successful route gate", async () => {
    const created = await unit(a, "archive-leaf");
    const ctx = { params: Promise.resolve({ id: created }) };
    await prisma.tenantMembership.updateMany({ where: { tenantId: a, userId: mocks.actorId }, data: { isActive: false } });
    try {
      expect((await createUnit(req({ name: "Revoked create" }))).status).toBe(403);
      expect((await PUT(req({ name: "Revoked edit" }), ctx)).status).toBe(403);
      expect((await archiveUnit(req({}), ctx)).status).toBe(403);
    } finally {
      await prisma.tenantMembership.updateMany({ where: { tenantId: a, userId: mocks.actorId }, data: { isActive: true } });
    }
    expect((await archiveUnit(req({}), ctx)).status).toBe(200);
    expect((await archiveUnit(req({}), ctx)).status).toBe(200);
    expect(await prisma.auditLog.count({ where: { tenantId: a, actorUserId: mocks.actorId, entityId: created, action: "ORG_UNIT_ARCHIVED" } })).toBe(1);
    expect((await restoreUnit(req({}), ctx)).status).toBe(200);
    expect(await prisma.auditLog.count({ where: { tenantId: a, actorUserId: mocks.actorId, entityId: created, action: "ORG_UNIT_RESTORED" } })).toBe(1);
  });
  it("denies permissionless operations before mutation", async () => {
    mocks.allowed = false;
    try {
      expect((await createUnit(req({ name: "Must not create" }))).status).toBe(403);
      expect((await PUT(req({ name: "Must not change" }), { params: Promise.resolve({ id: root }) })).status).toBe(403);
      expect((await PATCH(req({ notes: "Must not change" }), { params: Promise.resolve({ id: root, membershipId: goodMember }) })).status).toBe(403);
    } finally { mocks.allowed = true; }
  });
});
