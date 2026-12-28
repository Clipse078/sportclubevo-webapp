import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { resolveMatchSquadAccess } from "../auth";
import { resolvePlayerReleaseAccess, resolvePlayerReleaseTargetViewAccess } from "../player-release-auth";
import { resolveInboundPlayerReleaseRouteAccess } from "../player-release-route-access";
import { hasCurrentTrainerAllocation } from "@/lib/teams/current-trainer-scope";
import { resolveTargetTeamTrainerRecipientUserIds } from "../player-release-target-trainer-recipients";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null, auth: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    if (!holder.db) throw new Error("Disposable DB unavailable");
    return holder.db;
  },
}));
vi.mock("@/auth", () => ({ auth: holder.auth }));
vi.mock("@/lib/tenants/active-tenant", () => ({
  getActiveTenant: async () => ({ id: "alpha", key: "alpha", timezone: "Europe/Zurich" }),
}));

let fixture: Awaited<ReturnType<typeof accessDatabase>>;
const input = (userId = "coach", teamId = "own", teamSeasonId = teamId + "-season") => ({
  userId, tenantId: "alpha", tenantKey: "alpha", teamId, teamSeasonId,
});
const target = (args: ReturnType<typeof input>) => resolvePlayerReleaseTargetViewAccess({
  ...args, targetTeamId: args.teamId, targetTeamSeasonId: args.teamSeasonId,
});

beforeAll(async () => {
  fixture = await accessDatabase();
  const db = fixture.db;
  holder.db = db;
  await db.tenant.createMany({ data: ["alpha", "beta"].map(id => ({ id, key: id, name: id })) });
  const users = ["coach", "reader", "manager", "parent", "revoked", "disabled-user", "disabled-person", "foreign-user", "staff"];
  await db.user.createMany({ data: users.map(id => ({
    id, email: id + "@fixture.invalid", firstName: "Synthetic", lastName: id,
    passwordHash: "fixture-not-a-login", isActive: id !== "disabled-user",
  })) });
  await db.tenantMembership.createMany({ data: users.map(userId => ({
    tenantId: userId === "foreign-user" ? "beta" : "alpha",
    userId, isActive: userId !== "revoked",
  })) });
  await db.person.createMany({ data: users.filter(id => !["reader", "manager"].includes(id)).map(id => ({
    id: id + "-person", userId: id, tenantId: id === "foreign-user" ? "beta" : "alpha",
    firstName: "Synthetic", lastName: id, isActive: id !== "disabled-person",
  })) });
  const now = Date.now();
  await db.season.createMany({ data: [
    { id: "current", key: "current", name: "Current", isActive: true, startDate: new Date(now - 86400000), endDate: new Date(now + 86400000) },
    { id: "former", key: "former", name: "Former", isActive: false, startDate: new Date(now - 400 * 86400000), endDate: new Date(now - 86400000) },
  ] });
  const teams = ["own", "second", "unrelated", "old", "archived", "disabled", "foreign"];
  await db.team.createMany({ data: teams.map(id => ({
    id, tenantId: id === "foreign" ? "beta" : "alpha", slug: id, name: id,
    isActive: id !== "disabled", category: "JUNIOREN",
  })) });
  await db.teamSeason.createMany({ data: teams.map(id => ({
    id: id + "-season", teamId: id, seasonId: id === "old" ? "former" : "current",
    displayName: id, status: id === "archived" ? "ARCHIVED" as const : "ACTIVE" as const,
  })) });
  await db.teamSeason.create({ data: { id: "old-current", teamId: "old", seasonId: "current", displayName: "Current with no trainer" } });
  await db.trainerTeamMember.createMany({ data: [
    ...["own", "second", "old", "archived", "disabled", "foreign"].map(teamId => ({
      teamSeasonId: teamId + "-season", personId: "coach-person",
    })),
    ...["revoked", "disabled-user", "disabled-person", "foreign-user"].map(id => ({
      teamSeasonId: "own-season", personId: id + "-person",
    })),
  ] });
  await db.playerSquadMember.create({ data: { teamSeasonId: "own-season", personId: "parent-person" } });
  await db.teamStaffAssignment.create({ data: { teamSeasonId: "own-season", personId: "staff-person", role: "TRAINER",
    recordAttendance: true, readDocuments: true, updatedBy: "fixture" } });
  for (const [id, key] of [["reader", PERMISSIONS.EVENTS_VIEW], ["manager", PERMISSIONS.EVENTS_MANAGE]]) {
    await db.permission.create({ data: { id, key, name: key, module: "EVENTS", scope: "TENANT" } });
    await db.role.create({ data: { id, tenantId: "alpha", scope: "TENANT", key: id, name: id } });
    await db.rolePermission.create({ data: { roleId: id, permissionId: id } });
    await db.userRole.create({ data: { userId: id, roleId: id, tenantId: "alpha" } });
  }
}, 45_000);
afterAll(async () => { if (fixture) await fixture.close(); });

it.each(["own", "second"])("preserves exact current trainer management for %s", async teamId => {
  const args = input("coach", teamId);
  expect(await hasCurrentTrainerAllocation(args)).toBe(true);
  expect(await resolveMatchSquadAccess(args)).toMatchObject({ canEdit: true, canViewPlanningNotes: true });
  expect(await resolvePlayerReleaseAccess(args)).toMatchObject({ canManageSource: true, canViewSource: true });
  expect(await target(args)).toBe(true);
});

it.each([
  ["coach", "unrelated", "unrelated-season"],
  ["coach", "old", "old-season"],
  ["coach", "old", "old-current"],
  ["coach", "archived", "archived-season"],
  ["coach", "disabled", "disabled-season"],
  ["coach", "foreign", "foreign-season"],
  ["coach", "own", "second-season"],
  ["revoked", "own", "own-season"],
  ["disabled-user", "own", "own-season"],
  ["disabled-person", "own", "own-season"],
  ["foreign-user", "own", "own-season"],
  ["parent", "own", "own-season"],
  ["staff", "own", "own-season"],
])("denies %s without a live exact trainer allocation (%s/%s)", async (userId, teamId, teamSeasonId) => {
  const args = input(userId, teamId, teamSeasonId);
  expect(await hasCurrentTrainerAllocation(args)).toBe(false);
  expect(await resolveMatchSquadAccess(args)).toBeNull();
  expect(await resolvePlayerReleaseAccess(args)).toBeNull();
  expect(await target(args)).toBe(false);
});

it("preserves independent tenant coordinator and reader permissions, including historical records", async () => {
  const reader = input("reader", "old");
  const manager = input("manager", "old");
  expect(await resolveMatchSquadAccess(reader)).toMatchObject({ canView: true, canEdit: false, canViewPlanningNotes: false });
  expect(await resolvePlayerReleaseAccess(reader)).toMatchObject({ canViewSource: true, canManageSource: false });
  expect(await resolveMatchSquadAccess(manager)).toMatchObject({ canView: true, canEdit: true, canViewPlanningNotes: false });
  expect(await resolvePlayerReleaseAccess(manager)).toMatchObject({ canViewSource: true, canManageSource: true });
  expect(await target(reader)).toBe(true);
  expect(await target(manager)).toBe(true);
  expect(await target({ ...manager, tenantKey: "other" })).toBe(false);
});

it("denies subsequent requests after live roster or membership revocation without affecting an independent team", async () => {
  const db = fixture.db;
  const args = input();
  await db.trainerTeamMember.update({ where: { teamSeasonId_personId: { teamSeasonId: "own-season", personId: "coach-person" } }, data: { status: "INACTIVE" } });
  try {
    expect(await resolveMatchSquadAccess(args)).toBeNull();
    expect(await resolvePlayerReleaseAccess(args)).toBeNull();
    expect(await target(args)).toBe(false);
    expect(await target(input("coach", "second"))).toBe(true);
    await db.tenantMembership.updateMany({ where: { tenantId: "alpha", userId: "coach" }, data: { isActive: false } });
    expect(await resolveMatchSquadAccess(input("coach", "second"))).toBeNull();
    expect(await target(input("coach", "second"))).toBe(false);
  } finally {
    await db.tenantMembership.updateMany({ where: { tenantId: "alpha", userId: "coach" }, data: { isActive: true } });
    await db.trainerTeamMember.update({ where: { teamSeasonId_personId: { teamSeasonId: "own-season", personId: "coach-person" } }, data: { status: "ACTIVE" } });
  }
});

it("route guard binds both nested path parameters before allowing inbound releases", async () => {
  holder.auth.mockResolvedValue({ user: { id: "coach", activeTenantId: "alpha" } });
  expect(await resolveInboundPlayerReleaseRouteAccess({ teamId: "own", teamSeasonId: "own-season" })).toMatchObject({ ok: true });
  const differentTeamPath = await resolveInboundPlayerReleaseRouteAccess({ teamId: "unrelated", teamSeasonId: "own-season" });
  expect(differentTeamPath).toMatchObject({ ok: false });
  const historical = await resolveInboundPlayerReleaseRouteAccess({ teamId: "old", teamSeasonId: "old-season" });
  expect(historical).toMatchObject({ ok: false });
});

it("recipient projection excludes stale/foreign/revoked trainer identities before any notification is produced", async () => {
  const db = fixture.db;
  await db.person.create({ data: { id: "unlinked", tenantId: "alpha", firstName: "Synthetic", lastName: "Unlinked" } });
  await db.trainerTeamMember.create({ data: { teamSeasonId: "own-season", personId: "unlinked" } });
  const recipients = (targetTeamSeasonId: string, excludeUserIds?: string[]) =>
    resolveTargetTeamTrainerRecipientUserIds({ tenantId: "alpha", targetTeamSeasonId, excludeUserIds });
  const result = await recipients("own-season");
  expect(result.recipientUserIds).toEqual(["coach"]);
  expect(result.trainersWithoutUserAccount).toBe(1);
  expect((await recipients("own-season", ["coach"])).recipientUserIds).toEqual([]);
  for (const seasonId of ["old-season", "old-current", "disabled-season", "archived-season", "foreign-season", "unrelated-season"]) {
    expect((await recipients(seasonId)).recipientUserIds).toEqual([]);
  }
  await db.tenantMembership.updateMany({ where: { tenantId: "alpha", userId: "coach" }, data: { isActive: false } });
  try {
    expect((await recipients("own-season")).recipientUserIds).toEqual([]);
  } finally {
    await db.tenantMembership.updateMany({ where: { tenantId: "alpha", userId: "coach" }, data: { isActive: true } });
  }
});

it("does not promote an organisation-scoped role into a tenant-wide squad grant", async () => {
  const db = fixture.db;
  await db.orgUnit.create({ data: { id: "unit", tenantId: "alpha", key: "unit", name: "Unit" } });
  await db.userRole.create({ data: { userId: "parent", roleId: "manager", tenantId: "alpha", orgUnitId: "unit", scopeMode: "THIS_ORG_UNIT" } });
  expect(await resolveMatchSquadAccess(input("parent"))).toBeNull();
  expect(await resolvePlayerReleaseAccess(input("parent"))).toBeNull();
  expect(await target(input("parent"))).toBe(false);
});

it("denies an archived tenant even when historical grants exist", async () => {
  const db = fixture.db;
  await db.tenant.update({ where: { id: "alpha" }, data: { status: "ARCHIVED" } });
  try {
    expect(await resolveMatchSquadAccess(input("manager"))).toBeNull();
    expect(await resolvePlayerReleaseAccess(input("coach"))).toBeNull();
    expect(await target(input("coach"))).toBe(false);
  } finally {
    await db.tenant.update({ where: { id: "alpha" }, data: { status: "ACTIVE" } });
  }
});

it("reproduces the prior roster-only permission defect and compares live allocation query timings", async () => {
  const db = fixture.db;
  // Exact former trainer-specific lookup; excludes the unchanged role checks.
  const prior = async (args: ReturnType<typeof input>) => {
    const person = await db.person.findFirst({ where: { userId: args.userId, tenantId: args.tenantId, isActive: true }, select: { id: true } });
    return !!person && !!await db.trainerTeamMember.findFirst({
      where: { teamSeasonId: args.teamSeasonId, personId: person.id, status: "ACTIVE" }, select: { id: true },
    });
  };
  for (const args of [input("coach", "old"), input("revoked"), input("disabled-user")]) {
    expect(await prior(args)).toBe(true);
    expect(await hasCurrentTrainerAllocation(args)).toBe(false);
  }
  const args = input();
  const oldMs: number[] = [], newMs: number[] = [];
  for (let i = 0; i < 30; i++) {
    const samples = i % 2 ? [[hasCurrentTrainerAllocation, newMs], [prior, oldMs]] as const :
      [[prior, oldMs], [hasCurrentTrainerAllocation, newMs]] as const;
    for (const [run, times] of samples) {
      const start = performance.now();
      expect(await run(args)).toBe(true);
      times.push(performance.now() - start);
    }
  }
  const summarize = (values: number[]) => {
    const sorted = [...values].sort((a, b) => a - b);
    return { median: +sorted[15].toFixed(2), p75: +sorted[22].toFixed(2), worst: +sorted[29].toFixed(2) };
  };
  console.info("Local synthetic trainer allocation only, ms (30 alternating warm samples):", JSON.stringify({ baseline: summarize(oldMs), candidate: summarize(newMs) }));
});
