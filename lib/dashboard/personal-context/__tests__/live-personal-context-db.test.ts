import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { Prisma, PrismaClient } from "@prisma/client";
import { readPersonalDashboardProjection } from "@/lib/dashboard/read-model/read";
import { loadLivePersonalParticipationScope } from "@/lib/dashboard/read-model/personal-participation-scope";
import { loadAttendanceObligationCandidates } from "@/lib/personal-actions/sources/attendance-obligations";
import { personalScopeFingerprint } from "@/lib/dashboard/read-model/personal-scope-fingerprint";
import { encodePersonalDashboardReadModelPayload } from "@/lib/dashboard/read-model/payload-codec";
import { PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION } from "@/lib/dashboard/read-model/constants";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { buildTrainingActivityPresentation } from "@/lib/sporting-activity-presentation/builders";
import { accessDatabase } from "../../../../scripts/stage/access-memory.mjs";
import { resolvePersonalContext, resolvePersonalContextFresh } from "../resolve-personal-context";
import { buildPersonProgrammeScope } from "@/lib/programme-engine/person-programme-scope";
import { queryProgramme } from "@/lib/programme-engine/query-programme";
import { programmeItemsToPersonalProgrammeItems } from "@/lib/programme-engine/programme-item-personal-adapter";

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
  const childId = "synthetic-family-child";
  const roster = { personId: childId, teamSeasonId: "unrelated-season" };
  await db.person.create({ data: { id: childId, tenantId: "alpha", firstName: "Synthetic", lastName: "Child",
    isPlayer: true, dateOfBirth: new Date("2020-01-01") } });
  await db.playerSquadMember.createMany({ data: [roster,
    { personId: childId, teamSeasonId: "old-season" },
    { personId: childId, teamSeasonId: "archived-season" },
    { personId: childId, teamSeasonId: "disabled-team-season" },
    { personId: childId, teamSeasonId: "foreign-team-season" },
    { personId: childId, teamSeasonId: "player-season", status: "INACTIVE" },
  ] });
  const series = [
    { id: "persist-own", teamSeasonId: "own-season", planningStage: "APPROVED" as const },
    { id: "persist-second", teamSeasonId: "second-season", planningStage: "APPROVED" as const },
    { id: "persist-draft", teamSeasonId: "own-season", planningStage: "DRAFT" as const },
    { id: "persist-corrupt", teamSeasonId: "unrelated-season", planningStage: "APPROVED" as const },
  ];
  await db.trainingSeries.createMany({ data: series.map(row => ({ ...row, tenantId: "alpha", title: row.id, startsAt: "17:00", endsAt: "18:00" })) });
  await db.trainingSession.createMany({ data: series.map(row => ({
    id: row.id + "-session", trainingSeriesId: row.id, tenantId: "alpha",
    teamSeasonId: row.id === "persist-corrupt" ? "own-season" : row.teamSeasonId,
    date: new Date(now), weekday: "MONDAY" as const, startAt: new Date(now), endAt: new Date(now + 3600000), timezone: "UTC",
  })) });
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
  let raw = 0;
  holder.db = db.$extends({ query: { async $queryRaw({ args, query }) {
    raw++;
    return query(args);
  }, $allModels: { async $allOperations({ args, query }) {
    operations++;
    return query(args);
  } } } }) as unknown as PrismaClient;
  try {
    expect((await scope()).relevantTeamIds).toHaveLength(5);
    expect(operations).toBe(4); // Four relationship queries.
    expect(raw).toBe(2); // Initial and final single-statement identity.
    operations = raw = 0;
    const context = await load();
    operations = raw = 0;
    expect(await resolvePersonalContextFresh(context)).toEqual(context);
    expect(operations).toBe(4);
    expect(raw).toBe(1);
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
      currentScopeFingerprint: personalScopeFingerprint(await load(), keys, (await loadLivePersonalParticipationScope(await load()))!) },
    programme: { supported: true, items: [{ id: "training-session:persist-own-session", sourceType: "TRAINING", programmeScopeTeamId: "own", startsAt: startAt, title: "Synthetic own training", typeLabel: "Training", ariaLabel: "Training", deepLink: "/training/synthetic",
      activityPresentation: buildTrainingActivityPresentation({ resourceKey: "training-session:persist-own-session", title: "Synthetic own training", typeLabel: "Training", startAt }) }] },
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

it("excludes draft and misowned trainings from fresh personal programme but preserves independent planning scope", async () => {
  const common = {
    tenantId: "alpha", userId: "actor", timeZone: "UTC",
    from: yesterday, to: tomorrow, permissionKeys: [PERMISSIONS.TRAININGS_VIEW],
    filters: { activityKinds: ["TRAINING"] as const },
  };
  const result = await queryProgramme({ ...common, scope: await scope() });
  expect(result.items.map(item => item.domainId).sort()).toEqual(["persist-own-session", "persist-second-session"]);
  const planner = await queryProgramme({ ...common, permissionKeys: [PERMISSIONS.TRAININGS_MANAGE],
    scope: { kind: "TEAM", teamId: "own", teamSeasonId: "own-season", orgUnitId: null } });
  expect(planner.items.map(item => item.domainId)).toContain("persist-draft-session");
  // A published but cancelled occurrence remains visible for information;
  // separate participant request eligibility is scheduled-only.
  await fixture.db.trainingSession.update({ where: { id: "persist-own-session" }, data: { status: "CANCELLED" } });
  try {
    const cancelled = await queryProgramme({ ...common, scope: await scope() });
    expect(cancelled.items.find(item => item.domainId === "persist-own-session")?.status).toBe("cancelled");
  } finally { await fixture.db.trainingSession.update({ where: { id: "persist-own-session" }, data: { status: "SCHEDULED" } }); }
});

it("revalidates each cached training resource and retains an unrelated valid row without a rebuild", async () => {
  const db = fixture.db;
  const keys = [PERMISSIONS.TRAININGS_VIEW];
  const context = await load();
  const startAt = new Date(now);
  const items = [{ series: "persist-own", team: "own" }, { series: "persist-second", team: "second" }].map(({ series, team }) => ({
    id: "training-session:" + series + "-session", sourceType: "TRAINING" as const, programmeScopeTeamId: team,
    startsAt: startAt, title: series, typeLabel: "Training", ariaLabel: series, deepLink: "/training/" + series,
    activityPresentation: buildTrainingActivityPresentation({ resourceKey: "training-session:" + series + "-session", title: series, typeLabel: "Training", startAt }),
  }));
  const payloadJson = encodePersonalDashboardReadModelPayload({
    v: PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION,
    scopeHints: { hasActiveTenantMembership: true, hasLinkedPerson: true, participationNavCapable: false, requirementRecipientCapable: false,
      currentScopeFingerprint: personalScopeFingerprint(context, keys, (await loadLivePersonalParticipationScope(context))!) },
    programme: { supported: true, items },
    personalWork: { attentionItems: [], attentionTotalCount: 0, viewAllHref: null, operationalSourcesDegraded: false, taskCount: 0, taskPreview: [] },
  });
  const where = { tenantId_userId: { tenantId: "alpha", userId: "actor" } };
  await db.personalDashboardReadModel.upsert({ where,
    create: { tenantId: "alpha", userId: "actor", personId: "actor-person", projectionVersion: PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION,
      payloadJson: payloadJson as Prisma.InputJsonObject, horizonStart: yesterday, horizonEnd: tomorrow },
    update: { payloadJson: payloadJson as Prisma.InputJsonObject } });
  const read = () => readPersonalDashboardProjection({ tenantId: "alpha", userId: "actor", permissionKeys: keys,
    fmtCfg: { locale: "de-CH", timezone: "Europe/Zurich" }, now: startAt });
  const ids = async () => {
    const result = await read();
    expect(result.status).toBe("hit");
    return result.status === "hit" ? result.data.programmeItems.map(item => item.id).sort() : [];
  };
  expect(await ids()).toEqual(["training-session:persist-own-session", "training-session:persist-second-session"]);
  // Warm and fresh actual local DB workload; model operations, not hosted SQL.
  const counts: Record<string, number> = {};
  holder.db = db.$extends({ query: { async $queryRaw({ args, query }) {
    counts.raw = (counts.raw ?? 0) + 1;
    return query(args);
  }, $allModels: { async $allOperations({ model, args, query }) {
    counts[model] = (counts[model] ?? 0) + 1;
    return query(args);
  } } } }) as unknown as PrismaClient;
  const liveScope = buildPersonProgrammeScope(context);
  const workloads = [
    ["warm", async () => { await ids(); }],
    ["fresh", async () => { await queryProgramme({ tenantId: "alpha", userId: "actor", timeZone: "UTC", from: yesterday, to: tomorrow,
      scope: liveScope, permissionKeys: keys, filters: { activityKinds: ["TRAINING"] } }); }],
  ] as const;
  const durations = Object.fromEntries(workloads.map(([name]) => [name, [] as number[]]));
  const operations = Object.fromEntries(workloads.map(([name]) => [name, [] as string[]]));
  try {
    for (let i = 0; i < 33; i++) {
      for (const [name, fn] of workloads) {
        for (const key of Object.keys(counts)) delete counts[key];
        const start = performance.now(); await fn();
        if (i >= 3) {
          durations[name].push(performance.now() - start);
          operations[name].push(JSON.stringify({ total: Object.values(counts).reduce((sum, n) => sum + n, 0),
            training: counts.TrainingSession ?? 0, teamSeason: counts.TeamSeason ?? 0, raw: counts.raw ?? 0 }));
        }
      }
    }
    console.info("BA local PGlite programme", JSON.stringify(Object.fromEntries(workloads.map(([name]) => {
      const ms = durations[name].sort((a, b) => a - b);
      return [name, { n: ms.length, median: +ms[14].toFixed(2), p75: +ms[22].toFixed(2), worst: +ms[29].toFixed(2), operations: [...new Set(operations[name])] }];
    }))));
    expect(new Set(operations.warm).size).toBe(1);
    expect(new Set(operations.fresh).size).toBe(1);
    // Fresh trainer/org relationship sources plus one final account/link read.
    // No meeting-specific branding lookup on this sporting-only fixture.
    expect(JSON.parse(operations.warm[0])).toEqual({ total: 17, training: 1, teamSeason: 0, raw: 3 });
    // One source read and one identity ref batch; no extra team metadata read.
    // BB/BC avoid unrelated match and tournament reads for a training-only actor.
    expect(JSON.parse(operations.fresh[0])).toEqual({ total: 5, training: 2, teamSeason: 0, raw: 0 });
  } finally { holder.db = db; }
  const own = { id: "persist-own" };
  const session = { id: "persist-own-session" };
  const onlySecond = ["training-session:persist-second-session"];
  try {
    await db.trainingSeries.update({ where: own, data: { planningStage: "DRAFT" } });
    expect(await ids()).toEqual(onlySecond);
    await db.trainingSeries.update({ where: own, data: { planningStage: "APPROVED", archivedAt: yesterday } });
    expect(await ids()).toEqual(onlySecond);
    await db.trainingSeries.update({ where: own, data: { archivedAt: null, teamSeasonId: "second-season" } });
    expect(await ids()).toEqual(onlySecond);
    await db.trainingSeries.update({ where: own, data: { teamSeasonId: "own-season", tenantId: "beta" } });
    expect(await ids()).toEqual(onlySecond);
    await db.trainingSeries.update({ where: own, data: { tenantId: "alpha" } });
    await db.trainingSession.update({ where: session, data: { status: "RECURRENCE_REMOVED" } });
    expect(await ids()).toEqual(onlySecond);
    await db.trainingSession.update({ where: session, data: { status: "SCHEDULED", teamSeasonId: "second-season" } });
    expect(await ids()).toEqual(onlySecond);
    await db.trainingSeries.update({ where: own, data: { teamSeasonId: "second-season" } });
    expect(await ids()).toEqual(onlySecond); // moved to another valid team: old cached label still denied
  } finally {
    await db.trainingSession.update({ where: session, data: { status: "SCHEDULED", teamSeasonId: "own-season" } });
    await db.trainingSeries.update({ where: own, data: { tenantId: "alpha", teamSeasonId: "own-season", archivedAt: null, planningStage: "APPROVED" } });
  }
}, 30_000); // 66 isolated local DB benchmark iterations plus the revocation matrix.

it("withholds stored family attention immediately on guardian, roster and policy changes", async () => {
  const db = fixture.db;
  const childId = "synthetic-family-child";
  const roster = { personId: childId, teamSeasonId: "unrelated-season" };
  const link = { tenantId: "alpha", childPersonId: childId, guardianPersonId: "actor-person" };
  await db.guardianRelationship.create({ data: link });
  await db.tenantCommunicationSafeguardingPolicy.create({ data: { tenantId: "alpha", guardianResponseAuthorityEnabled: true } });
  const context = await load();
  const participationScope = await loadLivePersonalParticipationScope(context);
  expect(await loadLivePersonalParticipationScope({ ...context, personId: childId })).toBeNull();
  expect(participationScope).toEqual({ personIds: expect.arrayContaining(["actor-person", childId]), rosterPairs: [[childId, "unrelated-season"]] });
  const keys = [PERMISSIONS.TRAININGS_VIEW];
  const payloadJson = encodePersonalDashboardReadModelPayload({
    v: PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION,
    scopeHints: { hasActiveTenantMembership: true, hasLinkedPerson: true, participationNavCapable: true, requirementRecipientCapable: false,
      currentScopeFingerprint: personalScopeFingerprint(context, keys, participationScope!) },
    programme: { supported: true, items: [{
      id: "training-session:persist-own-session", sourceType: "TRAINING", programmeScopeTeamId: "own",
      startsAt: new Date(now), title: "Synthetic own training", typeLabel: "Training", ariaLabel: "Training",
      deepLink: "/training/synthetic",
      activityPresentation: buildTrainingActivityPresentation({ resourceKey: "training-session:persist-own-session",
        title: "Synthetic own training", typeLabel: "Training", startAt: new Date(now) }),
    }] },
    personalWork: { attentionItems: [{ id: "synthetic-child-attention", sourceType: "ATTENDANCE_RESPONSE", title: "Synthetic child activity",
      summary: null, dueAt: null, urgency: "action_required", contextLabel: "Synthetic team", deepLink: "/dashboard",
      actionLabel: null, presentationStatus: null, urgent: false }], attentionTotalCount: 1,
      viewAllHref: null, operationalSourcesDegraded: false, taskCount: 0, taskPreview: [] },
  });
  const rowKey = { tenantId_userId: { tenantId: "alpha", userId: "actor" } };
  await db.personalDashboardReadModel.upsert({ where: rowKey,
    create: { tenantId: "alpha", userId: "actor", personId: "actor-person", projectionVersion: PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION,
      payloadJson: payloadJson as Prisma.InputJsonObject, horizonStart: yesterday, horizonEnd: tomorrow },
    update: { payloadJson: payloadJson as Prisma.InputJsonObject },
  });
  const read = () => readPersonalDashboardProjection({ tenantId: "alpha", userId: "actor", permissionKeys: keys,
    fmtCfg: { locale: "de-CH", timezone: "Europe/Zurich" }, now: new Date() });
  const first = await read();
  expect(first).toMatchObject({ status: "hit", data: { personalAttention: { totalCount: 1, items: [{ title: "Synthetic child activity" }] } } });
  await db.playerSquadMember.updateMany({ where: roster, data: { status: "ARCHIVED" } });
  expect(await read()).toEqual({ status: "miss", reason: "scope_changed" });
  await db.playerSquadMember.updateMany({ where: roster, data: { status: "ACTIVE" } });
  const policyKey = { tenantId: "alpha" };
  await db.tenantCommunicationSafeguardingPolicy.update({ where: policyKey, data: { guardianResponseAuthorityEnabled: false } });
  expect(await read()).toEqual({ status: "miss", reason: "scope_changed" });
  await db.tenantCommunicationSafeguardingPolicy.update({ where: policyKey, data: { guardianResponseAuthorityEnabled: true } });
  let revokedDuringHydration = false;
  holder.db = db.$extends({ query: { trainingSession: { async findMany({ args, query }) {
    const result = await query(args);
    await db.guardianRelationship.deleteMany({ where: link });
    revokedDuringHydration = true;
    return result;
  } } } }) as unknown as PrismaClient;
  try {
    expect(await read()).toEqual({ status: "miss", reason: "scope_changed" });
    expect(revokedDuringHydration).toBe(true);
  } finally { holder.db = db; }
  expect(await read()).toEqual({ status: "miss", reason: "scope_changed" });
  expect(await db.personalDashboardReadModel.count({ where: { tenantId: "alpha", userId: "actor" } })).toBe(1);
  // Existing valid user-only membership remains eligible with an empty scope.
  expect(await loadLivePersonalParticipationScope(await load("user-only"))).toEqual({ personIds: [], rosterPairs: [] });
});

it("only reads obligations from current active rosters and exact event ownership", async () => {
  const db = fixture.db;
  const childId = "synthetic-family-child";
  const startAt = new Date(Date.now() + 3600000);
  await db.event.createMany({ data: [
    { id: "fixture-match-legacy", teamId: "unrelated", seasonId: "current", type: "MATCH" as const, teamSeasonId: null },
    { id: "fixture-match-canonical", teamId: "unrelated", seasonId: "current", type: "MATCH" as const, teamSeasonId: "unrelated-season" },
    { id: "fixture-tournament-canonical", teamId: "unrelated", seasonId: null, type: "TOURNAMENT" as const, teamSeasonId: "unrelated-season" },
    { id: "fixture-tournament-unowned", teamId: "unrelated", seasonId: "current", type: "TOURNAMENT" as const, teamSeasonId: null },
    { id: "fixture-tournament-other", teamId: "unrelated", seasonId: "current", type: "TOURNAMENT" as const, teamSeasonId: "player-season" },
    { id: "fixture-match-other", teamId: "unrelated", seasonId: "current", type: "MATCH" as const, teamSeasonId: "player-season" },
    { id: "fixture-former", teamId: "old", seasonId: "former", type: "MATCH" as const, teamSeasonId: null },
    { id: "fixture-disabled", teamId: "disabled-team", seasonId: "current", type: "MATCH" as const, teamSeasonId: null },
    { id: "fixture-inactive", teamId: "player", seasonId: "current", type: "MATCH" as const, teamSeasonId: null },
  ].map(event => ({ ...event, tenantId: "alpha", source: "MANUAL" as const, reviewStage: "APPROVED" as const, startAt, title: "Synthetic activity" })) });
  await db.trainingSeries.createMany({ data: [
    { id: "fixture-series-valid", teamSeasonId: "unrelated-season", planningStage: "APPROVED" as const },
    { id: "fixture-series-other-team", teamSeasonId: "player-season", planningStage: "APPROVED" as const },
    { id: "fixture-series-draft", teamSeasonId: "unrelated-season", planningStage: "DRAFT" as const },
    { id: "fixture-series-archived", teamSeasonId: "unrelated-season", planningStage: "APPROVED" as const, archivedAt: yesterday },
  ].map(value => ({ ...value, tenantId: "alpha", title: "Synthetic training", startsAt: "17:00", endsAt: "18:00" })) });
  await db.trainingSession.createMany({ data: [
    { id: "fixture-session-valid", trainingSeriesId: "fixture-series-valid" },
    { id: "fixture-session-other-team", trainingSeriesId: "fixture-series-other-team" },
    { id: "fixture-session-draft", trainingSeriesId: "fixture-series-draft" },
    { id: "fixture-session-archived", trainingSeriesId: "fixture-series-archived" },
  ].map(value => ({ ...value, tenantId: "alpha", teamSeasonId: "unrelated-season", date: startAt,
    weekday: "MONDAY" as const, startAt, endAt: new Date(+startAt + 3600000), timezone: "UTC" })) });
  const rows = await loadAttendanceObligationCandidates("alpha", [childId]);
  expect(rows.map(row => row.trainingSessionId ?? row.eventId).sort()).toEqual([
    "fixture-match-canonical", "fixture-match-legacy", "fixture-session-valid", "fixture-tournament-canonical",
  ]);
  expect(rows.every(row => row.teamSeasonId === "unrelated-season" && row.personId === childId)).toBe(true);

  // Two authorised subjects with different active team seasons: a corrupted
  // cross-series or calendar owner cannot borrow the other child's team scope.
  const secondChildId = "synthetic-second-child";
  await db.person.create({ data: { id: secondChildId, tenantId: "alpha", isPlayer: true, firstName: "Synthetic", lastName: "Second child" } });
  await db.playerSquadMember.create({ data: { personId: secondChildId, teamSeasonId: "player-season" } });
  const twoChildren = await loadAttendanceObligationCandidates("alpha", [childId, secondChildId]);
  expect(twoChildren.filter(row => row.personId === childId).map(row => row.trainingSessionId ?? row.eventId).sort()).toEqual(
    rows.map(row => row.trainingSessionId ?? row.eventId).sort(),
  );
  expect(twoChildren.filter(row => row.personId === secondChildId).map(row => row.eventId)).toEqual(["fixture-inactive"]);
});

it("requires exact current personal match season and consistent canonical anchors, without restricting the independent planner", async () => {
  const db = fixture.db;
  await db.teamSeason.create({ data: { id: "own-former-season", teamId: "own", seasonId: "former", displayName: "Synthetic prior season" } });
  const startAt = new Date(Date.now() + 3600000);
  const events = [
    { id: "bb-current", teamId: "own", seasonId: "current", teamSeasonId: "own-season" },
    { id: "bb-legacy", teamId: "second", seasonId: "current", teamSeasonId: null },
    { id: "bb-anchor-only", teamId: "own", seasonId: null, teamSeasonId: "own-season" },
    { id: "bb-former", teamId: "own", seasonId: "former", teamSeasonId: null },
    { id: "bb-former-anchor", teamId: "own", seasonId: "former", teamSeasonId: "own-former-season" },
    { id: "bb-conflicting-season", teamId: "own", seasonId: "former", teamSeasonId: "own-season" },
    { id: "bb-conflicting-team", teamId: "own", seasonId: "current", teamSeasonId: "second-season" },
    { id: "bb-foreign-anchor", teamId: "own", seasonId: "current", teamSeasonId: "foreign-team-season" },
    { id: "bb-missing-season", teamId: "own", seasonId: null, teamSeasonId: null },
    { id: "bb-other-team", teamId: "unrelated", seasonId: "current", teamSeasonId: "unrelated-season" },
    { id: "bb-cancelled", teamId: "own", seasonId: "current", teamSeasonId: "own-season", status: "CANCELLED" as const },
    { id: "bb-draft", teamId: "own", seasonId: "current", teamSeasonId: "own-season", reviewStage: "DRAFT" as const },
    { id: "bb-other-anchor", teamId: "unrelated", seasonId: "current", teamSeasonId: "unrelated-season" },
    { id: "bb-provider-away", teamId: null, seasonId: "current", teamSeasonId: null },
    { id: "bb-provider-former", teamId: null, seasonId: "former", teamSeasonId: null },
    { id: "bb-provider-inconsistent", teamId: "own", seasonId: "current", teamSeasonId: "own-season" },
  ];
  await db.event.createMany({ data: events.map(event => ({
    type: "MATCH" as const, tenantId: "alpha", source: "MANUAL" as const,
    reviewStage: "APPROVED" as const, startAt, title: "Synthetic fixture", ...event,
  })) });
  await db.matchExternalMapping.createMany({ data: [
    { eventId: "bb-other-anchor", homeTeamId: "unrelated", awayTeamId: "second" },
    { eventId: "bb-provider-away", homeTeamId: null, awayTeamId: "second" },
    { eventId: "bb-provider-former", homeTeamId: null, awayTeamId: "second" },
    { eventId: "bb-provider-inconsistent", homeTeamId: "unrelated", awayTeamId: "second" },
  ].map((row, index) => ({
    ...row, tenantId: "alpha", provider: "SFV", externalMatchId: 10001 + index,
    externalSeasonId: 100, providerHomeTeamId: 101, providerAwayTeamId: 102, lastSyncedAt: startAt,
  })) });
  const params = {
    tenantId: "alpha", userId: "actor", timeZone: "UTC", from: yesterday, to: tomorrow,
    permissionKeys: [PERMISSIONS.EVENTS_VIEW], filters: { activityKinds: ["MATCH"] as const },
  };
  const personalScope = await scope();
  const reads: Record<string, number> = {};
  let matchIdentityReads = 0;
  holder.db = db.$extends({ query: { $allModels: { async $allOperations({ model, args, query }) {
    reads[model] = (reads[model] ?? 0) + 1;
    if (model === "Event" && "select" in args && "where" in args && (args.where as { type?: string })?.type === "MATCH") matchIdentityReads++;
    return query(args);
  } } } }) as unknown as PrismaClient;
  const workload = () => queryProgramme({ ...params, scope: personalScope });
  let result: Awaited<ReturnType<typeof queryProgramme>>;
  try {
    if (process.env.SCE_MATCH_PROGRAMME_BENCHMARK === "1") {
      const durations: number[] = [];
      const operations = new Set<string>();
      for (let i = 0; i < 33; i++) {
        for (const key of Object.keys(reads)) delete reads[key];
        const start = performance.now();
        await workload();
        if (i >= 3) {
          durations.push(performance.now() - start);
          operations.add(JSON.stringify({ total: Object.values(reads).reduce((sum, n) => sum + n, 0), teamSeason: reads.TeamSeason ?? 0 }));
        }
      }
      durations.sort((a, b) => a - b);
      console.info("BB local PGlite match programme", JSON.stringify({
        n: durations.length, median: +durations[14].toFixed(2), p75: +durations[22].toFixed(2), worst: +durations[29].toFixed(2), operations: [...operations],
      }));
      for (const key of Object.keys(reads)) delete reads[key];
    }
    result = await workload();
  } finally { holder.db = db; }
  expect(reads.TeamSeason ?? 0).toBe(0); // no redundant TeamSeason lookup
  if (process.env.SCE_MATCH_PROGRAMME_BENCHMARK !== "1") expect(matchIdentityReads).toBe(1);
  const ownMatches = result.items.filter(item => item.domainId.startsWith("bb-"));
  expect(ownMatches.map(item => [item.domainId, item.teamId, item.teamSeasonId]).sort()).toEqual([
    ["bb-anchor-only", "own", "own-season"], ["bb-cancelled", "own", "own-season"],
    ["bb-current", "own", "own-season"], ["bb-legacy", "second", "second-season"],
    ["bb-other-anchor", "second", "second-season"], ["bb-provider-away", "second", "second-season"],
  ]);
  expect(ownMatches.find(item => item.domainId === "bb-cancelled")?.status).toBe("cancelled");
  const planner = await queryProgramme({ ...params, permissionKeys: [PERMISSIONS.EVENTS_MANAGE],
    scope: { kind: "CLUB" } });
  expect(planner.items.map(item => item.domainId)).toContain("bb-draft");
  expect(planner.items.map(item => item.domainId)).toContain("bb-former");
});

it("uses live exact tournament ownership and tenant-scoped participants in the personal seasonal programme", async () => {
  const db = fixture.db;
  const startAt = new Date(Date.now() + 3600000);
  const events = [
    { id: "bc-canonical", teamId: "own", teamSeasonId: "own-season", seasonId: "current" },
    { id: "bc-anchor-only", teamId: null, teamSeasonId: "own-season", seasonId: null },
    { id: "bc-legacy-current", teamId: "own", teamSeasonId: null, seasonId: "current" },
    { id: "bc-legacy-former", teamId: "own", teamSeasonId: null, seasonId: "former" },
    { id: "bc-conflicting-owner", teamId: "own", teamSeasonId: "second-season", seasonId: "current" },
    { id: "bc-conflicting-season", teamId: "own", teamSeasonId: "own-season", seasonId: "former" },
    { id: "bc-foreign-anchor", teamId: "own", teamSeasonId: "foreign-team-season", seasonId: "current" },
    { id: "bc-secondary", teamId: "unrelated", teamSeasonId: "unrelated-season", seasonId: null },
    { id: "bc-teamless-current", teamId: null, teamSeasonId: null, seasonId: "current" },
    { id: "bc-teamless-unverified", teamId: null, teamSeasonId: null, seasonId: null },
    { id: "bc-foreign-participant", teamId: "unrelated", teamSeasonId: "unrelated-season", seasonId: "current" },
    { id: "bc-other-team", teamId: "unrelated", teamSeasonId: "unrelated-season", seasonId: "current" },
    { id: "bc-draft", teamId: "own", teamSeasonId: "own-season", seasonId: "current", reviewStage: "DRAFT" as const },
    { id: "bc-cancelled", teamId: "own", teamSeasonId: "own-season", seasonId: "current", status: "CANCELLED" as const },
  ];
  await db.event.createMany({ data: events.map(event => ({
    type: "TOURNAMENT" as const, tenantId: "alpha", source: "MANUAL" as const, reviewStage: "APPROVED" as const,
    startAt, title: "Synthetic tournament", ...event,
  })) });
  await db.tournamentParticipant.createMany({ data: [
    { eventId: "bc-secondary", tenantId: "alpha", teamId: "second" },
    { eventId: "bc-teamless-current", tenantId: "alpha", teamId: "second" },
    { eventId: "bc-teamless-unverified", tenantId: "alpha", teamId: "second" },
    { eventId: "bc-foreign-participant", tenantId: "beta", teamId: "second" },
    { eventId: "bc-other-team", tenantId: "alpha", teamId: "unrelated" },
    { eventId: "bc-canonical", tenantId: "beta", teamId: "foreign-team" },
    { eventId: "bc-canonical", tenantId: "alpha", teamId: "unrelated" },
  ] });
  const params = { tenantId: "alpha", userId: "actor", timeZone: "UTC", from: yesterday, to: tomorrow,
    permissionKeys: [PERMISSIONS.EVENTS_VIEW], filters: { activityKinds: ["TOURNAMENT"] as const } };
  const personalScope = await scope();
  let identityReads = 0;
  const instrumented = db.$extends({ query: { event: { async findMany({ args, query }) {
    if (args.where?.type === "TOURNAMENT" && args.where.id && typeof args.where.id === "object" && "in" in args.where.id) identityReads++;
    return query(args);
  } } } }) as unknown as PrismaClient;
  const benchmark = async (name: string, workload: () => Promise<unknown>) => {
    if (process.env.SCE_TOURNAMENT_PROGRAMME_BENCHMARK !== "1") return;
    const durations: number[] = [];
    const reads = new Set<number>();
    for (let i = 0; i < 33; i++) {
      identityReads = 0;
      const start = performance.now();
      await workload();
      if (i >= 3) { durations.push(performance.now() - start); reads.add(identityReads); }
    }
    durations.sort((a, b) => a - b);
    console.info("BC local PGlite tournament " + name, JSON.stringify({
      n: durations.length, median: +durations[14].toFixed(2), p75: +durations[22].toFixed(2), worst: +durations[29].toFixed(2), identityReads: [...reads],
    }));
    identityReads = 0;
  };
  holder.db = instrumented;
  const result = await (async () => {
    await benchmark("fresh", () => queryProgramme({ ...params, scope: personalScope }));
    return queryProgramme({ ...params, scope: personalScope });
  })().finally(() => { holder.db = db; });
  expect(identityReads).toBe(1); // one identity batch, not a read per tournament
  const tournaments = result.items.filter(item => item.domainId.startsWith("bc-"));
  expect(tournaments.map(item => [item.domainId, item.teamId, item.teamSeasonId]).sort()).toEqual([
    ["bc-anchor-only", "own", "own-season"], ["bc-cancelled", "own", "own-season"],
    ["bc-canonical", "own", "own-season"], ["bc-legacy-current", "own", "own-season"],
    ["bc-secondary", "second", "second-season"], ["bc-teamless-current", "second", "second-season"],
  ]);
  expect(tournaments.find(item => item.domainId === "bc-cancelled")?.status).toBe("cancelled");
  for (const id of ["bc-canonical", "bc-secondary"]) {
    const card = tournaments.find(item => item.domainId === id)?.presentation;
    expect(card?.kind).toBe("TOURNAMENT");
    if (card?.kind === "TOURNAMENT") {
      expect(card.ownTeams).toEqual([id === "bc-canonical" ? "own" : "second"]);
      expect(card.hauptteam?.name).toBe(id === "bc-canonical" ? "own" : "second");
    }
  }
  // Reassign a participant between the full programme projection and minimal
  // live check. The old participant id must not authorize its stale team label.
  const moved = await db.tournamentParticipant.findFirstOrThrow({ where: { eventId: "bc-canonical", tenantId: "alpha", teamId: "unrelated" } });
  let changed = false;
  holder.db = db.$extends({ query: { event: { async findMany({ args, query }) {
    const rows = await query(args);
    if (!changed && args.where?.type === "TOURNAMENT" && !args.where.id) {
      changed = true;
      await db.tournamentParticipant.update({ where: { id: moved.id }, data: { teamId: "second" } });
    }
    return rows;
  } } } }) as unknown as PrismaClient;
  try {
    const midRead = await queryProgramme({ ...params, scope: personalScope });
    expect(changed).toBe(true);
    const card = midRead.items.find(item => item.domainId === "bc-canonical")?.presentation;
    expect(card?.kind).toBe("TOURNAMENT");
    if (card?.kind === "TOURNAMENT") expect(card.ownTeams).toEqual(["own"]);
  } finally {
    holder.db = db;
    await db.tournamentParticipant.update({ where: { id: moved.id }, data: { teamId: "unrelated" } });
  }

  const planner = await queryProgramme({ ...params, permissionKeys: [PERMISSIONS.EVENTS_MANAGE], scope: { kind: "CLUB" } });
  expect(planner.items.map(item => item.domainId)).toContain("bc-draft");

  // Persist actual authorised source cards, then revoke one resource at a
  // time without an unrelated roster change or waiting for cache invalidation.
  const context = await load();
  const keys = [PERMISSIONS.EVENTS_VIEW];
  const items = programmeItemsToPersonalProgrammeItems(tournaments.filter(item =>
    ["bc-canonical", "bc-secondary"].includes(item.domainId)), context);
  const payloadJson = encodePersonalDashboardReadModelPayload({
    v: PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION,
    scopeHints: { hasActiveTenantMembership: true, hasLinkedPerson: true,
      participationNavCapable: false, requirementRecipientCapable: false,
      currentScopeFingerprint: personalScopeFingerprint(context, keys, (await loadLivePersonalParticipationScope(context))!) },
    programme: { supported: true, items },
    personalWork: { attentionItems: [], attentionTotalCount: 0, viewAllHref: null, operationalSourcesDegraded: false, taskCount: 0, taskPreview: [] },
  });
  const where = { tenantId_userId: { tenantId: "alpha", userId: "actor" } };
  await db.personalDashboardReadModel.upsert({ where,
    create: { tenantId: "alpha", userId: "actor", personId: "actor-person", projectionVersion: PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION,
      payloadJson: payloadJson as Prisma.InputJsonObject, horizonStart: yesterday, horizonEnd: tomorrow },
    update: { payloadJson: payloadJson as Prisma.InputJsonObject } });
  const read = () => readPersonalDashboardProjection({ tenantId: "alpha", userId: "actor", permissionKeys: keys,
    fmtCfg: { locale: "de-CH", timezone: "Europe/Zurich" }, now: new Date(now) });
  const ids = async () => {
    const hit = await read();
    expect(hit.status).toBe("hit");
    return hit.status === "hit" ? hit.data.programmeItems.map(item => item.id).sort() : [];
  };
  identityReads = 0;
  holder.db = instrumented;
  try {
    await benchmark("warm", ids);
    expect(await ids()).toEqual(["event:bc-canonical", "event:bc-secondary"]);
  } finally { holder.db = db; }
  expect(identityReads).toBe(1); // one live identity batch for two cached cards
  const poisoned = encodePersonalDashboardReadModelPayload({
    v: PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION,
    scopeHints: { hasActiveTenantMembership: true, hasLinkedPerson: true,
      participationNavCapable: false, requirementRecipientCapable: false,
      currentScopeFingerprint: personalScopeFingerprint(context, keys, (await loadLivePersonalParticipationScope(context))!) },
    programme: { supported: true, items: items.map(item => item.id === "event:bc-canonical" && item.canonicalPresentation?.kind === "TOURNAMENT"
      ? { ...item, canonicalPresentation: { ...item.canonicalPresentation, ownTeams: ["own", "foreign-team"] } } : item) },
    personalWork: { attentionItems: [], attentionTotalCount: 0, viewAllHref: null, operationalSourcesDegraded: false, taskCount: 0, taskPreview: [] },
  });
  await db.personalDashboardReadModel.update({ where, data: { payloadJson: poisoned as Prisma.InputJsonObject } });
  expect(await ids()).toEqual(["event:bc-secondary"]);
  await db.personalDashboardReadModel.update({ where, data: { payloadJson: payloadJson as Prisma.InputJsonObject } });
  const participant = await db.tournamentParticipant.findFirstOrThrow({ where: { eventId: "bc-secondary", tenantId: "alpha" } });
  await db.tournamentParticipant.update({ where: { id: participant.id }, data: { tenantId: "beta" } });
  expect(await ids()).toEqual(["event:bc-canonical"]);
  await db.tournamentParticipant.update({ where: { id: participant.id }, data: { tenantId: "alpha" } });
  await db.event.update({ where: { id: "bc-canonical" }, data: { reviewStage: "DRAFT" } });
  expect(await ids()).toEqual(["event:bc-secondary"]);
  await db.event.update({ where: { id: "bc-canonical" }, data: { reviewStage: "APPROVED", teamId: "second", teamSeasonId: "second-season" } });
  expect(await ids()).toEqual(["event:bc-secondary"]); // changed to another authorised team; stale card withheld
  await db.event.update({ where: { id: "bc-canonical" }, data: { teamId: "own", teamSeasonId: "own-season", status: "CANCELLED" } });
  expect(await ids()).toEqual(["event:bc-secondary"]);
  await db.event.update({ where: { id: "bc-canonical" }, data: { status: "SCHEDULED" } });
  expect(await ids()).toEqual(["event:bc-canonical", "event:bc-secondary"]);
  holder.db = db.$extends({ query: { event: { async findMany({ args, query }) {
    if (args.where?.type === "TOURNAMENT") throw new Error("synthetic tournament identity unavailable");
    return query(args);
  } } } }) as unknown as PrismaClient;
  try { expect(await read()).toMatchObject({ status: "miss", reason: "scope_unverified" }); }
  finally { holder.db = db; }
});

it("checks live match ownership and provider-side tenant identity before personal projection and cached disclosure", async () => {
  const db = fixture.db;
  const startAt = new Date(now + 3600000);
  const events = [
    { id: "bd-manual", teamId: "own", teamSeasonId: "own-season" },
    { id: "bd-provider", teamId: "unrelated", teamSeasonId: "unrelated-season" },
    { id: "bd-other", teamId: "second", teamSeasonId: "second-season" },
    { id: "bd-foreign-mapping", teamId: "own", teamSeasonId: "own-season" },
    { id: "bd-foreign-side", teamId: "own", teamSeasonId: "own-season" },
    { id: "bd-foreign-club", teamId: "own", teamSeasonId: "own-season", opponentExternalClubId: "bd-foreign-club" },
    { id: "bd-same-tenant-club", teamId: "own", teamSeasonId: "own-season", opponentExternalClubId: "bd-own-club" },
  ];
  await db.externalClub.createMany({ data: [
    { id: "bd-foreign-club", tenantId: "beta", name: "Synthetic foreign club" },
    { id: "bd-own-club", tenantId: "alpha", name: "Synthetic opponent club" },
  ] });
  await db.event.createMany({ data: events.map(event => ({
    tenantId: "alpha", type: "MATCH" as const, source: "MANUAL" as const, status: "SCHEDULED" as const,
    reviewStage: "APPROVED" as const, seasonId: "current", title: "Synthetic fixture", startAt, ...event,
  })) });
  await db.matchExternalMapping.createMany({ data: [
    { eventId: "bd-provider", tenantId: "alpha", homeTeamId: "unrelated", awayTeamId: "second" },
    { eventId: "bd-foreign-mapping", tenantId: "beta", homeTeamId: "own", awayTeamId: null },
    { eventId: "bd-foreign-side", tenantId: "alpha", homeTeamId: "own", awayTeamId: "foreign-team" },
  ].map((row, index) => ({
    ...row, provider: "SFV", externalMatchId: 20001 + index, externalSeasonId: 100,
    providerHomeTeamId: 201, providerAwayTeamId: 202, providerAwayTeamName: "Synthetic opponent", lastSyncedAt: startAt,
  })) });
  const context = await load();
  const keys = [PERMISSIONS.EVENTS_VIEW];
  const params = { tenantId: "alpha", userId: "actor", timeZone: "UTC", from: yesterday, to: tomorrow,
    permissionKeys: keys, filters: { activityKinds: ["MATCH"] as const }, scope: buildPersonProgrammeScope(context) };
  const fresh = () => queryProgramme(params);
  const freshResult = await fresh();
  const items = programmeItemsToPersonalProgrammeItems(freshResult.items.filter(item =>
    ["bd-manual", "bd-provider", "bd-other"].includes(item.domainId)), context);
  const payloadJson = encodePersonalDashboardReadModelPayload({
    v: PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION,
    scopeHints: { hasActiveTenantMembership: true, hasLinkedPerson: true, participationNavCapable: false,
      requirementRecipientCapable: false,
      currentScopeFingerprint: personalScopeFingerprint(context, keys, (await loadLivePersonalParticipationScope(context))!) },
    programme: { supported: true, items },
    personalWork: { attentionItems: [], attentionTotalCount: 0, viewAllHref: null, operationalSourcesDegraded: false, taskCount: 0, taskPreview: [] },
  });
  const where = { tenantId_userId: { tenantId: "alpha", userId: "actor" } };
  await db.personalDashboardReadModel.upsert({ where,
    create: { tenantId: "alpha", userId: "actor", personId: "actor-person", projectionVersion: PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION,
      payloadJson: payloadJson as Prisma.InputJsonObject, horizonStart: yesterday, horizonEnd: tomorrow },
    update: { payloadJson: payloadJson as Prisma.InputJsonObject } });
  const read = () => readPersonalDashboardProjection({ tenantId: "alpha", userId: "actor", permissionKeys: keys,
    fmtCfg: { locale: "de-CH", timezone: "Europe/Zurich" }, now: new Date(now) });
  const ids = async () => {
    const hit = await read();
    expect(hit.status).toBe("hit");
    return hit.status === "hit" ? hit.data.programmeItems.map(item => item.id).sort() : [];
  };
  const warmIds = ["event:bd-manual", "event:bd-other", "event:bd-provider"];
  const ops: Record<string, number> = {};
  let liveReads = 0;
  const instrumented = db.$extends({ query: { $allModels: { async $allOperations({ model, args, query }) {
    ops[model] = (ops[model] ?? 0) + 1;
    if (model === "Event" && "select" in args && "where" in args && (args.where as { type?: string })?.type === "MATCH") liveReads++;
    return query(args);
  } } } }) as unknown as PrismaClient;
  const benchmark = async (name: string, work: () => Promise<unknown>) => {
    if (process.env.SCE_MATCH_CACHE_BENCHMARK !== "1") return;
    const durations: number[] = [];
    const operations = new Set<string>();
    for (let i = 0; i < 33; i++) {
      for (const key of Object.keys(ops)) delete ops[key];
      liveReads = 0;
      const start = performance.now();
      await work();
      if (i >= 3) {
        durations.push(performance.now() - start);
        operations.add(JSON.stringify({ total: Object.values(ops).reduce((a, b) => a + b, 0), liveReads }));
      }
    }
    durations.sort((a, b) => a - b);
    console.info("BD local PGlite match " + name, JSON.stringify({
      n: durations.length, median: +durations[14].toFixed(2), p75: +durations[22].toFixed(2), worst: +durations[29].toFixed(2), operations: [...operations],
    }));
  };
  holder.db = instrumented;
  try {
    await benchmark("fresh", fresh);
    await benchmark("warm", ids);
    liveReads = 0;
    expect(await ids()).toEqual(warmIds);
  } finally { holder.db = db; }
  // Cached permission revocation must work even before a fresh source fix.
  await db.event.update({ where: { id: "bd-manual" }, data: { reviewStage: "DRAFT" } });
  const afterReview = await ids();
  await db.matchExternalMapping.update({ where: { eventId: "bd-provider" }, data: { tenantId: "beta" } });
  const afterMapping = await ids();
  const visibleFresh = freshResult.items.filter(item => item.domainId.startsWith("bd-")).map(item => item.domainId).sort();
  expect.soft(afterReview).toEqual(["event:bd-other", "event:bd-provider"]);
  expect.soft(afterMapping).toEqual(["event:bd-other"]);
  expect.soft(visibleFresh).toEqual(["bd-manual", "bd-other", "bd-provider", "bd-same-tenant-club"]);
  expect.soft(liveReads).toBe(1);
  // Both the attacker-controlled mapping-tenant change and a legitimate
  // remap to a different currently allocated team invalidate the old card.
  await db.matchExternalMapping.update({ where: { eventId: "bd-provider" }, data: { tenantId: "alpha", awayTeamId: "own" } });
  expect(await ids()).toEqual(["event:bd-other"]);
  const moved = (await fresh()).items.find(item => item.domainId === "bd-provider");
  expect(moved?.teamId).toBe("own");
  expect(moved?.matchScopeProof).not.toBe(items.find(item => item.id === "event:bd-provider")?.matchScopeProof);
  await db.event.update({ where: { id: "bd-other" }, data: { teamId: "own", teamSeasonId: "own-season" } });
  expect(await ids()).toEqual([]);
  await db.event.update({ where: { id: "bd-other" }, data: { status: "CANCELLED" } });
  expect(await ids()).toEqual([]);
  expect((await fresh()).items.find(item => item.domainId === "bd-other")?.status).toBe("cancelled");

  // Proofs are additive. Existing rows cannot become authoritative merely
  // because their personal scope fingerprint or payload version is valid.
  const oldPayload = { ...payloadJson, programme: { supported: true,
    items: (payloadJson.programme as { items: Record<string, unknown>[] }).items.map(item => {
      const legacy = { ...item };
      delete legacy.matchScopeProof;
      return legacy;
    }) } };
  await db.personalDashboardReadModel.update({ where, data: { payloadJson: oldPayload as Prisma.InputJsonObject } });
  const legacy = await read();
  expect(legacy.status).toBe("stale");
  if (legacy.status === "stale") expect(legacy.data.programmeItems).toEqual([]);
  await db.personalDashboardReadModel.update({ where, data: { payloadJson: payloadJson as Prisma.InputJsonObject } });

  // Alter the mapping after the matchcenter list was acquired, before the
  // final live resource recheck. The source must not borrow the newer proof.
  let changed = false;
  holder.db = db.$extends({ query: { event: { async findMany({ args, query }) {
    const rows = await query(args);
    if (!changed && args.where?.type === "MATCH" && args.include?.matchExternalMapping) {
      changed = true;
      await db.matchExternalMapping.update({ where: { eventId: "bd-provider" }, data: { awayTeamId: "second" } });
    }
    return rows;
  } } } }) as unknown as PrismaClient;
  try {
    expect((await fresh()).items.some(item => item.domainId === "bd-provider")).toBe(false);
    expect(changed).toBe(true);
  } finally { holder.db = db; }
  expect((await fresh()).items.find(item => item.domainId === "bd-provider")?.teamId).toBe("second");

  holder.db = db.$extends({ query: { event: { async findMany({ args, query }) {
    if (args.where?.type === "MATCH" && args.select) throw new Error("synthetic match identity unavailable");
    return query(args);
  } } } }) as unknown as PrismaClient;
  try { expect(await read()).toMatchObject({ status: "miss", reason: "scope_unverified" }); }
  finally { holder.db = db; }
  const planner = await queryProgramme({ ...params, permissionKeys: [PERMISSIONS.EVENTS_MANAGE], scope: { kind: "CLUB" } });
  expect(planner.items.map(item => item.domainId)).toContain("bd-manual");
});

it("withholds a persisted personal dashboard when trainer or org authority changes during hydration", async () => {
  const db = fixture.db;
  const keys = [PERMISSIONS.TRAININGS_VIEW];
  const context = await load();
  const startAt = new Date(now);
  const payloadJson = encodePersonalDashboardReadModelPayload({
    v: PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION,
    scopeHints: { hasLinkedPerson: true, hasActiveTenantMembership: true,
      participationNavCapable: false, requirementRecipientCapable: false,
      currentScopeFingerprint: personalScopeFingerprint(context, keys, (await loadLivePersonalParticipationScope(context))!) },
    programme: { supported: true, items: [{
      id: "training-session:persist-own-session", sourceType: "TRAINING", programmeScopeTeamId: "own",
      startsAt: startAt, title: "Synthetic own training", deepLink: "/training/synthetic", typeLabel: "Training", ariaLabel: "Training",
      activityPresentation: buildTrainingActivityPresentation({ resourceKey: "training-session:persist-own-session",
        title: "Synthetic own training", typeLabel: "Training", startAt }),
    }] },
    personalWork: { attentionItems: [], attentionTotalCount: 0, viewAllHref: null,
      operationalSourcesDegraded: false, taskCount: 0, taskPreview: [] },
  });
  const where = { tenantId_userId: { tenantId: "alpha", userId: "actor" } };
  await db.personalDashboardReadModel.upsert({ where,
    create: { tenantId: "alpha", userId: "actor", personId: "actor-person", projectionVersion: PERSONAL_DASHBOARD_READ_MODEL_PAYLOAD_VERSION,
      payloadJson: payloadJson as Prisma.InputJsonObject, horizonStart: yesterday, horizonEnd: tomorrow },
    update: { payloadJson: payloadJson as Prisma.InputJsonObject } });
  const read = () => readPersonalDashboardProjection({ tenantId: "alpha", userId: "actor", permissionKeys: keys,
    fmtCfg: { locale: "de-CH", timezone: "Europe/Zurich" }, now: startAt });
  expect(await read()).toMatchObject({ status: "hit", data: { programmeItems: [{ id: "training-session:persist-own-session" }] } });
  const trainer = { personId: "actor-person", teamSeasonId: "own-season" };
  const org = { tenantId: "alpha", userId: "actor", orgUnitId: "direct-user" };
  const personOrg = { tenantId: "alpha", personId: "actor-person", orgUnitId: "primary" };
  const assignment = { tenantId: "alpha", personId: "actor-person", orgUnitId: "independent" };
  const changes = [
    { name: "trainer", revoke: () => db.trainerTeamMember.updateMany({ where: trainer, data: { status: "ARCHIVED" } }),
      restore: () => db.trainerTeamMember.updateMany({ where: trainer, data: { status: "ACTIVE" } }) },
    { name: "user org", revoke: () => db.orgUnitMembership.updateMany({ where: org, data: { endsAt: yesterday } }),
      restore: () => db.orgUnitMembership.updateMany({ where: org, data: { endsAt: null } }) },
    { name: "person org", revoke: () => db.orgUnitMembership.updateMany({ where: personOrg, data: { status: "INACTIVE" } }),
      restore: () => db.orgUnitMembership.updateMany({ where: personOrg, data: { status: "ACTIVE" } }) },
    { name: "assignment", revoke: () => db.personAssignment.updateMany({ where: assignment, data: { status: "INACTIVE" } }),
      restore: () => db.personAssignment.updateMany({ where: assignment, data: { status: "ACTIVE" } }) },
  ];
  for (const change of changes) {
    let changed = false;
    holder.db = db.$extends({ query: { trainingSession: { async findMany({ args, query }) {
      const rows = await query(args);
      if (!changed) {
        changed = true;
        expect((await change.revoke()).count).toBe(1);
      }
      return rows;
    } } } }) as unknown as PrismaClient;
    try {
      expect.soft(await read(), change.name).toEqual({ status: "miss", reason: "scope_changed" });
      expect(changed).toBe(true);
    } finally {
      holder.db = db;
      await change.restore();
    }
    expect(await read()).toMatchObject({ status: "hit" });
  }
});


it("renews an unchanged linked or user-only identity without trusting a cached actor", async () => {
  const db = fixture.db;
  const actor = await load();
  const userOnly = await load("user-only");
  const inactiveProfile = await load("inactive-person");
  expect(userOnly).toMatchObject({ hasActiveTenantMembership: true, personId: null });
  expect(inactiveProfile).toMatchObject({ hasActiveTenantMembership: true, personId: null });
  expect(await resolvePersonalContextFresh(actor)).toEqual(actor);
  expect(await resolvePersonalContextFresh(userOnly)).toEqual(userOnly);
  const dual = await db.orgUnitMembership.create({ data: { tenantId: "alpha", userId: "actor",
    personId: "actor-person", orgUnitId: "primary" } });
  try {
    const current = await load();
    expect(current.orgUnits.find(row => row.orgUnitId === "primary")?.sources).toEqual(expect.arrayContaining(["PERSON_MEMBERSHIP", "USER_MEMBERSHIP"]));
    expect(await resolvePersonalContextFresh(current)).toEqual(current);
  } finally { await db.orgUnitMembership.update({ where: { id: dual.id }, data: { status: "INACTIVE" } }); }
  expect(await resolvePersonalContextFresh(inactiveProfile)).toEqual(inactiveProfile);
  const membership = { tenantId: "alpha", userId: "actor" };
  await db.tenantMembership.updateMany({ where: membership, data: { isActive: false } });
  try {
    expect(await resolvePersonalContextFresh(actor)).toMatchObject({ hasActiveTenantMembership: false, personId: null, teams: [], orgUnits: [] });
  } finally { await db.tenantMembership.updateMany({ where: membership, data: { isActive: true } }); }

  await db.person.update({ where: { id: "actor-person" }, data: { isActive: false } });
  try {
    expect(await resolvePersonalContextFresh(actor)).toMatchObject({ hasActiveTenantMembership: false, personId: null, teams: [], orgUnits: [] });
  } finally { await db.person.update({ where: { id: "actor-person" }, data: { isActive: true } }); }

  // A user-only view must not silently acquire new person authority using
  // its old relationship scope or persisted fingerprint.
  await db.person.update({ where: { id: "inactive-person-person" }, data: { isActive: true } });
  try {
    expect(await resolvePersonalContextFresh(inactiveProfile)).toMatchObject({ hasActiveTenantMembership: false, teams: [], orgUnits: [] });
  } finally { await db.person.update({ where: { id: "inactive-person-person" }, data: { isActive: false } }); }
});
