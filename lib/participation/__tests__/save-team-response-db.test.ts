// @vitest-environment node
import type { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { POST } from "@/app/api/teams/[teamId]/team-seasons/[teamSeasonId]/participation/responses/route";

const state = vi.hoisted(() => ({ db: null as PrismaClient | null, auth: vi.fn(), invalidate: vi.fn() }));
vi.mock("@/lib/dashboard/read-model/invalidate", () => ({ notifyPersonalDashboardDomainMutation: state.invalidate }));
vi.mock("@/auth", () => ({ auth: state.auth }));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    if (!state.db) throw new Error("Missing isolated fixture");
    return state.db;
  },
}));

let fixture: Awaited<ReturnType<typeof accessDatabase>>;
const staff = "recorder";
const manager = "manager";
const signIn = (id: string, membershipId = "member-" + id) =>
  state.auth.mockResolvedValue({ user: { id, activeTenantId: "club", activeMembershipId: membershipId } });
const entry = (personId: string) => ({ personId, status: "YES", note: "Private reason" });
const single = { eventKind: "MATCH", eventId: "match", ...entry("active") };

async function submit(body: unknown, afterGate?: () => Promise<unknown>) {
  const request = new NextRequest("https://fixture.invalid/responses", {
    method: "POST", body: JSON.stringify(body),
  });
  if (afterGate) {
    const read = request.json.bind(request);
    vi.spyOn(request, "json").mockImplementation(async () => {
      await afterGate();
      return read();
    });
  }
  return POST(request, { params: Promise.resolve({ teamId: "team", teamSeasonId: "home" }) });
}

beforeAll(async () => {
  fixture = await accessDatabase();
  const db = fixture.db;
  state.db = db;
  const date = new Date("2026-10-12T17:00:00Z");
  await db.tenant.createMany({ data: ["club", "other"].map(id => ({ id, name: id, key: id })) });
  await db.user.createMany({ data: [manager, staff, "actor"].map(id => ({
    id, email: id + "@fixture.invalid", firstName: "Test", lastName: id, passwordHash: "fixture-only",
  })) });
  await db.tenantMembership.createMany({ data: [manager, staff].map(userId => ({
    id: "member-" + userId, userId, tenantId: "club", isActive: true,
  })) });
  await db.permission.createMany({ data: ["teams.manage", "teams.view"].map(id => ({
    id, key: id, module: "TEAMS", name: id, grantableByAdmin: true,
  })) });
  await db.userPermissionOverride.createMany({ data: [manager, staff].map(userId => ({
    tenantId: "club", userId, permissionId: userId === manager ? "teams.manage" : "teams.view", effect: "ALLOW",
  })) });
  await db.season.create({ data: {
    id: "season", name: "Current", key: "current", isActive: true, startDate: date, endDate: new Date(+date + 86400000),
  } });
  for (const id of ["home", "sibling"]) {
    const teamId = id === "home" ? "team" : "second";
    await db.team.create({ data: { id: teamId, name: id, slug: id, tenantId: "club", category: "JUNIOREN" } });
    await db.teamSeason.create({ data: { id, teamId, displayName: id, seasonId: "season", status: "ACTIVE" } });
  }
  const players = ["active", "injured", "absent", "former", "archived", "inactive", "foreign", "nonplayer"];
  await db.person.createMany({ data: [...players, staff].map(id => ({
    id, firstName: "Test", lastName: id, userId: id === staff ? staff : null,
    tenantId: id === "foreign" ? "other" : "club", isActive: id !== "inactive",
    isPlayer: id !== staff && id !== "nonplayer",
  })) });
  await db.playerSquadMember.createMany({ data: players.map(personId => ({
    teamSeasonId: "home", personId,
    status: personId === "injured" ? "INJURED" : personId === "absent" ? "ABSENT" :
      personId === "former" ? "INACTIVE" : personId === "archived" ? "ARCHIVED" : "ACTIVE",
  })) });
  await db.teamStaffAssignment.create({ data: {
    id: "grant", teamSeasonId: "home", personId: staff, role: "CARE", recordAttendance: true, updatedBy: manager,
  } });
  await db.event.createMany({ data: [
    { id: "match" }, { id: "conflict", teamSeasonId: "sibling" },
    { id: "cup", type: "TOURNAMENT" as const, teamSeasonId: "home", seasonId: null },
    { id: "club", type: "OTHER" as const },
  ].map(event => ({
    tenantId: "club", teamId: "team", seasonId: "season", type: "MATCH" as const,
    source: "MANUAL" as const, startAt: date, title: event.id, ...event,
  })) });
  await db.trainingSeries.createMany({ data: ["home", "sibling"].map(id => ({
    id, tenantId: "club", teamSeasonId: id, title: id, startsAt: "17:00", endsAt: "18:00",
  })) });
  await db.trainingSession.createMany({ data: ["home", "sibling"].map(id => ({
    id, trainingSeriesId: id, tenantId: "club", teamSeasonId: "home", weekday: "MONDAY", date,
    startAt: date, endAt: new Date(+date + 3600000), timezone: "UTC",
  })) });
}, 60_000);

afterAll(async () => { if (fixture) await fixture.close(); });
beforeEach(async () => {
  const db = fixture.db;
  await db.tenantMembership.updateMany({ data: { isActive: true } });
  await db.participationResponse.deleteMany();
  state.invalidate.mockReset();
  await db.auditLog.deleteMany();
  await db.teamStaffAssignment.update({ where: { id: "grant" }, data: { recordAttendance: true } });
  await db.userPermissionOverride.updateMany({ data: { effect: "ALLOW" } });
  await db.season.update({ where: { id: "season" }, data: { isActive: true } });
  signIn(manager);
});

it("audits creation, edits and reopening without disclosing reasons", async () => {
  const response = await submit({ ...single, responseSource: "PLAYER", updatedByUserId: staff });
  expect(response.status).toBe(200);
  const data = await response.json();
  expect(data).toEqual({ status: "YES", id: expect.any(String) });
  const db = fixture.db;
  const where = { id: data.id };
  expect(await db.participationResponse.findUniqueOrThrow({ where })).toMatchObject({
    status: "YES", note: "Private reason", responseSource: "TRAINER", respondedByUserId: manager,
    updatedByUserId: manager, respondedAt: expect.any(Date),
  });
  expect((await submit({ ...single, status: "OPEN", note: undefined })).status).toBe(200);
  expect(await db.participationResponse.findUniqueOrThrow({ where })).toMatchObject({
    status: "OPEN", respondedAt: null, note: "Private reason",
  });
  expect((await submit({ ...single, status: "NO", note: null })).status).toBe(200);
  expect((await db.participationResponse.findUniqueOrThrow({ where })).note).toBeNull();
  const logs = await db.auditLog.findMany({ where: { entityId: data.id, moduleKey: "participation" } });
  expect(logs).toHaveLength(3);
  expect(JSON.stringify(logs)).not.toContain("Private reason");
  expect(logs.find(l => l.action === "PARTICIPATION_RESPONSE")?.afterJson).toMatchObject({
    eventId: "match", personId: "active", status: "YES",
  });
  expect(logs.filter(l => l.action === "PARTICIPATION_UPDATE").map(l => l.beforeJson)).toEqual(
    expect.arrayContaining([expect.objectContaining({ status: "YES" }), expect.objectContaining({ status: "OPEN" })]),
  );
  expect(state.invalidate).toHaveBeenCalledWith({ tenantId: "club", personId: "active" });
  expect(await db.attendanceRecord.count()).toBe(0);
});

it.each(["former", "archived", "inactive", "foreign", "nonplayer", "missing"])(
  "rejects ineligible player %s before saving", async personId => {
    expect((await submit({ ...single, personId })).status).toBe(400);
    expect(await fixture.db.participationResponse.count()).toBe(0);
    expect(await fixture.db.auditLog.count()).toBe(0);
  },
);
it.each(["injured", "absent"])("keeps current %s players eligible", async personId => {
  expect((await submit({ ...single, personId, status: "MAYBE" })).status).toBe(200);
});

it.each([
  { teamSeasonId: "sibling" }, { trainingSessionId: "home" }, { eventKind: "TOURNAMENT" as const },
])("does not overwrite a contradictory historical response %#", async extra => {
  const old = await fixture.db.participationResponse.create({ data: {
    tenantId: "club", teamSeasonId: "home", personId: "active", eventId: "match",
    eventKind: "MATCH", status: "NO", note: "Keep this", ...extra,
  } });
  expect((await submit(single)).status).toBe(409);
  expect(await fixture.db.participationResponse.findMany()).toEqual([old]);
  expect(await fixture.db.auditLog.count()).toBe(0);
});

it("keeps participation manager-only even with a staff attendance grant", async () => {
  signIn(staff);
  expect((await submit(single)).status).toBe(403);
  state.auth.mockResolvedValue(null);
  expect((await submit(single)).status).toBe(401);
  expect(await fixture.db.participationResponse.count()).toBe(0);
});

it("rejects a retired membership even when the user still has rights", async () => {
  signIn(manager, "retired");
  expect((await submit(single)).status).toBe(403);
  expect(await fixture.db.participationResponse.count()).toBe(0);
});
it("rechecks a manager permission revoked after authorization", async () => {
  const response = await submit(single, () => fixture.db.userPermissionOverride.updateMany({
    where: { userId: manager }, data: { effect: "DENY" },
  }));
  expect(response.status).toBe(403);
  expect(await fixture.db.participationResponse.count()).toBe(0);
});
it("does not record against a former season", async () => {
  const response = await submit(single, () => fixture.db.season.update({
    where: { id: "season" }, data: { isActive: false },
  }));
  expect(response.status).toBe(403);
  expect(await fixture.db.participationResponse.count()).toBe(0);
});
it.each([
  { ...single, eventId: "conflict" },
  { eventKind: "TRAINING", trainingSessionId: "sibling", ...entry("active") },
  { ...single, eventKind: "TOURNAMENT" }, { ...single, eventId: "missing" },
])("rejects unavailable or conflicting team events %#", async body => {
  expect((await submit(body)).status).toBe(404);
  expect(await fixture.db.participationResponse.count()).toBe(0);
  expect(state.invalidate).not.toHaveBeenCalled();
});

it.each([
  { ...single, eventId: "club", eventKind: "CLUB_EVENT" },
  { ...single, trainingSessionId: "home" },
  { ...single, eventKind: "UNKNOWN" }, { ...single, status: "PRESENT" },
  { ...single, eventId: " " }, { ...single, personId: [] }, { ...single, note: {} }, null,
])("rejects conflicting or malformed inputs %#", async body => {
  expect((await submit(body)).status).toBe(400);
  expect(await fixture.db.participationResponse.count()).toBe(0);
});
it("keeps canonical tournaments, training, and separate actor and effective identities", async () => {
  state.auth.mockResolvedValue({ user: {
    id: "actor", actorUserId: "actor", effectiveUserId: manager, isImpersonating: true,
    activeTenantId: "club", activeMembershipId: "member-" + manager,
  } });
  expect((await submit({ ...single, eventKind: "TOURNAMENT", eventId: "cup" })).status).toBe(200);
  expect((await submit({ eventKind: "TRAINING", trainingSessionId: "home", ...entry("active") })).status).toBe(200);
  const logs = await fixture.db.auditLog.findMany({ where: { actorUserId: "actor" } });
  expect(logs).toHaveLength(2);
  expect(await fixture.db.participationResponse.count({ where: {
    respondedByUserId: manager, updatedByUserId: manager,
  } })).toBe(2);
  expect(logs[0]?.metadataJson).toMatchObject({ effectiveUserId: manager });
});

it.each(["create", "update"])("rolls back %s when audit persistence fails", async action => {
  const db = fixture.db;
  if (action === "update") {
    await db.participationResponse.create({ data: {
      tenantId: "club", teamSeasonId: "home", personId: "active", eventId: "match",
      eventKind: "MATCH", status: "NO", note: "Existing",
    } });
  }
  const before = await db.participationResponse.findMany();
  // Disposable local fixture only. Reject audit insertion after the response write.
  await db.$executeRaw`ALTER TABLE "AuditLog" ADD CONSTRAINT "fixture_response_audit_failure"
    CHECK ("moduleKey" <> 'participation')`;
  try {
    await expect(submit(single)).rejects.toThrow(/fixture_response_audit_failure|constraint/i);
    expect(await db.participationResponse.findMany()).toEqual(before);
    expect(await db.auditLog.count()).toBe(0);
    expect(state.invalidate).not.toHaveBeenCalled();
  } finally {
    await db.$executeRaw`ALTER TABLE "AuditLog" DROP CONSTRAINT "fixture_response_audit_failure"`;
  }
});

it("denies an inactive membership after the initial manager gate", async () => {
  const response = await submit(single, () => fixture.db.tenantMembership.updateMany({
    where: { userId: manager }, data: { isActive: false },
  }));
  expect(response.status).toBe(403);
  expect(await fixture.db.participationResponse.count()).toBe(0);
});

it("rejects a session without an exact membership and a mixed identity", async () => {
  for (const identity of [
    { id: manager, activeMembershipId: null },
    { id: staff, effectiveUserId: manager, activeMembershipId: "member-" + manager },
  ]) {
    state.auth.mockResolvedValue({ user: { activeTenantId: "club", ...identity } });
    expect((await submit(single)).status).toBe(403);
  }
  expect(await fixture.db.participationResponse.count()).toBe(0);
});

it("rejects a replacement membership introduced between the gate and the transaction", async () => {
  const db = fixture.db;
  try {
    const response = await submit(single, () => db.tenantMembership.update({
      where: { id: "member-manager" }, data: { id: "new-member" },
    }));
    expect(response.status).toBe(403);
    expect(await db.participationResponse.count()).toBe(0);
    expect(await db.auditLog.count()).toBe(0);
    expect(state.invalidate).not.toHaveBeenCalled();
  } finally {
    await db.tenantMembership.updateMany({ where: { id: "new-member" }, data: { id: "member-manager" } });
  }
});

it("does not transfer authority to a different team in the URL", async () => {
  const response = await POST(new NextRequest("https://fixture.invalid/responses", {
    method: "POST", body: JSON.stringify(single),
  }), { params: Promise.resolve({ teamId: "second", teamSeasonId: "home" }) });
  expect(response.status).toBe(404);
  expect(await fixture.db.participationResponse.count()).toBe(0);
});

it("rejects invalid JSON without a write", async () => {
  const response = await POST(new NextRequest("https://fixture.invalid/responses", {
    method: "POST", body: "{",
  }), { params: Promise.resolve({ teamId: "team", teamSeasonId: "home" }) });
  expect(response.status).toBe(400);
  expect(await fixture.db.participationResponse.count()).toBe(0);
});
