import type { PlayerSquadStatus, PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { GET } from "@/app/api/teams/[teamId]/team-seasons/[teamSeasonId]/participation/events/route";
import {
  getParticipationForEvent, getParticipationSummary, listUpcomingParticipationEvents,
} from "../queries";

import { GET as upcoming } from "@/app/api/teams/[teamId]/team-seasons/[teamSeasonId]/participation/route";
import Page from "@/app/(admin)/dashboard/teams/[teamId]/teilnahmen/page";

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
vi.mock("@/components/admin/teams/TeamParticipationSection", () => ({ default: () => null }));
vi.mock("@/components/ui/page", () => ({ SectionCard: () => null }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("@/lib/communication/team/team-communication-authorization", () => ({
  resolveTeamCommunicationAuthorization: async ({ userId }: { userId: string }) => ({ canSend: userId === "manager" }),
}));
vi.mock("@/lib/match-squad/player-release-auth", () => ({
  resolvePlayerReleaseAccess: async ({ userId }: { userId: string }) => ({ canManageSource: userId === "manager" }),
}));

let fixture: Awaited<ReturnType<typeof accessDatabase>>;
beforeAll(async () => {
  fixture = await accessDatabase();
  const db = fixture.db;
  state.db = db;
  const startAt = new Date(Date.now() + 86_400_000);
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
  await db.participationResponse.createMany({ data: people.filter(id => id !== "absent").map(personId => ({
    tenantId: "a", teamSeasonId: "one", personId, eventKind: "MATCH" as const, eventId: "match",
    trainingSessionId: personId === "injured" ? "session-one" : null,
    status: "YES" as const, note: "Private " + personId, responseSource: "STAFF" as const,
  })) });
}, 60_000);
afterAll(async () => { if (fixture) await fixture.close(); });

const signIn = (id: string, membership: string | null = "member-" + id) => {
  state.auth.mockResolvedValue({ user: { id, activeTenantId: "a", activeMembershipId: membership } });
  state.cockpit.mockResolvedValue({
    viewerId: id, tenantId: "a", tenantKey: "a",
    team: { id: "one", currentTeamSeasonId: "one" },
  });
};
beforeEach(() => { signIn("viewer"); });

const match = { eventKind: "MATCH", eventId: "match" } as const;
it("uses the same eligible people for names, notes and counts", async () => {
  const data = await getParticipationForEvent("a", "one", match);
  expect(data.players.map(person => person.personId).sort()).toEqual(["absent", "active", "injured"]);
  expect(data.players.find(p => p.personId === "active")?.note).toBe("Private active");
  expect(data.players.find(p => p.personId === "injured")).toMatchObject({ status: "OPEN", note: null });
  expect(JSON.stringify(data)).not.toContain("Private foreign");
  expect(data.summary).toEqual({ totalPlayers: 3, counts: { open: 2, yes: 1, no: 0, maybe: 0 } });
  expect(await getParticipationSummary("a", "one", match)).toEqual(data.summary);
});
it("keeps a canonical tournament without a legacy season and excludes mismatched series and anchors", async () => {
  const options = await listUpcomingParticipationEvents("a", "one", "one");
  expect(options.map(row => row.eventId ?? row.trainingSessionId).sort()).toEqual(["cup", "match", "session-one"]);
});
it.each(["old", "archived", "disabled"])("withholds operational events for %s", async id => {
  expect(await listUpcomingParticipationEvents("a", id, id === "old" ? "one" : id)).toEqual([]);
});

it.each([
  ["eventKind=MATCH&eventId=match", 200],
  ["eventKind=TOURNAMENT&eventId=cup", 200],
  ["eventKind=TRAINING&trainingSessionId=session-one", 200],
  ["eventKind=MATCH&eventId=conflict", 404],
  ["eventKind=MATCH&eventId=wrong-team", 404],
  ["eventKind=MATCH&eventId=foreign", 404],
  ["eventKind=TOURNAMENT&eventId=wrong-cup", 404],
  ["eventKind=TRAINING&trainingSessionId=session-foreign", 404],
  ["eventKind=CLUB_EVENT&eventId=club", 400],
  ["eventKind=unknown&eventId=match", 400],
  ["eventKind=MATCH&eventId=match&trainingSessionId=session-one", 400],
  ["eventKind=MATCH", 400],
])("checks the requested event before returning participation for %s", async (query, status) => {
  const response = await GET(new NextRequest("https://fixture.invalid/participation?" + query), {
    params: Promise.resolve({ teamId: "one", teamSeasonId: "one" }),
  });
  expect(response.status).toBe(status);
  const result = await response.text();
  expect(result).not.toContain("Private foreign");
  if (status !== 200) expect(result).not.toContain("Private active");
});

const context = { params: Promise.resolve({ teamId: "one", teamSeasonId: "one" }) };
const request = () => new NextRequest("https://fixture.invalid/participation?eventKind=MATCH&eventId=match");

it.each(Object.entries({ upcoming, event: GET }))("%s checks the session membership and prohibits caching", async (_, get) => {
  for (const membership of ["replaced", "member-manager", null]) {
    signIn("viewer", membership);
    const result = await get(request(), context);
    expect(result.status).toBe(403);
    expect(await result.text()).not.toContain("Private");
    expect(result.headers.get("cache-control")).toContain("no-store");
  }
  signIn("deleter");
  expect((await get(request(), context)).status).toBe(403);
  state.auth.mockResolvedValue(null);
  expect((await get(request(), context)).status).toBe(401);
  signIn("manager");
  const allowed = await get(request(), context);
  expect(allowed.status).toBe(200);
  expect(allowed.headers.get("cache-control")).toBe("private, no-store");
  expect((await get(request(), {
    params: Promise.resolve({ teamId: "two", teamSeasonId: "one" }),
  })).status).toBe(404);
});

it("restricts the page to the bound viewer and preserves independent controls", async () => {
  expect((await Page(context)).props).toMatchObject({
    canSendEventCommunication: false, canManagePlayerRelease: false,
  });
  signIn("manager");
  expect((await Page(context)).props).toMatchObject({
    canSendEventCommunication: true, canManagePlayerRelease: true,
  });
  for (const [id, membership] of [["deleter", "member-deleter"], ["viewer", "retired"]]) {
    signIn(id, membership);
    await expect(Page(context)).rejects.toThrow("NOT_FOUND");
  }
  signIn("viewer");
  state.auth.mockResolvedValue({ user: { id: "manager", activeTenantId: "a", activeMembershipId: "member-manager" } });
  await expect(Page(context)).rejects.toThrow("NOT_FOUND");
});
it("never uses an impersonating operator's rights for viewer actions", async () => {
  state.auth.mockResolvedValue({ user: {
    id: "manager", actorUserId: "manager", isImpersonating: true, effectiveUserId: "viewer",
    activeTenantId: "a", activeMembershipId: "member-viewer",
  } });
  expect((await Page(context)).props).toMatchObject({
    canSendEventCommunication: false, canManagePlayerRelease: false,
  });
});
it.each(["membership", "role"] as const)("drops projected notes after %s revocation", async change => {
  const db = fixture.db;
  let hit = false;
  const scoped = db.$extends({ query: { participationResponse: {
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
    const response = await GET(request(), context);
    expect(hit).toBe(true);
    expect(response.status).toBe(403);
    expect(await response.text()).not.toContain("Private active");
  } finally {
    state.db = db;
    await db.tenantMembership.updateMany({ where: { id: "new-member" }, data: { id: "member-viewer" } });
    await db.userPermissionOverride.updateMany({ where: { userId: "viewer" }, data: { effect: "ALLOW" } });
  }
});
