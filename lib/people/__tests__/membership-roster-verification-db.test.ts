import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { accessMigratedDatabase } from "../../../scripts/stage/access-memory.mjs";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS } from "../membership-category-access";
import { initializeMembershipCategories, listMembershipCategories, mutateMembershipCategory } from "../membership-category-service";
import { MEMBERSHIP_STARTER_TYPES, membershipCategoryPaint, parseCategoryInput } from "../membership-category-policy";
import { suggestMembershipCategory } from "../membership-category-suggestion";
import { getTeamPlacementMembershipDefault, setTeamPlacementMembershipDefault } from "../team-placement-membership-default";
import { assignRosterPrimary, readRosterPrimaries } from "@/lib/teams/roster-primary";

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null }));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    if (!holder.db) throw new Error("Disposable fixture is not ready");
    return holder.db;
  },
}));
const tenant = { id: "verify-alpha", key: "verify-alpha" };
const actor = { id: "verify-admin", activeTenantId: tenant.id };
const reader = { id: "verify-reader", activeTenantId: tenant.id };
const personId = "verify-player";
const scope = { teamId: "verify-red", teamSeasonId: "verify-red-season" };
const period = { tenantId: tenant.id, seasonId: "verify-season" };
let fixture: Awaited<ReturnType<typeof accessMigratedDatabase>>;
let inheritedId: string;
let explicitId: string;
let overrideId: string;
let foreignId: string;

beforeAll(async () => {
  fixture = await accessMigratedDatabase();
  holder.db = fixture.db;
  const db = fixture.db;
  await db.tenant.createMany({ data: [tenant.id, "verify-beta"].map(id => ({ id, key: id, name: "Synthetic club" })) });
  await db.user.createMany({ data: [actor.id, reader.id].map(id => ({ id, email: id + "@fixture.invalid", firstName: "Synthetic", lastName: id, passwordHash: "not-a-login" })) });
  await db.tenantMembership.createMany({ data: [actor.id, reader.id].map(userId => ({ tenantId: tenant.id, userId })) });
  const role = await db.role.create({ data: { tenantId: tenant.id, scope: "TENANT", key: "verify-taxonomy-admin", name: "Synthetic taxonomy admin" } });
  for (const key of [...MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS, PERMISSIONS.TEAMS_MANAGE]) {
    const permission = await db.permission.upsert({ where: { key }, update: {}, create: { key, name: key, module: "PEOPLE", scope: "TENANT" } });
    await db.rolePermission.create({ data: { roleId: role.id, permissionId: permission.id } });
  }
  await db.userRole.create({ data: { userId: actor.id, tenantId: tenant.id, roleId: role.id } });
  const starter = await initializeMembershipCategories(tenant.id, actor, MEMBERSHIP_STARTER_TYPES);
  if (!starter.ok) throw new Error(starter.error);
  inheritedId = starter.categories.find(row => row.legacyType === "ACTIVE_MEMBER")!.id;
  explicitId = starter.categories.find(row => row.legacyType === "PASSIVE_MEMBER")!.id;
  overrideId = starter.categories.find(row => row.legacyType === "HONORARY_MEMBER")!.id;
  foreignId = (await db.membershipCategory.create({ data: { tenantId: "verify-beta", name: "Synthetic foreign", normalizedName: "synthetic foreign", colorHex: "#2467A0", legacyType: "OTHER" } })).id;
  await db.person.create({ data: { id: personId, tenantId: tenant.id, firstName: "Synthetic", lastName: "Player", isPlayer: true } });
  await db.personMembership.create({ data: { id: "verify-explicit", tenantId: tenant.id, personId, categoryId: explicitId, membershipType: "PASSIVE_MEMBER", startsAt: new Date("2026-07-01") } });
  await db.season.createMany({ data: [
    { id: period.seasonId, key: period.seasonId, name: "Synthetic current", isActive: true, startDate: new Date("2026-07-01"), endDate: new Date("2027-06-30") },
    { id: "verify-next", key: "verify-next", name: "Synthetic future", isActive: false, startDate: new Date("2027-07-01"), endDate: new Date("2028-06-30") },
  ] });
  await db.team.createMany({ data: [scope.teamId, "verify-blue"].map(id => ({ id, slug: id, name: id, tenantId: tenant.id, category: "JUNIOREN" })) });
  await db.teamSeason.createMany({ data: [
    { id: scope.teamSeasonId, teamId: scope.teamId, seasonId: period.seasonId, displayName: "Red" },
    { id: "verify-blue-season", teamId: "verify-blue", seasonId: period.seasonId, displayName: "Blue" },
    { id: "verify-red-next", teamId: scope.teamId, seasonId: "verify-next", displayName: "Red future" },
  ] });
  await db.orgUnit.create({ data: { id: "verify-unit", tenantId: tenant.id, key: "verify-unit", name: "Synthetic section", defaultMembershipCategoryId: inheritedId } });
  await db.teamSeasonOrgUnit.create({ data: { id: "verify-placement", tenantId: tenant.id, teamSeasonId: scope.teamSeasonId, orgUnitId: "verify-unit", isPrimary: true } });
  await db.playerSquadMember.createMany({ data: [scope.teamSeasonId, "verify-blue-season"].map(teamSeasonId => ({ teamSeasonId, personId })) });
  await db.$transaction(tx => assignRosterPrimary(tx, { ...period, teamSeasonId: scope.teamSeasonId, personId }));
}, 120_000);
afterAll(async () => { if (fixture) await fixture.close(); });

describe("CR035/036/037/044 real migrated membership and roster verification", () => {
  it("initializes an own-tenant catalogue exactly once and preserves foreign rows", async () => {
    expect(fixture.applied).toBeGreaterThan(300);
    expect((await listMembershipCategories(tenant.id)).map(row => row.name).sort()).toEqual(MEMBERSHIP_STARTER_TYPES.map(row => row.name).sort());
    expect(await initializeMembershipCategories(tenant.id, actor, MEMBERSHIP_STARTER_TYPES)).toMatchObject({ ok: false, status: 409 });
    expect(await mutateMembershipCategory(tenant.id, actor, { type: "archive", id: foreignId, version: "unknown" })).toMatchObject({ status: 404 });
    expect(await mutateMembershipCategory(tenant.id, reader, { type: "create", legacyType: "OTHER", values: parseCategoryInput({ name: "Synthetic denied", colorHex: "#ABCDEF" })! })).toMatchObject({ status: 403 });
    expect(await fixture.db.membershipCategory.count({ where: { tenantId: "verify-beta" } })).toBe(1);
  });

  it("persists normalized custom type, accessible paint, rename, archived version and restore with atomic audit", async () => {
    const values = parseCategoryInput({ name: "  Synthetic  custom ", colorHex: "#e9b786" })!;
    const created = await mutateMembershipCategory(tenant.id, actor, { type: "create", values, legacyType: "OTHER" });
    if (!created.ok) throw new Error(created.error);
    expect(created.category).toMatchObject({ name: "Synthetic custom", colorHex: "#E9B786" });
    expect(membershipCategoryPaint(created.category.colorHex)).toEqual({ backgroundColor: "#E9B786", color: "#000000" });
    expect(await mutateMembershipCategory(tenant.id, actor, { type: "create", values, legacyType: "OTHER" })).toMatchObject({ status: 409 });
    const id = created.category.id;
    const edited = await mutateMembershipCategory(tenant.id, actor, { type: "edit", id, version: created.category.updatedAt.toISOString(), values: parseCategoryInput({ name: "Synthetic renamed", colorHex: "#123456" })! });
    if (!edited.ok) throw new Error(edited.error);
    expect(membershipCategoryPaint(edited.category.colorHex)).toEqual({ backgroundColor: "#123456", color: "#FFFFFF" });
    expect(await mutateMembershipCategory(tenant.id, actor, { type: "archive", id, version: "stale" })).toMatchObject({ status: 409 });
    const archived = await mutateMembershipCategory(tenant.id, actor, { type: "archive", id, version: edited.category.updatedAt.toISOString() });
    if (!archived.ok) throw new Error(archived.error);
    expect(archived.category.archivedAt).toBeInstanceOf(Date);
    const restored = await mutateMembershipCategory(tenant.id, actor, { type: "restore", id, version: archived.category.updatedAt.toISOString() });
    expect(restored).toMatchObject({ ok: true, category: { name: "Synthetic renamed", colorHex: "#123456", archivedAt: null } });
    expect(await fixture.db.auditLog.count({ where: { tenantId: tenant.id, entityId: id, actorUserId: actor.id } })).toBe(4);
  });

  it("reads the exact published/current primary team default; rejects foreign and stale overrides without changing explicit membership", async () => {
    const db = fixture.db;
    expect(await suggestMembershipCategory(tenant.id, personId)).toMatchObject({ categoryId: inheritedId, source: "organisation" });
    expect(await suggestMembershipCategory("verify-beta", personId)).toBeNull();
    expect(await getTeamPlacementMembershipDefault(tenant, reader, scope)).toMatchObject({ status: 403 });
    expect(await setTeamPlacementMembershipDefault(tenant, actor, scope, { orgUnitId: "verify-unit", categoryId: foreignId, expectedCategoryId: null })).toMatchObject({ status: 404 });
    expect(await setTeamPlacementMembershipDefault(tenant, actor, scope, { orgUnitId: "verify-unit", categoryId: overrideId, expectedCategoryId: null })).toMatchObject({ ok: true });
    expect(await suggestMembershipCategory(tenant.id, personId)).toMatchObject({ categoryId: overrideId, source: "team" });
    expect(await setTeamPlacementMembershipDefault(tenant, actor, scope, { orgUnitId: "verify-unit", categoryId: inheritedId, expectedCategoryId: null })).toMatchObject({ status: 409 });
    const row = await db.membershipCategory.findUniqueOrThrow({ where: { id: overrideId } });
    const archived = await mutateMembershipCategory(tenant.id, actor, { type: "archive", id: overrideId, version: row.updatedAt.toISOString() });
    expect(archived.ok).toBe(true);
    expect(await suggestMembershipCategory(tenant.id, personId)).toBeNull();
    expect(await db.personMembership.findUniqueOrThrow({ where: { id: "verify-explicit" } })).toMatchObject({ categoryId: explicitId, membershipType: "PASSIVE_MEMBER", status: "ACTIVE" });
    expect(await db.auditLog.count({ where: { tenantId: tenant.id, entityId: "verify-placement", action: "TEAM_PLACEMENT_MEMBERSHIP_DEFAULT_UPDATED" } })).toBe(1);
  });

  it("keeps private draft storage separate and preserves secondary roster rows on explicit primary transfer", async () => {
    const db = fixture.db;
    await db.rosterPlanDraft.create({ data: { tenantId: tenant.id, ownerId: actor.id, fromSeasonId: period.seasonId, toSeasonId: "verify-next", proposals: [{ personId, teamSeasonId: "verify-red-next" }] } });
    expect(await db.playerSquadMember.count({ where: { personId, teamSeasonId: "verify-red-next" } })).toBe(0);
    expect(await readRosterPrimaries(db, period, [personId])).toMatchObject([{ teamSeasonId: scope.teamSeasonId, available: true }]);
    await db.$transaction(tx => assignRosterPrimary(tx, { ...period, teamSeasonId: "verify-blue-season", personId }));
    expect(await readRosterPrimaries(db, period, [personId])).toMatchObject([{ teamSeasonId: "verify-blue-season", available: true }]);
    expect(await db.playerSquadMember.count({ where: { personId } })).toBe(2);
    expect(await suggestMembershipCategory(tenant.id, personId)).toBeNull();
    expect(await db.personMembership.findUniqueOrThrow({ where: { id: "verify-explicit" } })).toMatchObject({ categoryId: explicitId, membershipType: "PASSIVE_MEMBER" });
  });
});
