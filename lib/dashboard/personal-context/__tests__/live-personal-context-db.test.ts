import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { Prisma, PrismaClient } from "@prisma/client";
import { readPersonalDashboardProjection } from "@/lib/dashboard/read-model/read";
import { personalScopeFingerprint } from "@/lib/dashboard/read-model/personal-scope-fingerprint";
import { encodePersonalDashboardReadModelPayload } from "@/lib/dashboard/read-model/payload-codec";
import { PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION } from "@/lib/dashboard/read-model/constants";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { buildTrainingActivityPresentation } from "@/lib/sporting-activity-presentation/builders";
import { accessDatabase } from "../../../../scripts/stage/access-memory.mjs";
import { resolvePersonalContext } from "../resolve-personal-context";
import { buildPersonProgrammeScope } from "@/lib/programme-engine/person-programme-scope";

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null }));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    if (!holder.db) throw new Error("Disposable DB unavailable");
    return holder.db;
  },
}));
// Keep projection's existing independent domain/branding dependencies isolated;
// actual Prisma row, identity, roster and org scope are not mocked.
vi.mock("@/lib/server/request-cache", () => ({ getTenantClubCrestUrlCached: vi.fn().mockResolvedValue(null) }));
vi.mock("@/lib/visibility/get-actor-context", () => ({ getActorContext: vi.fn().mockResolvedValue({ tenantId: "alpha", permissionKeys: ["trainings.view"], roleKeys: [], orgUnitIds: [], targetGroupIds: [] }) }));
vi.mock("@/lib/dashboard/read-model/invalidate", () => ({ schedulePersonalDashboardReadModelRebuild: vi.fn() }));
vi.mock("@/lib/dashboard/read-model/rebuild", () => ({ rebuildPersonalDashboardReadModel: vi.fn() }));
let fixture: Awaited<ReturnType<typeof accessDatabase>>;
const now = Date.now();
const yesterday = new Date(now - 86400000), tomorrow = new Date(now + 86400000);
const load = (userId = "actor", tenantId = "alpha") => resolvePersonalContext({ tenantId, userId });
const scope = async (userId = "actor") => buildPersonProgrammeScope(await load(userId));

beforeAll(async () => {
  fixture = await accessDatabase();
  const db = fixture.db;
  holder.db = db;
  await db.tenant.createMany({ data: ["alpha", "beta"].map(id => ({ id, key: id, name: id })) });
  await db.user.createMany({ data: ["actor", "other", "user-only", "disabled", "inactive-person", "revoked", "foreign"].map(id => ({
    id, email: id + "@fixture.invalid", firstName: "Synthetic", lastName: id,
    passwordHash: "fixture-not-a-login", isActive: id !== "disabled",
  })) });
  await db.tenantMembership.createMany({ data: ["actor", "other", "user-only", "disabled", "inactive-person", "revoked", "foreign"].map(userId => ({
    tenantId: userId === "foreign" ? "beta" : "alpha", userId, isActive: userId !== "revoked",
  })) });
  await db.person.createMany({ data: ["actor", "other", "disabled", "inactive-person", "revoked", "foreign"].map(userId => ({
    id: userId + "-person", userId, tenantId: userId === "foreign" ? "beta" : "alpha", firstName: "Synthetic", lastName: userId,
    isActive: userId !== "inactive-person",
  })) });
  await db.season.createMany({ data: [
    { id: "current", key: "current", name: "Current", isActive: true, startDate: yesterday, endDate: tomorrow },
    { id: "former", key: "former", name: "Former", isActive: false, startDate: new Date(now - 400 * 86400000), endDate: yesterday },
  ] });
  const units = ["primary", "secondary", "independent", "direct-user", "future", "expired", "former-org", "mixed-person", "mixed-user", "archived-unit", "disabled-root", "sibling", "foreign-unit"];
  await db.orgUnit.createMany({ data: units.map(id => ({
    id, tenantId: id === "foreign-unit" ? "beta" : "alpha", name: id, key: id,
    status: id === "disabled-root" ? "INACTIVE" as const : "ACTIVE" as const,
    archivedAt: id === "archived-unit" ? yesterday : null,
  })) });
  await db.orgUnit.create({ data: { id: "hidden-child", tenantId: "alpha", name: "Hidden", key: "hidden", parentId: "disabled-root" } });
  await db.orgUnit.create({ data: { id: "foreign-child", tenantId: "alpha", name: "Foreign parent", key: "foreign-parent", parentId: "foreign-unit" } });
  await db.orgUnitMembership.createMany({ data: [
    { orgUnitId: "primary", personId: "actor-person" },
    { orgUnitId: "direct-user", userId: "actor" },
    { orgUnitId: "direct-user", userId: "user-only" },
    { orgUnitId: "future", personId: "actor-person", startsAt: tomorrow },
    { orgUnitId: "expired", userId: "actor", endsAt: yesterday },
    { orgUnitId: "former-org", userId: "actor", seasonId: "former" },
    { orgUnitId: "mixed-person", userId: "actor", personId: "other-person" },
    { orgUnitId: "mixed-user", userId: "other", personId: "actor-person" },
    { orgUnitId: "archived-unit", userId: "actor" },
    { orgUnitId: "hidden-child", personId: "actor-person" },
    { orgUnitId: "foreign-unit", userId: "actor" },
    { orgUnitId: "foreign-child", userId: "actor" },
  ].map(row => ({ tenantId: "alpha", ...row })) });
  const teams = ["own", "second", "player", "old", "archived", "disabled-team", "role-primary", "role-secondary", "wrong-unit", "seasonless", "foreign-team", "unrelated"];
  await db.team.createMany({ data: teams.map(id => ({ id, tenantId: id === "foreign-team" ? "beta" : "alpha", slug: id, name: id,
    isActive: id !== "disabled-team", category: "JUNIOREN" })) });
  await db.teamSeason.createMany({ data: teams.map(id => ({
    id: id + "-season", teamId: id, seasonId: id === "old" ? "former" : "current", displayName: id,
    status: id === "archived" ? "ARCHIVED" as const : "ACTIVE" as const,
  })) });
  await db.teamSeason.create({ data: { id: "old-current", teamId: "old", seasonId: "current", displayName: "Current without actor" } });
  await db.teamSeasonOrgUnit.createMany({ data: [
    { teamSeasonId: "role-primary-season", orgUnitId: "primary", isPrimary: true },
    { teamSeasonId: "role-secondary-season", orgUnitId: "primary", isPrimary: true },
    { teamSeasonId: "role-secondary-season", orgUnitId: "secondary" },
    { teamSeasonId: "wrong-unit-season", orgUnitId: "primary" },
    { teamSeasonId: "seasonless-season", orgUnitId: "primary" },
    { teamSeasonId: "old-current", orgUnitId: "primary" },
  ].map(row => ({ tenantId: "alpha", ...row })) });
  await db.trainerTeamMember.createMany({ data: [
    ...["own", "second", "old", "archived", "disabled-team", "foreign-team"].map(teamId => ({ personId: "actor-person", teamSeasonId: teamId + "-season" })),
    ...["disabled", "inactive-person", "revoked", "foreign"].map(id => ({ personId: id + "-person", teamSeasonId: "own-season" })),
  ] });
  await db.playerSquadMember.createMany({ data: [
    { personId: "actor-person", teamSeasonId: "player-season" },
    { personId: "actor-person", teamSeasonId: "old-season" },
    { personId: "other-person", teamSeasonId: "unrelated-season" },
  ] });
  await db.personAssignment.createMany({ data: [
    { orgUnitId: "independent", functionKey: "VORSTANDSMITGLIED" },
    { orgUnitId: "primary", teamId: "role-primary", seasonId: "current", functionKey: "TRAINER" },
    { orgUnitId: "secondary", teamId: "role-secondary", seasonId: "current", functionKey: "SPIELER" },
    { orgUnitId: "sibling", teamId: "wrong-unit", seasonId: "current", functionKey: "TRAINER" },
    { orgUnitId: "primary", teamId: "seasonless", functionKey: "TRAINER" },
    { orgUnitId: "primary", teamId: "old", seasonId: "former", functionKey: "TRAINER" },
    { orgUnitId: "foreign-unit", teamId: "foreign-team", seasonId: "current", functionKey: "TRAINER" },
    { orgUnitId: "hidden-child", functionKey: "VORSTANDSMITGLIED" },
  ].map(row => ({ tenantId: "alpha", personId: "actor-person", ...row })) });
}, 45_000);
afterAll(async () => { if (fixture) await fixture.close(); });

it("does not project past, archived, foreign or unrelated teams into personal programme", async () => {
  const ctx = await load();
  expect(ctx.hasActiveTenantMembership).toBe(true);
  const result = buildPersonProgrammeScope(ctx);
  expect([...result.relevantTeamIds].sort()).toEqual(["own", "player", "role-primary", "role-secondary", "second"]);
  expect([...result.relevantTeamSeasonIds].sort()).toEqual(["own-season", "player-season", "role-primary-season", "role-secondary-season", "second-season"]);
  expect([...result.orgUnitIds].sort()).toEqual(["direct-user", "independent", "primary", "secondary"]);
  expect(ctx.assignments).toHaveLength(3);
  expect(ctx.teams.find(row => row.teamId === "role-secondary")?.kinds.sort()).toEqual(["PERSON_ASSIGNMENT", "PLAYER"]);
});

it("retains independent user-only org membership and no implicit roster or parent access", async () => {
  expect(await scope("user-only")).toMatchObject({ personId: null, relevantTeamIds: [], orgUnitIds: ["direct-user"] });
  expect(await scope("other")).toMatchObject({ relevantTeamIds: ["unrelated"], orgUnitIds: [] });
});

it.each(["disabled", "revoked", "foreign"])("denies inactive or foreign account %s", async userId => {
  expect(await load(userId)).toMatchObject({ personId: null, hasActiveTenantMembership: false, teams: [], assignments: [], orgUnits: [] });
});

it("does not reuse an inactive linked profile but preserves an active account", async () => {
  expect(await load("inactive-person")).toMatchObject({ personId: null, hasActiveTenantMembership: true, teams: [], assignments: [], orgUnits: [] });
});

it("does not promote an old allocation when a new current season exists", async () => {
  const previous = await fixture.db.trainerTeamMember.findMany({ where: { personId: "actor-person", status: "ACTIVE", teamSeason: { team: { tenantId: "alpha" } } }, select: { teamSeasonId: true } });
  expect(previous.map(r => r.teamSeasonId)).toContain("old-season");
  expect((await scope()).relevantTeamIds).not.toContain("old");
  expect((await scope()).relevantTeamSeasonIds).not.toContain("old-current");
});

it("updates on the next request after trainer revocation or secondary placement removal", async () => {
  const db = fixture.db;
  const trainee = { teamSeasonId: "own-season", personId: "actor-person" };
  await db.trainerTeamMember.updateMany({ where: trainee, data: { status: "ARCHIVED" } });
  const placement = { teamSeasonId: "role-secondary-season", orgUnitId: "secondary", tenantId: "alpha" };
  await db.teamSeasonOrgUnit.deleteMany({ where: placement }); // synthetic disposable fixture only
  try {
    const result = await scope();
    expect([...result.relevantTeamIds].sort()).toEqual(["player", "role-primary", "second"]);
    expect(result.orgUnitIds).not.toContain("secondary");
  } finally {
    await db.trainerTeamMember.updateMany({ where: trainee, data: { status: "ACTIVE" } });
    await db.teamSeasonOrgUnit.create({ data: placement });
  }
});

it("revoked account and archived tenant deny all context despite stored rows", async () => {
  const db = fixture.db;
  await db.tenantMembership.updateMany({ where: { tenantId: "alpha", userId: "actor" }, data: { isActive: false } });
  try { expect(await load()).toMatchObject({ hasActiveTenantMembership: false, teams: [], assignments: [], orgUnits: [] }); }
  finally { await db.tenantMembership.updateMany({ where: { tenantId: "alpha", userId: "actor" }, data: { isActive: true } }); }
  await db.tenant.update({ where: { id: "alpha" }, data: { status: "ARCHIVED" } });
  try { expect(await load()).toMatchObject({ hasActiveTenantMembership: false, teams: [], assignments: [], orgUnits: [] }); }
  finally { await db.tenant.update({ where: { id: "alpha" }, data: { status: "ACTIVE" } }); }
});

it("uses bounded model reads and withholds projections when membership is revoked mid-read", async () => {
  const db = fixture.db;
  let operations = 0;
  holder.db = db.$extends({ query: { $allModels: { async $allOperations({ args, query }) {
    operations++;
    return query(args);
  } } } }) as unknown as PrismaClient;
  try {
    expect((await scope()).relevantTeamIds).toHaveLength(5);
    expect(operations).toBe(9); // Prisma operations, not SQL count or end-to-end performance
  } finally { holder.db = db; }
  let revoked = false;
  holder.db = db.$extends({ query: { personAssignment: { async findMany({ args, query }) {
    const rows = await query(args);
    await db.tenantMembership.updateMany({ where: { tenantId: "alpha", userId: "actor" }, data: { isActive: false } });
    revoked = true;
    return rows;
  } } } }) as unknown as PrismaClient;
  try {
    expect(await load()).toMatchObject({ personId: null, hasActiveTenantMembership: false, teams: [], assignments: [], orgUnits: [] });
    expect(revoked).toBe(true);
  } finally {
    holder.db = db;
    await db.tenantMembership.updateMany({ where: { tenantId: "alpha", userId: "actor" }, data: { isActive: true } });
  }
});

it("withholds a real fresh persisted programme on roster revocation without waiting for invalidation", async () => {
  const db = fixture.db;
  const keys = [PERMISSIONS.TRAININGS_VIEW];
  const startAt = new Date();
  const payloadJson = encodePersonalDashboardReadModelPayload({
    v: PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION,
    scopeHints: { hasActiveTenantMembership: true, hasLinkedPerson: true, participationNavCapable: false, requirementRecipientCapable: false,
      currentScopeFingerprint: personalScopeFingerprint(await load(), keys) },
    programme: { supported: true, items: [{ id: "training-session:synthetic", sourceType: "TRAINING", startsAt: startAt, title: "Synthetic own training", typeLabel: "Training", ariaLabel: "Training", deepLink: "/training/synthetic",
      activityPresentation: buildTrainingActivityPresentation({ resourceKey: "training-session:synthetic", title: "Synthetic own training", typeLabel: "Training", startAt }) }] },
    personalWork: { attentionItems: [], attentionTotalCount: 0, viewAllHref: null, operationalSourcesDegraded: false, taskCount: 0, taskPreview: [] },
  });
  await db.personalDashboardReadModel.create({ data: { tenantId: "alpha", userId: "actor", personId: "actor-person",
    projectionVersion: PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION, payloadJson: payloadJson as Prisma.InputJsonObject,
    horizonStart: yesterday, horizonEnd: tomorrow } });
  const read = () => readPersonalDashboardProjection({ tenantId: "alpha", userId: "actor", permissionKeys: keys,
    fmtCfg: { locale: "de-CH", timezone: "Europe/Zurich" }, now: startAt });
  const first = await read();
  expect(first.status).toBe("hit");
  if (first.status === "hit") expect(first.data.programmeItems[0]?.title).toBe("Synthetic own training");
  const trainer = { teamSeasonId: "own-season", personId: "actor-person" };
  await db.trainerTeamMember.updateMany({ where: trainer, data: { status: "ARCHIVED" } });
  try {
    expect(await read()).toEqual({ status: "miss", reason: "scope_changed" });
    // No background job or projection edit was needed to withhold the old row.
    expect(await db.personalDashboardReadModel.count({ where: { tenantId: "alpha", userId: "actor" } })).toBe(1);
  } finally { await db.trainerTeamMember.updateMany({ where: trainer, data: { status: "ACTIVE" } }); }
});
