// @vitest-environment node
import type { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { POST } from "@/app/api/teams/[teamId]/team-seasons/[teamSeasonId]/attendance/records/route";

const state = vi.hoisted(() => ({ db: null as PrismaClient | null, auth: vi.fn() }));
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
const entry = (personId: string) => ({ personId, status: "PRESENT", note: "Private reason" });
const single = { eventKind: "MATCH", eventId: "match", ...entry("active") };
const sheet = (...ids: string[]) => ({ eventKind: "MATCH", eventId: "match", entries: ids.map(entry) });

async function submit(body: unknown, afterGate?: () => Promise<unknown>) {
  const request = new NextRequest("https://fixture.invalid/records", {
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
  await db.attendanceRecord.deleteMany();
  await db.auditLog.deleteMany();
  await db.teamStaffAssignment.update({ where: { id: "grant" }, data: { recordAttendance: true } });
  await db.userPermissionOverride.updateMany({ data: { effect: "ALLOW" } });
  await db.season.update({ where: { id: "season" }, data: { isActive: true } });
  signIn(manager);
});

it("records a complete staff sheet and audits changes without free text", async () => {
  signIn(staff);
  const response = await submit(sheet("active", "injured", "absent"));
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ updatedCount: 3 });
  const edit = await submit({ ...single, status: "EXCUSED", note: "Another private reason" });
  expect(edit.status).toBe(200);
  const row = await fixture.db.attendanceRecord.findFirstOrThrow({ where: { personId: "active" } });
  expect(row).toMatchObject({ status: "EXCUSED", note: "Another private reason", updatedByUserId: staff });
  const logs = await fixture.db.auditLog.findMany({ where: { actorUserId: staff, moduleKey: "attendance" } });
  expect(logs).toHaveLength(4);
  expect(JSON.stringify(logs)).not.toMatch(/private reason/i);
  expect(logs.find(l => l.action === "ATTENDANCE_UPDATE")?.beforeJson).toMatchObject({ status: "PRESENT" });
});

it.each(["former", "archived", "inactive", "foreign", "nonplayer", "missing"])(
  "does not leave partial records or audits when the second player is %s", async id => {
    expect((await submit(sheet("active", id))).status).toBeGreaterThanOrEqual(400);
    expect(await fixture.db.attendanceRecord.count()).toBe(0);
    expect(await fixture.db.auditLog.count()).toBe(0);
  },
);
it("does not replace an existing record owned by a sibling team season", async () => {
  const old = await fixture.db.attendanceRecord.create({ data: {
    tenantId: "club", teamSeasonId: "sibling", personId: "active", eventId: "match",
    eventKind: "MATCH", status: "EXCUSED", note: "Keep this",
  } });
  expect((await submit(single)).status).toBe(409);
  expect(await fixture.db.attendanceRecord.findUnique({ where: { id: old.id } })).toEqual(old);
});

it.each([manager, staff])("rejects an old session membership even if %s has a replacement", async id => {
  signIn(id, "retired-membership");
  expect((await submit(single)).status).toBe(403);
  expect(await fixture.db.attendanceRecord.count()).toBe(0);
});
it("rechecks the staff grant after request parsing", async () => {
  signIn(staff);
  const response = await submit(single, () => fixture.db.teamStaffAssignment.update({
    where: { id: "grant" }, data: { recordAttendance: false },
  }));
  expect(response.status).toBe(403);
  expect(await fixture.db.attendanceRecord.count()).toBe(0);
});
it.each([manager, staff])("denies a revoked tenant permission for %s after request parsing", async userId => {
  signIn(userId);
  const response = await submit(single, () => fixture.db.userPermissionOverride.updateMany({
    where: { userId }, data: { effect: "DENY" },
  }));
  expect(response.status).toBe(403);
  expect(await fixture.db.attendanceRecord.count()).toBe(0);
});
it("does not record against a former season", async () => {
  const response = await submit(single, () => fixture.db.season.update({
    where: { id: "season" }, data: { isActive: false },
  }));
  expect(response.status).toBeGreaterThanOrEqual(400);
  expect(await fixture.db.attendanceRecord.count()).toBe(0);
});
it.each([
  { ...single, eventId: "conflict" },
  { eventKind: "TRAINING", trainingSessionId: "sibling", ...entry("active") },
  { ...single, eventId: "club", eventKind: "CLUB_EVENT" },
  { ...single, trainingSessionId: "home" },
  sheet("active", "active"),
  { ...single, entries: null },
])("rejects conflicting or malformed inputs %#", async body => {
  expect((await submit(body)).status).toBeGreaterThanOrEqual(400);
  expect(await fixture.db.attendanceRecord.count()).toBe(0);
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
  expect(logs[0]?.metadataJson).toMatchObject({ effectiveUserId: manager });
});

it("rolls back an earlier edit and its audit when the second audit fails", async () => {
  const db = fixture.db;
  const old = await db.attendanceRecord.create({ data: {
    tenantId: "club", teamSeasonId: "home", personId: "active", eventId: "match",
    eventKind: "MATCH", status: "EXCUSED", note: "Keep this",
  } });
  // Disposable test database only. Reject the second player's audit after both writes.
  await db.$executeRaw`ALTER TABLE "AuditLog" ADD CONSTRAINT "fixture_audit_failure"
    CHECK (("afterJson"->>'personId') IS DISTINCT FROM 'injured')`;
  try {
    await expect(submit(sheet("active", "injured"))).rejects.toThrow(/fixture_audit_failure|constraint/i);
    expect(await db.attendanceRecord.findMany()).toEqual([old]);
    expect(await db.auditLog.count()).toBe(0);
  } finally {
    await db.$executeRaw`ALTER TABLE "AuditLog" DROP CONSTRAINT "fixture_audit_failure"`;
  }
});

it("preserves omitted notes and allows an explicit clear", async () => {
  const db = fixture.db;
  expect((await submit(single)).status).toBe(200);
  expect((await submit({ ...single, note: undefined, status: "OPEN" })).status).toBe(200);
  expect((await db.attendanceRecord.findFirstOrThrow()).note).toBe("Private reason");
  expect((await submit({ ...single, note: null })).status).toBe(200);
  expect((await db.attendanceRecord.findFirstOrThrow()).note).toBeNull();
});

it("denies an inactive membership after the initial manager gate", async () => {
  const response = await submit(single, () => fixture.db.tenantMembership.updateMany({
    where: { userId: manager }, data: { isActive: false },
  }));
  expect(response.status).toBe(403);
  expect(await fixture.db.attendanceRecord.count()).toBe(0);
});

it("rejects a session without an exact membership and a mixed identity", async () => {
  for (const identity of [
    { id: manager, activeMembershipId: null },
    { id: staff, effectiveUserId: manager, activeMembershipId: "member-" + manager },
  ]) {
    state.auth.mockResolvedValue({ user: { activeTenantId: "club", ...identity } });
    expect((await submit(single)).status).toBe(403);
  }
  expect(await fixture.db.attendanceRecord.count()).toBe(0);
});
