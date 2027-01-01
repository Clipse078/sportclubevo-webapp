import { beforeAll, afterAll, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { accessMigratedDatabase } from "../../../../scripts/stage/access-memory.mjs";
import { assertSafeTestDatabase } from "@/lib/test/safe-test-database";
import { createSafeTestPrismaClient } from "@/lib/test/safe-test-prisma";
import { assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { readRenderLinkedPerson } from "@/lib/people/render-linked-person";
import { readRenderPermissionSnapshot } from "../render-permission-snapshot";
import { createEffectivePermissionResolver, getRenderVereinsleitungNavigationAccess } from "../effective-permission-resolver";

vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));
const realPostgres = process.env.SCE_PERMISSION_RENDER_REAL_POSTGRES === "1";
let fixture: Pick<Awaited<ReturnType<typeof accessMigratedDatabase>>, "db" | "close">;
const id = (suffix: string) => "render-snap-" + suffix;
const tenant = id("a"), foreign = id("b"), closed = id("closed");
const users = ["member", "inactive-member", "missing-member", "inactive-actor", "closed-member", "revoked", "foreign-only"];
const keys = ["view", "denied", "allowed", "platform", "wrong-scope", "blocked-override", "foreign", "scoped", "archived", "template"];

beforeAll(async () => {
  if (realPostgres) {
    if (process.env.CI !== "true" || process.env.APP_ENV !== "local") throw Error("CI disposable PostgreSQL only");
    assertVerificationMutationAuthorized();
    const target = assertSafeTestDatabase(), parsed = new URL(target);
    if (target !== process.env.DATABASE_URL_VERIFICATION || parsed.hostname !== "127.0.0.1" ||
        parsed.port !== "5432" || parsed.pathname !== "/sce_ds2_07g_verification") {
      throw Error("Exact disposable loopback verification database required");
    }
    const { prisma, pool } = createSafeTestPrismaClient();
    fixture = { db: prisma, async close() { try { await prisma.$disconnect(); } finally { await pool.end(); } } };
  } else fixture = await accessMigratedDatabase();
  const { db } = fixture;
  await db.tenant.createMany({ data: [
    { id: tenant, key: tenant, name: "Render fixture A" },
    { id: foreign, key: foreign, name: "Render fixture B" },
    { id: closed, key: closed, name: "Inactive render fixture", status: "INACTIVE" },
  ] });
  await db.user.createMany({ data: users.map(key => ({
    id: id(key), email: id(key) + "@test.invalid", passwordHash: "fixture",
    firstName: "Synthetic", lastName: key, isActive: key !== "inactive-actor",
  })) });
  await db.tenantMembership.createMany({ data: [
    { tenantId: tenant, userId: id("member") },
    { tenantId: tenant, userId: id("inactive-member"), isActive: false },
    { tenantId: tenant, userId: id("inactive-actor") },
    { tenantId: tenant, userId: id("revoked") },
    { tenantId: closed, userId: id("closed-member") },
    { tenantId: foreign, userId: id("foreign-only") },
  ] });
  await db.orgUnit.create({ data: { id: id("unit"), tenantId: tenant, key: id("unit"), name: "Fixture unit" } });
  await db.permission.createMany({ data: keys.map(key => ({
    id: id("p-" + key), key: id("p-" + key), name: "Fixture " + key, module: "TASKS",
    scope: key === "platform" || key === "wrong-scope" ? "PLATFORM" : "TENANT",
    grantableByAdmin: key !== "blocked-override",
  })) });
  const role = (key: string, tenantId: string | null, options: Partial<Prisma.RoleCreateManyInput> = {}): Prisma.RoleCreateManyInput => ({
    id: id("r-" + key), key: id("r-" + key), name: "Fixture " + key, scope: tenantId ? "TENANT" : "PLATFORM",
    tenantId, ...options,
  });
  await db.role.createMany({ data: [
    role("ordinary", tenant, { canAccessVereinsleitung: true }),
    role("foreign", foreign, { canAccessVereinsleitung: true }),
    role("platform", null),
    role("scoped", tenant, { canAccessVereinsleitung: true }),
    role("archived", tenant, { isArchived: true, canAccessVereinsleitung: true }),
    role("template", tenant, { isTemplate: true, canAccessVereinsleitung: true }),
    role("closed", closed),
  ] });
  const grants: Record<string, string[]> = {
    ordinary: ["view", "denied", "wrong-scope"],
    foreign: ["foreign"],
    platform: ["platform", "allowed"],
    scoped: ["scoped"],
    archived: ["archived"],
    template: ["template"],
    closed: ["view"],
  };
  await db.rolePermission.createMany({ data: Object.entries(grants).flatMap(([r, ps]) =>
    ps.map(p => ({ roleId: id("r-" + r), permissionId: id("p-" + p) }))) });
  const assignment = (user: string, roleKey: string, tenantId: string | null): Prisma.UserRoleCreateManyInput => ({
    userId: id(user), roleId: id("r-" + roleKey), tenantId,
  });
  await db.userRole.createMany({ data: [
    ...["member", "inactive-member", "missing-member", "inactive-actor", "revoked"].map(user => assignment(user, "ordinary", tenant)),
    ...users.map(user => assignment(user, "platform", null)),
    assignment("member", "foreign", tenant), // inconsistent ownership must not grant
    assignment("member", "archived", tenant), assignment("member", "template", tenant),
    { ...assignment("member", "scoped", tenant), orgUnitId: id("unit"), scopeMode: "THIS_ORG_UNIT" },
    assignment("closed-member", "closed", closed), assignment("foreign-only", "foreign", foreign),
  ] });
  const override = (user: string, key: string, effect: "ALLOW" | "DENY", tenantId = tenant) => ({
    userId: id(user), tenantId, permissionId: id("p-" + key), effect,
  });
  await db.userPermissionOverride.createMany({ data: [
    override("member", "denied", "DENY"), override("member", "allowed", "ALLOW"),
    override("member", "blocked-override", "ALLOW"), override("member", "wrong-scope", "ALLOW"),
    override("member", "platform", "DENY"), override("member", "foreign", "ALLOW", foreign),
    override("inactive-member", "allowed", "ALLOW"), override("inactive-actor", "allowed", "ALLOW"),
    override("missing-member", "allowed", "ALLOW"), override("closed-member", "allowed", "ALLOW", closed),
    override("revoked", "allowed", "ALLOW"),
  ] });
}, 120_000);
afterAll(async () => { await fixture?.close(); }, 120_000);

const permission = (key: string) => id("p-" + key);
async function assertParity(user: string, tenantId: string, expected: { platform: string[]; tenant: string[] }) {
  const params = { userId: id(user), tenantId };
  const uncached = createEffectivePermissionResolver(fixture.db);
  const render = createEffectivePermissionResolver(fixture.db, { requestScoped: true });
  expect(await uncached.getEffectivePermissions(params)).toEqual(expected);
  expect(await render.getEffectivePermissions(params)).toEqual(expected);
}

describe("one-statement authenticated render permission parity", () => {
  it("keeps exact tenant grants, permanent ALLOW/DENY, and platform grants separate", async () => {
    await assertParity("member", tenant, {
      platform: [permission("platform")], tenant: [permission("allowed"), permission("view")],
    });
    const snapshot = await readRenderPermissionSnapshot(fixture.db, id("member"), tenant);
    expect(snapshot.tenantKey).toBe(tenant);
    expect(snapshot.roles.map(r => r.role.key).sort()).toEqual([id("r-ordinary"), id("r-platform")]);
    expect(snapshot.overrides.map(o => o.permission.key)).not.toContain(permission("foreign"));
    expect(await getRenderVereinsleitungNavigationAccess(fixture.db, id("member"), tenant)).toEqual({ superAdmin: false, regular: true });
  });
  it("does not grant through foreign, archived, template, org-scoped, or scope-incompatible rows", async () => {
    await assertParity("member", foreign, { platform: [permission("platform")], tenant: [] });
    await assertParity("foreign-only", tenant, { platform: [permission("platform")], tenant: [] });
    await assertParity("foreign-only", foreign, { platform: [permission("platform")], tenant: [permission("foreign")] });
    expect(await getRenderVereinsleitungNavigationAccess(fixture.db, id("member"), foreign)).toEqual({ superAdmin: false, regular: false });
  });
  it("gates tenant rights on a live membership and active tenant, while inactive accounts have no rights", async () => {
    for (const [user, target] of [["inactive-member", tenant], ["missing-member", tenant], ["closed-member", closed]]) {
      await assertParity(user, target, { platform: [permission("platform")], tenant: [] });
      const snapshot = await readRenderPermissionSnapshot(fixture.db, id(user), target);
      expect(snapshot.membershipId).toBeNull();
      expect(snapshot.overrides).toEqual([]);
      expect(await getRenderVereinsleitungNavigationAccess(fixture.db, id(user), target)).toEqual({ superAdmin: false, regular: false });
    }
    for (const user of ["inactive-actor", "absent"]) {
      await assertParity(user, tenant, { platform: [], tenant: [] });
      expect((await readRenderPermissionSnapshot(fixture.db, id(user), tenant)).roles).toEqual([]);
    }
  });
  it("observes a synthetic membership revocation on a new uncached read", async () => {
    await assertParity("revoked", tenant, {
      platform: [permission("platform")], tenant: [permission("allowed"), permission("denied"), permission("view")],
    });
    await fixture.db.tenantMembership.update({ where: { tenantId_userId: { tenantId: tenant, userId: id("revoked") } }, data: { isActive: false } });
    const revoked = await readRenderPermissionSnapshot(fixture.db, id("revoked"), tenant);
    expect(revoked.membershipId).toBeNull();
    expect(revoked.overrides).toEqual([]);
    await assertParity("revoked", tenant, { platform: [permission("platform")], tenant: [] });
  });
  it("binds identity and tenant in one statement, and refuses malformed results or query errors", async () => {
    const query = vi.fn().mockResolvedValue([{ membershipId: null, tenantKey: null, roles: [], overrides: [] }]);
    const db = { $queryRaw: query } as unknown as Parameters<typeof readRenderPermissionSnapshot>[0];
    await readRenderPermissionSnapshot(db, "actor'--", "tenant'--");
    expect(query).toHaveBeenCalledOnce();
    const [pieces, ...bound] = query.mock.calls[0];
    expect(pieces.join("?")).not.toContain("actor'--");
    expect(bound).toEqual(["actor'--", "tenant'--", "tenant'--", "tenant'--", "tenant'--"]);
    query.mockResolvedValue([{ membershipId: null, tenantKey: null, roles: [], overrides: [{ userId: "actor'--" }] }]);
    await expect(readRenderPermissionSnapshot(db, "actor'--", "tenant'--")).rejects.toThrow("Invalid render permission snapshot");
    query.mockRejectedValue(new Error("DB unavailable"));
    await expect(readRenderPermissionSnapshot(db, "actor'--", "tenant'--")).rejects.toThrow("DB unavailable");
  });
});

describe("combined tenant profile and navigation-only participation projection", () => {
  it("returns the exact linked profile and guardian hint together, not a foreign or unlinked identity", async () => {
    const db = fixture.db;
    await db.person.createMany({ data: [
      { id: id("guardian-person"), tenantId: tenant, userId: id("member"), firstName: " Synthetic ", lastName: " Guardian ", imageUrl: "/fixture/avatar.webp" },
      { id: id("child-person"), tenantId: tenant, firstName: "Synthetic", lastName: "Child" },
      { id: id("foreign-guardian"), tenantId: foreign, userId: id("foreign-only"), firstName: "Foreign", lastName: "Guardian" },
      { id: id("foreign-child"), tenantId: foreign, firstName: "Foreign", lastName: "Child" },
    ] });
    await db.guardianRelationship.createMany({ data: [
      { tenantId: tenant, guardianPersonId: id("guardian-person"), childPersonId: id("child-person") },
      { tenantId: foreign, guardianPersonId: id("foreign-guardian"), childPersonId: id("foreign-child") },
    ] });
    expect(await readRenderLinkedPerson(db, tenant, id("member"))).toEqual({
      profile: { firstName: "Synthetic", lastName: "Guardian", imageUrl: "/fixture/avatar.webp" }, capable: true,
    });
    for (const [scope, user] of [[foreign, "member"], [tenant, "foreign-only"], [tenant, "missing-member"], [tenant, "member'--"]]) {
      expect(await readRenderLinkedPerson(db, scope, id(user))).toEqual({ profile: null, capable: false });
    }
    expect((await readRenderLinkedPerson(db, foreign, id("foreign-only"))).capable).toBe(true);
  });

  it("separates current squad navigation from inactive seasons and profile display", async () => {
    const db = fixture.db;
    await db.person.createMany({ data: [
      { id: id("player-person"), tenantId: tenant, userId: id("inactive-member"), firstName: " ", lastName: "Synthetic" },
      { id: id("old-player-person"), tenantId: tenant, userId: id("revoked"), firstName: " Old ", lastName: " Player " },
    ] });
    const season = await db.season.create({ data: { id: id("season"), key: id("season"), name: "Synthetic season", startDate: new Date("2026-07-01"), endDate: new Date("2027-06-30") } });
    const team = await db.team.create({ data: { id: id("team"), tenantId: tenant, name: "Synthetic team", slug: id("team"), category: "JUNIOREN" } });
    const current = await db.teamSeason.create({ data: { id: id("current-team"), teamId: team.id, seasonId: season.id, displayName: "Synthetic current", status: "ACTIVE" } });
    await db.playerSquadMember.create({ data: { teamSeasonId: current.id, personId: id("player-person") } });
    expect(await readRenderLinkedPerson(db, tenant, id("inactive-member"))).toEqual({ profile: null, capable: true });
    // The hint preserves the existing predicate; membership authority is separate.
    await db.teamSeason.update({ where: { id: current.id }, data: { status: "INACTIVE" } });
    await db.playerSquadMember.create({ data: { teamSeasonId: current.id, personId: id("old-player-person") } });
    expect(await readRenderLinkedPerson(db, tenant, id("inactive-member"))).toEqual({ profile: null, capable: false });
    expect(await readRenderLinkedPerson(db, tenant, id("revoked"))).toEqual({
      profile: { firstName: "Old", lastName: "Player", imageUrl: null }, capable: false,
    });
  });

  it("binds the exact scope in one statement and propagates invalid projections and read failures", async () => {
    const query = vi.fn().mockResolvedValue([]);
    const db = { $queryRaw: query } as unknown as Parameters<typeof readRenderLinkedPerson>[0];
    expect(await readRenderLinkedPerson(db, "tenant'--", "actor'--")).toEqual({ profile: null, capable: false });
    expect(query).toHaveBeenCalledOnce();
    const [pieces, ...bound] = query.mock.calls[0];
    expect(pieces.join("?")).not.toContain("actor'--");
    expect(bound).toEqual(["tenant'--", "tenant'--", "actor'--", "tenant'--"]);
    query.mockResolvedValue([{ firstName: "Fixture", lastName: "Member", imageUrl: null, capable: "true" }]);
    await expect(readRenderLinkedPerson(db, tenant, "actor")).rejects.toThrow("Invalid render linked person projection");
    query.mockRejectedValue(Error("DB unavailable"));
    await expect(readRenderLinkedPerson(db, tenant, "actor")).rejects.toThrow("DB unavailable");
  });
});
