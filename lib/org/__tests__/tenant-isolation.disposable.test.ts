/**
 * Explicitly opt-in synthetic PostgreSQL test. Never run against a hosted DB.
 * Corrupt foreign/unowned links are created solely in the disposable fixture.
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import {
  cleanupTestFixtures, createTestTenant, createTestUser, createTestMembership, prisma,
} from "@/lib/roles/__tests__/test-helpers";
import { getOrgUnitById, getOrgUnits, getOrgUnitMembershipHistory, loadOrgUnitIds } from "../queries";

const mocks = vi.hoisted(() => ({ tenantId: "", allowed: true }));
vi.mock("@/lib/permissions/require-api-permission", () => ({
  requireApiPermission: async () => mocks.allowed
    ? { ok: true, session: { user: { activeTenantId: mocks.tenantId } } }
    : { ok: false, status: 403, error: "Forbidden" },
}));
vi.mock("@/lib/permissions/require-api-tenant-context", () => ({
  requireApiTenantPermissionContext: async () => mocks.allowed
    ? { ok: true, context: { tenantId: mocks.tenantId, tenantPermissionKeys: ["org.manage"] } }
    : { ok: false, status: 403, error: "Forbidden" },
}));
vi.mock("@/lib/tenants/queries", () => ({
  getTenantFromSession: async (tenantId: string) => ({ id: tenantId }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
import { PUT } from "@/app/api/org-units/[id]/route";
import { PATCH } from "@/app/api/org-units/[id]/memberships/[membershipId]/route";

const disposable = process.env.SCE_DISPOSABLE_ORG_TEST === "1";
describe.runIf(disposable)("Organisation: disposable two-tenant isolation", () => {
  let identityVerified = false;
  const tenantIds: string[] = [], userIds: string[] = [], unitIds: string[] = [];
  let uaId = "", a = "", b = "", root = "", otherRoot = "", localChild = "", foreignChild = "",
    unowned = "", badParent = "", goodMember = "", foreignMember = "", nullMember = "", wrongPerson = "";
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
    a = (await createTestTenant("org-a")).id; tenantIds.push(a);
    b = (await createTestTenant("org-b")).id; tenantIds.push(b);
    mocks.tenantId = a;
    root = await unit(a, "root");
    otherRoot = await unit(a, "other-root");
    localChild = await unit(a, "local-child", root, 1);
    foreignChild = await unit(b, "foreign-child", root, 1);
    unowned = await unit(null, "unowned");
    badParent = await unit(a, "bad-parent", foreignChild, 2);
    const ua = await createTestUser("org-a"); userIds.push(ua.id); uaId = ua.id;
    const ub = await createTestUser("org-b"); userIds.push(ub.id);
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
  it("denies permissionless operations before mutation", async () => {
    mocks.allowed = false;
    try {
      expect((await PUT(req({ name: "Must not change" }), { params: Promise.resolve({ id: root }) })).status).toBe(403);
      expect((await PATCH(req({ notes: "Must not change" }), { params: Promise.resolve({ id: root, membershipId: goodMember }) })).status).toBe(403);
    } finally { mocks.allowed = true; }
  });
});
