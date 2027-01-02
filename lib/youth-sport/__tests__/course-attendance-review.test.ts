import { beforeAll, afterAll, beforeEach, expect, it, vi } from "vitest";
import { accessMigratedDatabase } from "../../../scripts/stage/access-memory.mjs";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { reviewCourseAttendance } from "../course-attendance-review";

const session = vi.hoisted(() => vi.fn());
vi.mock("@/lib/auth/get-request-auth-session", () => ({ getRequestAuthSession: session }));
vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));
let fixture: Awaited<ReturnType<typeof accessMigratedDatabase>>;
const tenantId = "club", teamSeasonId = "team-season", userId = "coordinator";
const user = { id: userId, activeMembershipId: "membership", activeTenantId: tenantId };
const lesson = { tenantId, teamSeasonId, trainingSeriesId: "course", sessionId: "lesson", coordinatorUserId: userId,
  effectiveDay: "2024-10-20", expectedPersonIds: ["recorded", "open", "missing"], leaderPersonId: null, credential: null };
const read = (change: Partial<Parameters<typeof reviewCourseAttendance>[1]> = {}) =>
  reviewCourseAttendance(fixture.db, { ...lesson, ...change }, "2024-11-01");

beforeAll(async () => {
  fixture = await accessMigratedDatabase();
  const db = fixture.db;
  await db.tenant.create({ data: { id: tenantId, key: tenantId, name: "Synthetic" } });
  await db.user.create({ data: { id: userId, email: "office@test.invalid", firstName: "Test", lastName: "Office", passwordHash: "unused" } });
  await db.tenantMembership.create({ data: { tenantId, userId, id: "membership" } });
  const role = await db.role.create({ data: { tenantId, name: "Coordinator", key: "course", scope: "TENANT" } });
  for (const key of [P.TEAMS_VIEW, P.TRAININGS_VIEW, P.PEOPLE_VIEW]) {
    const permission = await db.permission.upsert({ where: { key }, update: {}, create: { key, name: key, module: "TEAMS", scope: "TENANT" } });
    await db.rolePermission.create({ data: { roleId: role.id, permissionId: permission.id } });
  }
  await db.userRole.create({ data: { tenantId, userId, roleId: role.id } });
  await db.season.create({ data: { id: "season", key: "season", name: "Season", isActive: true,
    startDate: new Date("2024-07-01"), endDate: new Date("2025-06-30") } });
  await db.team.create({ data: { id: "team", tenantId, name: "Team", slug: "team", category: "JUNIOREN" } });
  await db.teamSeason.create({ data: { id: teamSeasonId, teamId: "team", seasonId: "season", displayName: "Team" } });
  await db.trainingSeries.create({ data: { id: "course", tenantId, teamSeasonId, title: "Private",
    startsAt: "10:00", endsAt: "11:00", timezone: "Europe/Zurich", planningStage: "APPROVED" } });
  await db.trainingSession.create({ data: { id: "lesson", tenantId, teamSeasonId, trainingSeriesId: "course",
    date: new Date("2024-10-20"), weekday: "SUNDAY", timezone: "Europe/Zurich",
    startAt: new Date("2024-10-20T08:00Z"), endAt: new Date("2024-10-20T09:00Z") } });
  for (const id of ["recorded", "open", "missing", "guest"]) {
    await db.person.create({ data: { id, tenantId, firstName: "Private", lastName: id, isPlayer: true } });
    await db.playerSquadMember.create({ data: { personId: id, teamSeasonId } });
    if (id !== "missing") await db.attendanceRecord.create({ data: { tenantId, teamSeasonId, trainingSessionId: "lesson",
      personId: id, eventKind: "TRAINING", note: "PRIVATE", status: id === "open" ? "OPEN" : "INJURED" } });
  }
},120000);
afterAll(async () => { await fixture?.close(); });
beforeEach(() => session.mockReset().mockResolvedValue({ user }));

it("counts only dated roster gaps without showing names, injury details or guest records", async () => {
  expect(await read()).toEqual([
    { sessionId: "lesson", day: lesson.effectiveDay, gap: "ATTENDANCE_MISSING", count: 2 },
    { sessionId: "lesson", day: lesson.effectiveDay, gap: "LEADER_MISSING", count: 1 },
  ]);
  expect((await read({ expectedPersonIds: null }))[0].gap).toBe("ROSTER_UNKNOWN");
  const where = { teamSeasonId, personId: "recorded" };
  await fixture.db.playerSquadMember.updateMany({ where, data: { status: "ARCHIVED" } });
  try { expect((await read())[0].gap).toBe("ROSTER_UNKNOWN"); }
  finally { await fixture.db.playerSquadMember.updateMany({ where, data: { status: "ACTIVE" } }); }
});
it("rejects stale dates and cross-scope coordinator, series and team substitutions", async () => {
  for (const change of [{ effectiveDay: "2024-10-21" }, { coordinatorUserId: "other" }, { tenantId: "other" },
    { teamSeasonId: "other" }, { trainingSeriesId: "other" }]) await expect(read(change)).rejects.toThrow();
  for (const change of [{ isImpersonating: true }, { activeMembershipId: "old" }]) {
    session.mockResolvedValueOnce({ user: { ...user, ...change } });
    await expect(read()).rejects.toThrow();
  }
});
it("reviews a rescheduled lesson only on its effective date and only while actionable", async () => {
  const sessions = fixture.db.trainingSession, where = { id: "lesson" };
  const effectiveDay = "2024-10-21";
  try {
    await sessions.update({ where, data: { overrideDate: new Date(effectiveDay),
      overrideStartAt: new Date("2024-10-21T08:00Z"), overrideEndAt: new Date("2024-10-21T09:00Z") } });
    await expect(read()).rejects.toThrow("Kursnachweise");
    expect((await read({ effectiveDay }))[0].day).toBe(effectiveDay);
    for (const status of ["MOVED", "POSTPONED", "CANCELLED", "RECURRENCE_REMOVED"] as const) {
      await sessions.update({ where, data: { status } });
      await expect(read({ effectiveDay })).rejects.toThrow("Kursnachweise");
    }
  } finally {
    await sessions.update({ where, data: { status: "SCHEDULED", overrideDate: null, overrideStartAt: null, overrideEndAt: null } });
  }
});
it("checks the last occupied local instant and original series bounds after an override",async()=>{
  const db=fixture.db, where={id:"lesson"}, series={id:"course"}, season={id:"season"};
  const effectiveDay="2024-10-27"; // Zurich returns to standard time.
  const midnight=new Date("2024-10-27T23:00:00Z");
  try{
    await db.season.update({where:season,data:{endDate:new Date(effectiveDay)}});
    await db.trainingSession.update({where,data:{overrideDate:new Date(effectiveDay),
      overrideStartAt:new Date("2024-10-27T22:00:00Z"),overrideEndAt:midnight}});
    expect((await read({effectiveDay}))[0].day).toBe(effectiveDay);
    await db.trainingSession.update({where,data:{overrideEndAt:new Date(+midnight+1)}});
    await expect(read({effectiveDay})).rejects.toThrow("Kursnachweise");
    await db.trainingSession.update({where,data:{overrideEndAt:midnight}});
    await db.trainingSeries.update({where:series,data:{validUntil:new Date("2024-10-19")}});
    await expect(read({effectiveDay})).rejects.toThrow("Kursnachweise");
    await db.trainingSeries.update({where:series,data:{validUntil:new Date("2024-10-20")}});
    expect((await read({effectiveDay}))[0].day).toBe(effectiveDay);
  }finally{
    await db.season.update({where:season,data:{endDate:new Date("2025-06-30")}});
    await db.trainingSeries.update({where:series,data:{validUntil:null}});
    await db.trainingSession.update({where,data:{overrideDate:null,overrideStartAt:null,overrideEndAt:null}});
  }
});
it("withholds the lesson if either series archive marker is set or approval is withdrawn", async () => {
  const series = fixture.db.trainingSeries;
  const where = { id: lesson.trainingSeriesId };
  const baseline = { status:"ACTIVE", archivedAt:null, planningStage:"APPROVED" } as const;
  try {
    for (const change of [
      {archivedAt:new Date("2024-11-02")}, {planningStage:"DRAFT"}, {status:"ARCHIVED"},
    ] as const) {
      await series.update({where, data:{...baseline, ...change}});
      await expect(read()).rejects.toThrow("Kursnachweise nicht verfügbar");
    }
  } finally {
    await series.update({where, data:baseline});
  }
  expect((await read())[0].count).toBe(2);
});

it("withholds a cancelled session and a live permission denial", async () => {
  const db = fixture.db, where = { id: "lesson" };
  await db.trainingSession.update({ where, data: { status: "CANCELLED" } });
  try { await expect(read()).rejects.toThrow(); }
  finally { await db.trainingSession.update({ where, data: { status: "SCHEDULED" } }); }
  const permission = await db.permission.findUniqueOrThrow({ where: { key: P.PEOPLE_VIEW } });
  await db.userPermissionOverride.create({ data: { tenantId, userId, permissionId: permission.id, effect: "DENY" } });
  await expect(read()).rejects.toThrow("Kursnachweise nicht verfügbar");
});
