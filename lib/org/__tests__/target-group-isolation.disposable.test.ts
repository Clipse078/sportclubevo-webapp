/** Synthetic two-club audience tests; opt-in and disposable loopback only. */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import {
  cleanupTestFixtures, createTestTenant, createTestUser, createTestMembership,
  createTenantRoleFixture, uniqueSuffix, prisma, ensurePermission,
} from "@/lib/roles/__tests__/test-helpers";
import type { RecipientResolutionInput } from "@/lib/communication/platform/recipient-resolution/types";
import { resolveCommunicationRecipients, resolveCommunicationRecipientsForDispatch } from "@/lib/communication/platform/recipient-resolution/resolve-recipients";
import { resolveRecipientSnapshotEmailEligibility } from "@/lib/communication/platform-email/recipient-email-eligibility";
import { EXTERNAL_EMAIL_DELIVERY_CANDIDATE } from "@/lib/communication/platform-email/delivery-capability";
import { resolveTargetGroup } from "../target-group-resolver";
import { assignmentRows, loadSeasonCounts } from "../season-source";
import { readRosterPlan } from "../roster-source";
import { seasonAudiencePeople } from "../season-audience-people";
import { resolveEventSenderOrigin } from "@/lib/communication/event/event-sender-scope";
import { resolveSenderCommunicationScope } from "@/lib/communication/platform/recipient-resolution/sender-communication-scope";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { loadTargetGroupIds } from "../queries";
import { resolveOrgUnitAudiencePersonIds, resolveRoleAudiencePersonIds, resolveTeamAudiencePersonIds } from "@/lib/requirements/requirement-audience-resolvers";

vi.mock("server-only", () => ({}));

describe.runIf(process.env.SCE_DISPOSABLE_ORG_TEST === "1")("Legacy and v2 target groups: disposable tenant privacy", () => {
  let safe = false;
  const tenantIds: string[] = [], userIds: string[] = [], unitIds: string[] = [],
    groupIds: string[] = [], eventIds: string[] = [], teamIds: string[] = [], seasonIds: string[] = [];
  let a = "", b = "", ua = "", ub = "", pa = "", pb = "", historical = "", unitA = "", unitB = "",
    roleA = "", roleB = "", teamA = "", teamB = "";
  async function group(ruleJson: Prisma.InputJsonValue, tenantId: string | null = a, status: "ACTIVE" | "INACTIVE" = "ACTIVE") {
    const record = await prisma.targetGroup.create({ data: { tenantId, status, key: "test-" + uniqueSuffix(), name: "Synthetic group", ruleJson } });
    groupIds.push(record.id);
    return record.id;
  }
  beforeAll(async () => {
    const url = new URL(process.env.DATABASE_URL ?? "");
    if (url.hostname !== "127.0.0.1" || url.pathname !== "/sce_disposable_role_test") throw Error("Disposable loopback DB required");
    const [identity] = await prisma.$queryRaw<Array<{ db: string; host: string; actor: string }>>`
      SELECT current_database() db, host(inet_server_addr()) host, current_user actor`;
    if (identity?.db !== "sce_disposable_role_test" || identity.host !== "127.0.0.1" || identity.actor !== "sce_test") throw Error("Disposable identity mismatch");
    safe = true;
    a = (await createTestTenant("audience-a")).id; tenantIds.push(a);
    b = (await createTestTenant("audience-b")).id; tenantIds.push(b);
    ua = (await createTestUser("audience-a")).id; userIds.push(ua);
    ub = (await createTestUser("audience-b")).id; userIds.push(ub);
    await createTestMembership(a, ua);
    await createTestMembership(b, ub);
    pa = (await prisma.person.create({ data: { tenantId: a, userId: ua, firstName: "Synthetic", lastName: "Local", email: "a@example.test" } })).id;
    historical = (await prisma.person.create({ data: { tenantId: a, firstName: "Synthetic", lastName: "Historical" } })).id;
    pb = (await prisma.person.create({ data: { tenantId: b, userId: ub, firstName: "Synthetic", lastName: "Foreign", email: "b@example.test" } })).id;
    unitA = (await prisma.orgUnit.create({ data: { tenantId: a, key: "unit", name: "Synthetic local" } })).id; unitIds.push(unitA);
    unitB = (await prisma.orgUnit.create({ data: { tenantId: b, key: "unit", name: "Synthetic foreign" } })).id; unitIds.push(unitB);
    await prisma.orgUnitMembership.createMany({ data: [
      { tenantId: a, orgUnitId: unitA, personId: pa },
      { tenantId: a, orgUnitId: unitA, personId: pb },
      { tenantId: a, orgUnitId: unitB, personId: pa },
      { tenantId: a, orgUnitId: unitA, userId: ub },
      { tenantId: a, orgUnitId: unitA, personId: historical, startsAt: new Date("2099-01-01") },
    ] });
    const ra = await createTenantRoleFixture({ tenantId: a, name: "Synthetic role A" }); roleA = ra.key;
    const rb = await createTenantRoleFixture({ tenantId: b, name: "Synthetic role B" }); roleB = rb.key;
    await prisma.userRole.createMany({ data: [
      { tenantId: a, userId: ua, roleId: ra.id },
      { tenantId: b, userId: ub, roleId: rb.id },
      // Deliberately inconsistent tenant A assignment to a tenant B role.
      { tenantId: a, userId: ua, roleId: rb.id },
    ] });
    const season = await prisma.season.create({ data: { key: "test-" + uniqueSuffix(), name: "Synthetic season", startDate: new Date("2026-07-01"), endDate: new Date("2027-06-30"), isActive: true } }); seasonIds.push(season.id);
    const past = await prisma.season.create({ data: { key: "test-" + uniqueSuffix(), name: "Synthetic previous season", startDate: new Date("2025-07-01"), endDate: new Date("2026-06-30") } }); seasonIds.push(past.id);
    teamA = (await prisma.team.create({ data: { tenantId: a, name: "Synthetic local", slug: "local", category: "JUNIOREN" } })).id; teamIds.push(teamA);
    teamB = (await prisma.team.create({ data: { tenantId: b, name: "Synthetic foreign", slug: "foreign", category: "JUNIOREN" } })).id; teamIds.push(teamB);
    const sa = await prisma.teamSeason.create({ data: { teamId: teamA, seasonId: season.id, displayName: "Synthetic local" } });
    const sb = await prisma.teamSeason.create({ data: { teamId: teamB, seasonId: season.id, displayName: "Synthetic foreign" } });
    const old = await prisma.teamSeason.create({ data: { teamId: teamA, seasonId: past.id, displayName: "Synthetic historical" } });
    await prisma.playerSquadMember.createMany({ data: [
      { teamSeasonId: sa.id, personId: pa },
      { teamSeasonId: sa.id, personId: pb },
      { teamSeasonId: sb.id, personId: pb },
      { teamSeasonId: old.id, personId: historical },
    ] });
  }, 30_000);
  afterAll(async () => {
    if (!safe) return;
    if (groupIds.length) await prisma.targetGroup.deleteMany({ where: { id: { in: groupIds } } });
    if (eventIds.length) await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
    if (teamIds.length) await prisma.team.deleteMany({ where: { id: { in: teamIds } } });
    if (seasonIds.length) await prisma.season.deleteMany({ where: { id: { in: seasonIds } } });
    if (unitIds.length) await prisma.orgUnit.deleteMany({ where: { id: { in: unitIds } } });
    await cleanupTestFixtures({ tenantIds, userIds });
    await prisma.$disconnect();
  }, 30_000);
  it("rejects absent, foreign, unowned and inactive group contexts", async () => {
    const rule = { type: "userIds", value: [ua, ub] };
    expect(await resolveTargetGroup(await group(rule), undefined)).toBeNull();
    expect(await resolveTargetGroup(await group(rule, b), a)).toBeNull();
    expect(await resolveTargetGroup(await group(rule, null), a)).toBeNull();
    expect(await resolveTargetGroup(await group(rule, a, "INACTIVE"), a)).toBeNull();
  });
  it("scopes explicit users and persons before selecting identity or email", async () => {
    const result = await resolveTargetGroup(await group({ type: "union", clauses: [
      { type: "userIds", value: [ua, ub, ua] }, { type: "personIds", value: [pa, pb, pa] },
    ] }), a);
    expect(result?.userIds).toEqual([ua]);
    expect(result?.personIds).toEqual([pa]);
    expect(result?.members.every(m => m.email !== "b@example.test")).toBe(true);
  });
  it("filters foreign org units, linked foreign persons, users and future assignments", async () => {
    const result = await resolveTargetGroup(await group({ type: "orgUnitIds", value: [unitA, unitB] }), a);
    expect(result?.personIds).toEqual([pa]);
    expect(result?.userIds).toEqual([]);
  });
  it("excludes foreign role keys even for a user with an active tenant membership", async () => {
    const local = await resolveTargetGroup(await group({ type: "roleKeys", value: [roleA, roleB] }), a);
    expect(local?.userIds).toEqual([ua]);
    expect(local?.members[0].viaRoleKeys).toEqual([roleA]);
    expect((await resolveTargetGroup(await group({ type: "roleKeys", value: [roleB] }), a))?.userIds).toEqual([]);
  });
  it("only resolves owned current-season teams and same-tenant squad members", async () => {
    const local = await resolveTargetGroup(await group({ type: "teamIds", value: [teamA, teamB] }), a);
    expect(local?.personIds).toEqual([pa]);
    expect(local?.members[0].viaTeamIds).toEqual([teamA]);
  });
  it("roster comparison shares exact active tenant/season ownership and does not return foreign people", async () => {
    const plan = await readRosterPlan(prisma, a, seasonIds[0]);
    expect(plan.tooLarge).toBe(false);
    if (plan.tooLarge) throw new Error("Unexpected synthetic roster size");
    expect(plan.current?.id).toBe(seasonIds[0]);
    expect(plan.rows.map(row => row.id)).toEqual([pa]);
    expect(plan.currentTeams.map(team => team.teamId)).toEqual([teamA]);
    expect(await readRosterPlan(prisma, a, seasonIds[0], undefined, [pb])).toMatchObject({ rows: [] });
    await prisma.tenant.update({ where: { id: a }, data: { status: "INACTIVE" } });
    try {
      expect(await readRosterPlan(prisma, a, seasonIds[0])).toMatchObject({ current: undefined, rows: [] });
    } finally {
      await prisma.tenant.update({ where: { id: a }, data: { status: "ACTIVE" } });
    }
  });
  it("requires all explicit predicates for restricted visibility, rather than any mention", async () => {
    const matching = await group({ type: "intersection", clauses: [{ type: "userIds", value: [ua] }, { type: "personIds", value: [pa] }] });
    const unmatched = await group({ type: "intersection", clauses: [{ type: "userIds", value: [ua] }, { type: "personIds", value: [pb] }] });
    const groups = await loadTargetGroupIds(ua, a);
    expect(groups).toContain(matching);
    expect(groups).not.toContain(unmatched);
    expect(await loadTargetGroupIds(ua)).toEqual([]);
  });
  it("canonical team selectors include only active owned current roster; foreign team rejects the whole selector", async () => {
    expect(await resolveTeamAudiencePersonIds(a, [teamA, teamA])).toEqual([pa]);
    await expect(resolveTeamAudiencePersonIds(a, [teamA, teamB])).rejects.toThrow("INVALID_TEAM_AUDIENCE");
    await expect(resolveTeamAudiencePersonIds(b, [teamA])).rejects.toThrow("INVALID_TEAM_AUDIENCE");
  });
  it("canonical unit selectors exclude foreign, inactive and inconsistent identities, and corrupt ancestry", async () => {
    const inactive = await prisma.person.create({ data: { tenantId: a, firstName: "Synthetic", lastName: "Inactive", isActive: false } });
    const wrong = await prisma.person.create({ data: { tenantId: a, firstName: "Synthetic", lastName: "Wrong" } });
    await prisma.orgUnitMembership.createMany({ data: [
      { tenantId: a, orgUnitId: unitA, personId: inactive.id },
      { tenantId: a, orgUnitId: unitA, personId: wrong.id, userId: ua },
      { tenantId: a, orgUnitId: unitA, personId: historical, endsAt: new Date("2000-01-01") },
      { tenantId: a, orgUnitId: unitA, userId: ua },
    ] });
    const corrupt = await prisma.orgUnit.create({ data: { tenantId: a, parentId: unitB, key: "corrupt", name: "Synthetic corrupt" } });
    unitIds.push(corrupt.id);
    expect(await resolveOrgUnitAudiencePersonIds(a, [unitA, unitA])).toEqual([pa]);
    await expect(resolveOrgUnitAudiencePersonIds(a, [unitA, unitB])).rejects.toThrow("INVALID_ORG_UNIT_AUDIENCE");
    await expect(resolveOrgUnitAudiencePersonIds(a, [corrupt.id])).rejects.toThrow("INVALID_ORG_UNIT_AUDIENCE");
  });
  it("canonical role selectors ignore scoped, revoked, archived and template sources; no legitimate club grant removed", async () => {
    const local = await prisma.role.findUniqueOrThrow({ where: { key: roleA } });
    const foreign = await prisma.role.findUniqueOrThrow({ where: { key: roleB } });
    const scopedUser = await createTestUser("scoped"); userIds.push(scopedUser.id);
    await createTestMembership(a, scopedUser.id);
    await prisma.person.create({ data: { tenantId: a, userId: scopedUser.id, firstName: "Synthetic", lastName: "Scoped" } });
    await prisma.userRole.create({ data: { tenantId: a, userId: scopedUser.id, roleId: local.id, orgUnitId: unitA, scopeMode: "THIS_ORG_UNIT" } });
    const revoked = await createTestUser("revoked"); userIds.push(revoked.id);
    await createTestMembership(a, revoked.id);
    await prisma.person.create({ data: { tenantId: a, userId: revoked.id, firstName: "Synthetic", lastName: "Revoked" } });
    await prisma.userRole.create({ data: { tenantId: a, userId: revoked.id, roleId: local.id } });
    await prisma.tenantMembership.updateMany({ where: { tenantId: a, userId: revoked.id }, data: { isActive: false } });
    const archived = await createTenantRoleFixture({ tenantId: a, name: "Synthetic archived" });
    await prisma.role.update({ where: { id: archived.id }, data: { isArchived: true } });
    const template = await createTenantRoleFixture({ tenantId: a, name: "Synthetic template" });
    await prisma.role.update({ where: { id: template.id }, data: { isTemplate: true } });
    expect(await resolveRoleAudiencePersonIds(a, [local.id])).toEqual([pa]);
    for (const invalid of [foreign.id, archived.id, template.id]) {
      await expect(resolveRoleAudiencePersonIds(a, [local.id, invalid])).rejects.toThrow("INVALID_ROLE_AUDIENCE");
    }
  });
  it("real sender access distinguishes player preview, trainer dispatch, and foreign or revoked membership", async () => {
    const team = { tenantId: a, senderUserId: ua, context: { kind: "TEAM", teamId: teamA } } as const;
    expect((await resolveSenderCommunicationScope({ ...team, mode: "PREVIEW" })).scope.allowedSubjectPersonIds).toEqual(new Set([pa]));
    expect((await resolveSenderCommunicationScope({ ...team, mode: "DISPATCH" })).scope.allowedSubjectPersonIds.size).toBe(0);
    const season = await prisma.teamSeason.findFirstOrThrow({ where: { teamId: teamA, season: { isActive: true } } });
    const trainer = await prisma.trainerTeamMember.create({ data: { teamSeasonId: season.id, personId: pa } });
    try {
      expect((await resolveSenderCommunicationScope({ ...team, mode: "DISPATCH" })).scope.allowedSubjectPersonIds).toEqual(new Set([pa]));
      expect((await resolveSenderCommunicationScope({ ...team, senderUserId: ub, mode: "DISPATCH" })).scope.allowedSubjectPersonIds.size).toBe(0);
      expect((await resolveSenderCommunicationScope({ ...team, context: { kind: "TEAM", teamId: teamB }, mode: "PREVIEW" })).scope.allowedSubjectPersonIds.size).toBe(0);
      await prisma.tenantMembership.updateMany({ where: { tenantId: a, userId: ua }, data: { isActive: false } });
      expect((await resolveSenderCommunicationScope({ ...team, mode: "DISPATCH" })).scope.allowedSubjectPersonIds.size).toBe(0);
    } finally {
      await prisma.tenantMembership.updateMany({ where: { tenantId: a, userId: ua }, data: { isActive: true } });
      await prisma.trainerTeamMember.delete({ where: { id: trainer.id } });
    }
  });
  it("real direct sender scope denies inactive membership and mismatched unit attribution", async () => {
    const synthetic = await createTestUser("sender"); userIds.push(synthetic.id);
    await createTestMembership(a, synthetic.id);
    const self = await prisma.person.create({ data: { tenantId: a, userId: synthetic.id, firstName: "Synthetic", lastName: "Sender" } });
    await ensurePermission(PERMISSIONS.COMMUNICATION_TEAM_SEND);
    const role = await createTenantRoleFixture({ tenantId: a, name: "Synthetic send", permissionKeys: [PERMISSIONS.COMMUNICATION_TEAM_SEND] });
    await prisma.userRole.create({ data: { tenantId: a, userId: synthetic.id, roleId: role.id } });
    await prisma.orgUnitMembership.create({ data: { tenantId: a, orgUnitId: unitA, userId: synthetic.id, personId: pa } });
    const input = { tenantId: a, senderUserId: synthetic.id, context: { kind: "DIRECT", tenantId: a }, mode: "DISPATCH" } as const;
    expect((await resolveSenderCommunicationScope(input)).scope.allowedSubjectPersonIds).toEqual(new Set([self.id]));
    await prisma.orgUnitMembership.create({ data: { tenantId: a, orgUnitId: unitA, userId: synthetic.id, personId: self.id } });
    expect((await resolveSenderCommunicationScope(input)).scope.allowedSubjectPersonIds).toEqual(new Set([self.id, pa]));
    await prisma.tenantMembership.updateMany({ where: { tenantId: a, userId: synthetic.id }, data: { isActive: false } });
    expect((await resolveSenderCommunicationScope(input)).scope.allowedSubjectPersonIds.size).toBe(0);
  });
  it("event origin uses the canonical seasonal owner and all owned tournament teams without foreign fallback", async () => {
    const secondary = await prisma.team.create({ data: { tenantId: a, name: "Synthetic second", slug: "second", category: "JUNIOREN" } });
    teamIds.push(secondary.id);
    const season = await prisma.teamSeason.findFirstOrThrow({ where: { teamId: teamA, season: { isActive: true } } });
    const event = await prisma.event.create({ data: {
      tenantId: a, title: "Synthetic tournament", type: "TOURNAMENT", source: "MANUAL",
      startAt: new Date("2099-01-01"), teamSeasonId: season.id, teamId: teamB,
    } });
    eventIds.push(event.id);
    await prisma.tournamentParticipant.createMany({ data: [
      { tenantId: a, eventId: event.id, teamId: teamA },
      { tenantId: a, eventId: event.id, teamId: secondary.id },
      { tenantId: b, eventId: event.id, teamId: teamB },
    ] });
    expect(await resolveEventSenderOrigin({ tenantId: a, eventId: event.id })).toEqual({ kind: "TEAMS", teamIds: expect.arrayContaining([teamA, secondary.id]) });
    expect(await resolveEventSenderOrigin({ tenantId: b, eventId: event.id })).toBeNull();
    await prisma.tournamentParticipant.create({ data: { tenantId: a, eventId: event.id, teamId: teamB } });
    expect(await resolveEventSenderOrigin({ tenantId: a, eventId: event.id })).toBeNull();
  });
  it("teamless tournament is not club-wide; team-only club event uses explicit owned invitations", async () => {
    const tournament = await prisma.event.create({ data: { tenantId: a, title: "Synthetic empty turnier", type: "TOURNAMENT", source: "MANUAL", startAt: new Date("2099-01-01") } });
    eventIds.push(tournament.id);
    expect(await resolveEventSenderOrigin({ tenantId: a, eventId: tournament.id })).toEqual({ kind: "TEAMS", teamIds: [] });
    const event = await prisma.event.create({ data: { tenantId: a, title: "Synthetic club event", type: "OTHER", source: "MANUAL", startAt: new Date("2099-01-01") } });
    eventIds.push(event.id);
    expect(await resolveEventSenderOrigin({ tenantId: a, eventId: event.id })).toEqual({ kind: "CLUB" });
    await prisma.eventParticipationAudienceEntry.create({ data: { tenantId: a, eventId: event.id, kind: "TEAM", teamId: teamA } });
    expect(await resolveEventSenderOrigin({ tenantId: a, eventId: event.id })).toEqual({ kind: "TEAMS", teamIds: [teamA] });
    await prisma.eventParticipationAudienceEntry.create({ data: { tenantId: a, eventId: event.id, kind: "TEAM", teamId: teamB } });
    expect(await resolveEventSenderOrigin({ tenantId: a, eventId: event.id })).toBeNull();
  });
  it("season organisation audience uses active primary roster, injured/absent players, and detects cross-tenant duplicate primary", async () => {
    const season = await prisma.teamSeason.findFirstOrThrow({ where: { teamId: teamA, season: { isActive: true } } });
    const injured = await prisma.person.create({ data: { tenantId: a, firstName: "Synthetic", lastName: "Injured" } });
    const absent = await prisma.person.create({ data: { tenantId: a, firstName: "Synthetic", lastName: "Absent" } });
    const inactive = await prisma.person.create({ data: { tenantId: a, firstName: "Synthetic", lastName: "Inactive player" } });
    const archivedPerson = await prisma.person.create({ data: { tenantId: a, firstName: "Synthetic", lastName: "Inactive person", isActive: false } });
    await prisma.playerSquadMember.createMany({ data: [
      { teamSeasonId: season.id, personId: injured.id, status: "INJURED" },
      { teamSeasonId: season.id, personId: absent.id, status: "ABSENT" },
      { teamSeasonId: season.id, personId: inactive.id, status: "INACTIVE" },
      { teamSeasonId: season.id, personId: archivedPerson.id, status: "ACTIVE" },
    ] });
    await prisma.teamSeasonOrgUnit.create({ data: { tenantId: a, teamSeasonId: season.id, orgUnitId: unitA, isPrimary: true } });
    const secondary = await prisma.orgUnit.create({ data: { tenantId: a, key: "secondary", name: "Synthetic secondary" } }); unitIds.push(secondary.id);
    await prisma.teamSeasonOrgUnit.create({ data: { tenantId: a, teamSeasonId: season.id, orgUnitId: secondary.id, isPrimary: false } });
    expect(await seasonAudiencePeople(a, season.seasonId, [secondary.id])).toEqual({ ids: [], count: 0 });
    expect(await seasonAudiencePeople(a, season.seasonId, [unitA])).toEqual({ ids: [pa, injured.id, absent.id].sort(), count: 1 });
    expect(await seasonAudiencePeople(b, season.seasonId, [unitA])).toEqual({ ids: [], count: 0 });
    const corrupt = await prisma.teamSeasonOrgUnit.create({ data: { tenantId: b, teamSeasonId: season.id, orgUnitId: unitB, isPrimary: true } });
    try {
      expect(await seasonAudiencePeople(a, season.seasonId, [unitA])).toBeNull();
      const placements = (await assignmentRows(a, season.seasonId)).find(row => row.id === season.id);
      expect(placements).toMatchObject({ ownershipConflict: true, orgUnits: expect.arrayContaining([{ orgUnitId: unitA, isPrimary: true, displayOrder: expect.any(Number) }]) });
      expect(JSON.stringify(placements)).not.toContain(unitB);
      expect((await loadSeasonCounts(a, season.seasonId, [unitA, secondary.id])).byUnit.get(unitA)?.primary).toBe(0);
    } finally {
      await prisma.teamSeasonOrgUnit.delete({ where: { id: corrupt.id } });
    }
    const foreignSecondary=await prisma.teamSeasonOrgUnit.create({data:{tenantId:a,teamSeasonId:season.id,orgUnitId:unitB,isPrimary:false}});
    try {
      expect(await seasonAudiencePeople(a,season.seasonId,[unitA])).toBeNull();
      expect((await assignmentRows(a,season.seasonId)).find(row=>row.id===season.id)?.ownershipConflict).toBe(true);
    } finally {await prisma.teamSeasonOrgUnit.delete({where:{id:foreignSecondary.id}});}
  });
  it("canonical preview and dispatch freeze only eligible current guardian routes, not opted-out or stale accounts", async () => {
    await ensurePermission(PERMISSIONS.COMMUNICATION_CLUB_SEND);
    const sender = await createTestUser("guardian-sender"); userIds.push(sender.id);
    await createTestMembership(a, sender.id);
    const role = await createTenantRoleFixture({ tenantId: a, name: "Synthetic club send", permissionKeys: [PERMISSIONS.COMMUNICATION_CLUB_SEND] });
    await prisma.userRole.create({ data: { tenantId: a, userId: sender.id, roleId: role.id } });
    const child = await prisma.person.create({ data: { tenantId: a, firstName: "Synthetic", lastName: "Recipient", dateOfBirth: new Date(Date.now() - 10 * 365 * 86400000) } });
    const guardians = [];
    for (const label of ["allowed", "muted", "revoked"]) {
      const user = await createTestUser("route-" + label); userIds.push(user.id);
      await createTestMembership(a, user.id, label !== "revoked");
      const guardian = await prisma.person.create({ data: { tenantId: a, userId: user.id, firstName: "Synthetic", lastName: label } });
      const relationship = await prisma.guardianRelationship.create({ data: { tenantId: a, childPersonId: child.id, guardianPersonId: guardian.id, isPrimary: label === "allowed" } });
      guardians.push({ user, guardian, relationship });
    }
    const [allowed, muted, revoked] = guardians;
    await prisma.userCommunicationPreference.create({ data: { tenantId: a, userId: muted.user.id, category: "CLUB_INFORMATION", channel: "IN_APP", explicitState: "DISABLED" } });
    const input: RecipientResolutionInput = {
      tenantId: a, senderActor: { userId: sender.id }, context: { kind: "ORGANISATION", tenantId: a },
      audience: { composition: "UNION", components: [{ explicit: { includePersonIds: [child.id] } }] },
      category: "CLUB_INFORMATION", channel: "IN_APP", mode: "PREVIEW",
    };
    const routes: string[] = [];
    expect((await resolveCommunicationRecipients(input, { previewRoutes: id => routes.push(id) })).effectiveRecipientPersonIds).toEqual([child.id]);
    expect(routes).toEqual([allowed.user.id]);
    const first = await resolveCommunicationRecipientsForDispatch(input, "synthetic-dispatch");
    expect(first.pipeline.deliveryTargets).toEqual([expect.objectContaining({
      subjectPersonId: child.id, deliveryUserId: allowed.user.id, guardianPersonId: allowed.guardian.id, viaGuardianSubstitution: true,
    })]);
    expect(first.pipeline.deliveryTargets.some(row => [muted.user.id, revoked.user.id].includes(row.deliveryUserId))).toBe(false);
    await prisma.tenantMembership.updateMany({ where: { tenantId: a, userId: allowed.user.id }, data: { isActive: false } });
    const after = await resolveCommunicationRecipientsForDispatch(input, "synthetic-dispatch");
    expect(after.pipeline.deliveryTargets).toEqual([]);
    expect(after.core.effectiveRecipientPersonIds).toEqual([]);
    // No snapshot, communication or notification persisted by either resolution.
    await prisma.guardianRelationship.deleteMany({ where: { id: { in: guardians.map(g => g.relationship.id) } } });
  });
  it("queued internal email eligibility uses actual active tenant membership and current person link", async () => {
    const user = await createTestUser("delivery"); userIds.push(user.id);
    await createTestMembership(a, user.id);
    const person = await prisma.person.create({ data: { tenantId: a, userId: user.id, firstName: "Synthetic", lastName: "Delivery", dateOfBirth: new Date("1980-01-01") } });
    const input = {
      tenantId: a, emailChannelEnabled: true, category: "CLUB_INFORMATION" as const,
      snapshot: { tenantId: a, recipientKind: "INTERNAL_IN_APP" as const, subjectPersonId: person.id, deliveryUserId: user.id, externalSnapshotJson: null },
    };
    expect(user.tenantId).toBeNull();
    expect(await resolveRecipientSnapshotEmailEligibility(input)).toEqual({ eligible: true, email: user.email, skipReason: null });
    await prisma.tenantMembership.updateMany({ where: { tenantId: a, userId: user.id }, data: { isActive: false } });
    // Even a legacy home tenant must not restore a revoked membership.
    await prisma.user.update({ where: { id: user.id }, data: { tenantId: a } });
    expect(await resolveRecipientSnapshotEmailEligibility(input)).toMatchObject({ eligible: false, email: null });
    await prisma.tenantMembership.updateMany({ where: { tenantId: a, userId: user.id }, data: { isActive: true } });
    await prisma.person.update({ where: { id: person.id }, data: { userId: null } });
    expect(await resolveRecipientSnapshotEmailEligibility(input)).toMatchObject({ eligible: false, email: null, skipReason: "SAFEGUARDING_BLOCKED" });
  });
  it("queued guardian eligibility denies a removed relationship and cross-tenant substitution", async () => {
    const user = await createTestUser("guardian-delivery"); userIds.push(user.id);
    await createTestMembership(a, user.id);
    const guardian = await prisma.person.create({ data: { tenantId: a, userId: user.id, firstName: "Synthetic", lastName: "Guardian" } });
    const child = await prisma.person.create({ data: { tenantId: a, firstName: "Synthetic", lastName: "Child", dateOfBirth: new Date(Date.now() - 10 * 365 * 86400000), email: "child@example.test" } });
    const local = await prisma.guardianRelationship.create({ data: { tenantId: a, childPersonId: child.id, guardianPersonId: guardian.id, isPrimary: true } });
    const foreign = await prisma.guardianRelationship.create({ data: { tenantId: a, childPersonId: child.id, guardianPersonId: pb } });
    try {
      const input = {
        tenantId: a, emailChannelEnabled: true, category: "TEAM_OPERATIONAL" as const,
        snapshot: { tenantId: a, recipientKind: "INTERNAL_IN_APP" as const, subjectPersonId: child.id, deliveryUserId: user.id, externalSnapshotJson: null, viaGuardianSubstitution: true, guardianPersonId: guardian.id, subjectMinorAtDispatch: true },
      };
      expect(await resolveRecipientSnapshotEmailEligibility(input)).toMatchObject({ eligible: true, email: user.email });
      // An active account in both clubs does not make a foreign Person a guardian in club A.
      await createTestMembership(a, ub);
      try {
        expect(await resolveRecipientSnapshotEmailEligibility({ ...input, snapshot: { ...input.snapshot, deliveryUserId: ub, guardianPersonId: pb } })).toMatchObject({ eligible: false, email: null });
      } finally {
        await prisma.tenantMembership.deleteMany({ where: { tenantId: a, userId: ub } });
      }
      await prisma.guardianRelationship.delete({ where: { id: local.id } });
      expect(await resolveRecipientSnapshotEmailEligibility(input)).toMatchObject({ eligible: false, email: null, skipReason: "SAFEGUARDING_BLOCKED" });
    } finally {
      await prisma.guardianRelationship.deleteMany({ where: { id: { in: [local.id, foreign.id] } } });
    }
  });
  it("queued external contact eligibility denies changed, archived and foreign contact identities", async () => {
    const contact = await prisma.communicationExternalContact.create({ data: { tenantId: a, emailNormalized: "external@example.test" } });
    const input = {
      tenantId: a, emailChannelEnabled: true, category: "CLUB_OPERATIONAL" as const,
      snapshot: { tenantId: a, recipientKind: "EXTERNAL_COMMUNICATION_CONTACT" as const, subjectPersonId: null, deliveryUserId: null, communicationExternalContactId: contact.id, externalSnapshotJson: { email: contact.emailNormalized, deliveryCapability: EXTERNAL_EMAIL_DELIVERY_CANDIDATE } },
    };
    expect(await resolveRecipientSnapshotEmailEligibility(input)).toMatchObject({ eligible: true, email: contact.emailNormalized });
    expect(await resolveRecipientSnapshotEmailEligibility({ ...input, tenantId: b, snapshot: { ...input.snapshot, tenantId: b } })).toMatchObject({ eligible: false, email: null });
    await prisma.communicationExternalContact.update({ where: { id: contact.id }, data: { emailNormalized: "new@example.test" } });
    expect(await resolveRecipientSnapshotEmailEligibility(input)).toMatchObject({ eligible: false, email: null });
    await prisma.communicationExternalContact.update({ where: { id: contact.id }, data: { emailNormalized: contact.emailNormalized, status: "ARCHIVED" } });
    expect(await resolveRecipientSnapshotEmailEligibility(input)).toMatchObject({ eligible: false, email: null });
  });
  it("uses v2 canonical include/exclude rules rather than the compatibility include-only clause", async () => {
    const id = await group({
      schemaVersion: 2,
      audience: { composition: "UNION", components: [{ explicit: { includePersonIds: [pa, historical, pb], excludePersonIds: [historical] } }] },
      resolverClause: { type: "personIds", value: [pa, historical, pb] },
    });
    expect((await resolveTargetGroup(id, a))?.personIds).toEqual([pa]);
  });
});
