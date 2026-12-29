import type { PlayerSquadStatus, PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { GET } from "@/app/api/teams/[teamId]/team-seasons/[teamSeasonId]/attendance/events/sheet/route";
import {
  getEventAttendanceSheet, getPlayerAttendanceHistory, getTeamAttendanceOverview, listAttendanceEventOptions,
} from "../queries";

import { GET as overview } from "@/app/api/teams/[teamId]/team-seasons/[teamSeasonId]/attendance/route";
import { GET as options } from "@/app/api/teams/[teamId]/team-seasons/[teamSeasonId]/attendance/events/route";
import { GET as history } from "@/app/api/teams/[teamId]/team-seasons/[teamSeasonId]/attendance/players/[personId]/route";
import Page from "@/app/(admin)/dashboard/teams/[teamId]/anwesenheit/page";

// Use real API permissions and projections. Isolate the surrounding cockpit and client components.
const state = vi.hoisted(() => ({ db: null as PrismaClient | null, auth: vi.fn(), cockpit: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    if (!state.db) throw new Error("Missing disposable database");
    return state.db;
  },
}));
vi.mock("@/auth", () => ({ auth: state.auth }));
vi.mock("@/lib/auth/get-request-auth-session", () => ({ getRequestAuthSession: state.auth }));
vi.mock("@/lib/teams/team-cockpit-layout", () => ({ requireTeamCockpitAccess: state.cockpit }));
vi.mock("@/components/admin/teams/TeamAttendanceSection", () => ({ default: () => null }));
vi.mock("@/components/ui/page", () => ({ SectionCard: () => null }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));

let fixture: Awaited<ReturnType<typeof accessDatabase>>;
beforeAll(async () => {
  fixture = await accessDatabase();
  const db = fixture.db;
  state.db = db;
  const startAt = new Date("2026-10-12T17:00:00Z");
  await db.tenant.createMany({ data: ["a", "b"].map(id => ({ id, key: id, name: id })) });
  for (const [id, key] of [["viewer", "teams.view"], ["manager", "teams.manage"], ["deleter", "teams.delete"]]) {
    await db.user.create({ data: {
      id, email: id + "@fixture.invalid", firstName: "Test", lastName: id, passwordHash: "fixture-only",
    } });
    await db.tenantMembership.create({ data: { id: "member-" + id, tenantId: "a", userId: id, isActive: true } });
    await db.permission.create({ data: { id: key, key, name: key, module: "TEAMS" } });
    await db.userPermissionOverride.create({ data: { userId: id, tenantId: "a", permissionId: key, effect: "ALLOW" } });
  }
  await db.season.createMany({ data: ["current", "former"].map(id => ({
    id, key: id, name: id, isActive: id === "current", startDate: startAt, endDate: new Date(+startAt + 86400000),
  })) });
  const teams = ["one", "two", "disabled", "archived", "foreign"];
  await db.team.createMany({ data: teams.map(id => ({
    id, slug: id, name: id, tenantId: id === "foreign" ? "b" : "a",
    category: "JUNIOREN", isActive: id !== "disabled",
  })) });
  await db.teamSeason.createMany({ data: [...teams, "old"].map(id => ({
    id, displayName: id, teamId: id === "old" ? "one" : id,
    seasonId: id === "old" ? "former" : "current", status: id === "archived" ? "ARCHIVED" : "ACTIVE",
  })) });
  const people = ["active", "absent", "injured", "former", "archived", "inactive", "nonplayer", "foreign", "other"];
  await db.person.createMany({ data: people.map(id => ({
    id, tenantId: id === "foreign" ? "b" : "a", firstName: "Test", lastName: id,
    isActive: id !== "inactive", isPlayer: id !== "nonplayer",
  })) });
  const statuses: Record<string, PlayerSquadStatus> = {
    absent: "ABSENT", injured: "INJURED", former: "INACTIVE", archived: "ARCHIVED",
  };
  await db.playerSquadMember.createMany({ data: [
    ...people.map(personId => ({
      personId, teamSeasonId: personId === "other" ? "two" : "one",
      status: statuses[personId] ?? "ACTIVE",
    })),
    ...["old", "archived", "disabled"].map(teamSeasonId => ({ personId: "active", teamSeasonId })),
  ] });
  await db.trainingSeries.createMany({ data: ["one", "foreign"].map(id => ({
    id, tenantId: id === "one" ? "a" : "b", teamSeasonId: id, title: id, startsAt: "17:00", endsAt: "18:00",
  })) });
  await db.trainingSession.createMany({ data: ["one", "foreign"].map(trainingSeriesId => ({
    trainingSeriesId, tenantId: "a", teamSeasonId: "one", id: "session-" + trainingSeriesId,
    weekday: "MONDAY", date: startAt, startAt, endAt: new Date(+startAt + 3600000), timezone: "UTC",
  })) });
  // Independent foreign keys permit contradictory legacy references.
  await db.event.createMany({ data: [
    { id: "match" }, { id: "conflict", teamSeasonId: "two" }, { id: "wrong-team", teamId: "two" },
    { id: "wrong-season", seasonId: "former" }, { id: "foreign", tenantId: "b" },
    { id: "cup", type: "TOURNAMENT" as const, teamSeasonId: "one", seasonId: null },
    { id: "wrong-cup", type: "TOURNAMENT" as const, teamSeasonId: "two" },
    { id: "club", type: "OTHER" as const },
  ].map(event => ({
    tenantId: "a", teamId: "one", seasonId: "current", type: "MATCH" as const,
    source: "MANUAL" as const, startAt, title: event.id, ...event,
  })) });
  await db.attendanceRecord.createMany({ data: [
    ...people.map(personId => ({ personId, eventId: "match", eventKind: "MATCH" as const })),
    ...["conflict", "wrong-team", "wrong-season", "foreign", "cup", "wrong-cup"].map(eventId => ({
      personId: "active", eventId, eventKind: eventId.endsWith("cup") ? "TOURNAMENT" as const : "MATCH" as const,
    })),
    ...["one", "foreign"].map(id => ({
      personId: "active", trainingSessionId: "session-" + id, eventKind: "TRAINING" as const,
    })),
  ].map(row => ({ ...row, tenantId: "a", teamSeasonId: "one", status: "PRESENT" as const, note: "Restricted" })) });
}, 60_000);
afterAll(async () => { if (fixture) await fixture.close(); });

const signIn = (id: string, membership: string | null = "member-" + id) => {
  state.auth.mockResolvedValue({ user: { id, activeTenantId: "a", activeMembershipId: membership } });
  state.cockpit.mockResolvedValue({
    viewerId: id, tenantId: "a", canManage: id === "manager", canViewAttendance: id !== "deleter",
    team: { id: "one", currentTeamSeasonId: "one" },
  });
};
beforeEach(() => { signIn("viewer"); });

const expected = ["absent", "active", "injured"];
it("returns the current club roster in the overview and sheet, including absent and injured players", async () => {
  const overview = await getTeamAttendanceOverview("a", "one");
  const sheet = await getEventAttendanceSheet("a", "one", { eventKind: "MATCH", eventId: "match" });
  expect(overview.players.map(p => p.personId).sort()).toEqual(expected);
  expect(sheet.entries.map(p => p.personId).sort()).toEqual(expected);
  expect(sheet.entries.every(p => p.note === "Restricted")).toBe(true);
});
it.each(["former", "archived", "inactive", "nonplayer", "foreign", "other"])(
  "withholds notes from out-of-scope player history for %s", async id => {
    expect(await getPlayerAttendanceHistory("a", "one", id)).toEqual([]);
  },
);
it.each(["old", "archived", "disabled"])("withholds the roster for %s", async id => {
  expect((await getTeamAttendanceOverview("a", id)).players).toEqual([]);
});
it("counts only the same eligible events that can appear in history", async () => {
  const history = await getPlayerAttendanceHistory("a", "one", "active");
  expect(history.map(row => row.eventTitle).sort()).toEqual(["cup", "match", "one"]);
  const overview = await getTeamAttendanceOverview("a", "one");
  expect(overview.players.find(p => p.personId === "active")?.eventCount).toBe(3);
});
it("discovers the canonical tournament without a legacy season and excludes conflicting references", async () => {
  const options = await listAttendanceEventOptions("a", "one", "one");
  expect(options.map(o => o.eventId ?? o.trainingSessionId).sort()).toEqual(["cup", "match", "session-one"]);
});

it.each([
  ["eventKind=MATCH&eventId=conflict", 404],
  ["eventKind=TOURNAMENT&eventId=wrong-cup", 404],
  ["eventKind=TRAINING&trainingSessionId=session-foreign", 404],
  ["eventKind=CLUB_EVENT&eventId=club", 400],
  ["eventKind=unknown&eventId=match", 400],
  ["eventKind=MATCH&eventId=match&trainingSessionId=session-one", 400],
  ["eventKind=MATCH", 400],
  ["eventKind=TOURNAMENT&eventId=cup", 200],
  ["eventKind=TRAINING&trainingSessionId=session-one", 200],
])("validates sheet reference %s", async (query, status) => {
  const response = await GET(new NextRequest("https://fixture.invalid/sheet?" + query), {
    params: Promise.resolve({ teamId: "one", teamSeasonId: "one" }),
  });
  expect(response.status).toBe(status);
  if (status !== 200) expect(await response.text()).not.toContain("Restricted");
});

const routes = { overview, history, options, sheet: GET };
const request = () => new NextRequest("https://fixture.invalid/attendance?eventKind=MATCH&eventId=match");
const context = { params: Promise.resolve({ teamId: "one", teamSeasonId: "one", personId: "active" }) };

it.each(Object.entries(routes))("%s withholds data from a stale membership and prevents caching", async (_, get) => {
  signIn("viewer", "retired");
  const stale = await get(request(), context);
  expect(stale.status).toBe(403);
  expect(await stale.text()).not.toContain("Restricted");
  signIn("viewer");
  const ok = await get(request(), context);
  expect(ok.status).toBe(200);
  expect(ok.headers.get("cache-control")).toContain("no-store");
});

it("keeps delete-only access separate from private attendance", async () => {
  signIn("deleter");
  expect((await history(request(), context)).status).toBe(403);
  await expect(Page(context)).rejects.toThrow("NOT_FOUND");
});
it("rejects a missing membership, unrelated viewer and mixed session identity", async () => {
  signIn("viewer", null);
  expect((await history(request(), context)).status).toBe(403);
  signIn("viewer", "member-manager");
  expect((await history(request(), context)).status).toBe(403);
  state.auth.mockResolvedValue({ user: {
    id: "viewer", effectiveUserId: "manager", activeMembershipId: "member-manager", activeTenantId: "a",
  } });
  expect((await history(request(), context)).status).toBe(403);
});
it("protects the page while keeping current managers and viewers in their existing roles", async () => {
  signIn("manager");
  expect((await Page(context)).props.canManage).toBe(true);
  signIn("viewer");
  expect((await Page(context)).props.canManage).toBe(false);
  signIn("viewer", "retired");
  await expect(Page(context)).rejects.toThrow("NOT_FOUND");
});
it("retains exact team binding for a valid member", async () => {
  const response = await overview(request(), {
    params: Promise.resolve({ teamId: "two", teamSeasonId: "one" }),
  });
  expect(response.status).toBe(404);
});

it.each(["membership", "role"] as const)("drops projected notes after %s revocation", async change => {
  const db = fixture.db;
  let hit = false;
  const scoped = db.$extends({ query: { attendanceRecord: {
    async findMany({ args, query }) {
      const records = await query(args);
      hit = true;
      if (change === "membership") {
        await db.tenantMembership.update({ where: { id: "member-viewer" }, data: { id: "new-member" } });
      } else {
        await db.userPermissionOverride.updateMany({ where: { userId: "viewer" }, data: { effect: "DENY" } });
      }
      return records;
    },
  } } });
  state.db = scoped as unknown as PrismaClient;
  try {
    const response = await history(request(), context);
    expect(hit).toBe(true);
    expect(response.status).toBe(403);
    expect(await response.text()).not.toContain("Restricted");
  } finally {
    state.db = db;
    await db.tenantMembership.updateMany({ where: { id: "new-member" }, data: { id: "member-viewer" } });
    await db.userPermissionOverride.updateMany({ where: { userId: "viewer" }, data: { effect: "ALLOW" } });
  }
});
