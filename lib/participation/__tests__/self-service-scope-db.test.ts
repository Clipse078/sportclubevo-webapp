import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { PrismaClient, PlayerSquadStatus } from "@prisma/client";
import { NextRequest } from "next/server";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { GET as requestsGet } from "@/app/api/participation/my/requests/route";
import { POST as responsesPost } from "@/app/api/participation/my/responses/route";
import {
  assertActorCanRespondForPerson,
  getAuthorizedPersonIdsForUser,
  getUserIdsAuthorizedToRespondForPerson,
} from "../authorization";
import { ParticipationUnauthorizedError } from "../errors";

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null, auth: vi.fn() }));
vi.mock("@/auth", () => ({ auth: holder.auth }));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    if (!holder.db) throw new Error("Disposable database unavailable");
    return holder.db;
  },
}));
// No external effects or shared dashboard cache in this disposable fixture.
vi.mock("@/lib/audit/log-action", () => ({ logAction: vi.fn() }));
vi.mock("@/lib/dashboard/read-model/invalidate", () => ({ notifyPersonalDashboardDomainMutation: vi.fn() }));

let fixture: Awaited<ReturnType<typeof accessDatabase>>;
const signIn = (id = "parent-user", activeTenantId = "alpha", effectiveUserId?: string) =>
  holder.auth.mockResolvedValue({ user: { id, activeTenantId, effectiveUserId } });

const response = (personId: string, teamSeasonId: string, eventId: string, eventKind = "MATCH") =>
  responsesPost(new NextRequest("https://fixture.invalid/responses", {
    method: "POST",
    body: JSON.stringify({
      personId, teamSeasonId, eventKind, status: "YES",
      ...(eventKind === "TRAINING" ? { trainingSessionId: eventId } : { eventId }),
    }),
  }));

const rosters: Array<{ personId: string; teamSeasonId: string; status: PlayerSquadStatus }> = [
  { personId: "child-one", teamSeasonId: "one", status: "INJURED" },
  { personId: "child-two", teamSeasonId: "two", status: "ABSENT" },
  { personId: "child-one", teamSeasonId: "former", status: "INACTIVE" },
  { personId: "child-one", teamSeasonId: "old-one", status: "ACTIVE" },
  { personId: "child-two", teamSeasonId: "archived", status: "ACTIVE" },
  { personId: "child-two", teamSeasonId: "disabled", status: "ACTIVE" },
  { personId: "unrelated-child", teamSeasonId: "sibling", status: "ACTIVE" },
  { personId: "inactive-child", teamSeasonId: "sibling", status: "ACTIVE" },
  { personId: "foreign-child", teamSeasonId: "sibling", status: "ACTIVE" },
  { personId: "child-one", teamSeasonId: "foreign", status: "ACTIVE" },
  { personId: "self-person", teamSeasonId: "sibling", status: "ACTIVE" },
];

beforeAll(async () => {
  fixture = await accessDatabase();
  const db = fixture.db;
  holder.db = db;
  await db.tenant.createMany({ data: ["alpha", "beta"].map(id => ({ id, key: id, name: id })) });
  await db.user.createMany({ data: ["parent-user", "revoked-user", "inactive-user", "disabled-profile-user", "self-user", "foreign-user"].map(id => ({
    id, email: id + "@fixture.invalid", firstName: "Synthetic", lastName: id,
    passwordHash: "fixture-not-a-login", isActive: id !== "inactive-user",
  })) });
  await db.tenantMembership.createMany({ data: ["parent-user", "revoked-user", "inactive-user", "disabled-profile-user", "self-user", "foreign-user"].map(userId => ({
    userId, tenantId: userId === "foreign-user" ? "beta" : "alpha", isActive: userId !== "revoked-user",
  })) });
  await db.person.createMany({ data: [
    { id: "parent", userId: "parent-user" },
    { id: "revoked", userId: "revoked-user" },
    { id: "inactive", userId: "inactive-user" },
    { id: "disabled-profile", userId: "disabled-profile-user", isActive: false },
    { id: "self-person", userId: "self-user", isPlayer: true },
    { id: "foreign-parent", userId: "foreign-user", tenantId: "beta" },
    { id: "child-one", isPlayer: true },
    { id: "child-two", isPlayer: true },
    { id: "unrelated-child", isPlayer: true },
    { id: "inactive-child", isPlayer: true, isActive: false },
    { id: "foreign-child", isPlayer: true, tenantId: "beta" },
  ].map(row => ({ tenantId: "alpha", firstName: "Synthetic", lastName: row.id, ...row })) });
  // Intentionally malformed cross-tenant references can exist with individual FKs.
  await db.guardianRelationship.createMany({ data: [
    ...["child-one", "child-two", "inactive-child", "foreign-child"].map(childPersonId => ({
      tenantId: "alpha", childPersonId, guardianPersonId: "parent",
    })),
    ...["revoked", "inactive", "disabled-profile", "foreign-parent"].map(guardianPersonId => ({
      tenantId: "alpha", childPersonId: "child-one", guardianPersonId,
    })),
    { tenantId: "beta", childPersonId: "unrelated-child", guardianPersonId: "parent" },
  ] });
  const now = Date.now();
  const future = new Date(now + 2 * 86_400_000);
  await db.season.create({ data: { id: "season", key: "season", name: "Synthetic season",
    startDate: new Date(now - 86_400_000), endDate: new Date(now + 60 * 86_400_000), isActive: true } });
  await db.season.create({ data: { id: "old-season", key: "old-season", name: "Former synthetic season",
    startDate: new Date(now - 400 * 86_400_000), endDate: new Date(now - 2 * 86_400_000), isActive: false } });
  const teams = ["one", "two", "former", "archived", "disabled", "sibling", "foreign"];
  await db.team.createMany({ data: teams.map(id => ({
    id: "team-" + id, slug: id, name: id, tenantId: id === "foreign" ? "beta" : "alpha",
    category: "JUNIOREN", isActive: id !== "disabled",
  })) });
  await db.teamSeason.createMany({ data: teams.map(id => ({
    id, teamId: "team-" + id, seasonId: "season", displayName: id,
    status: id === "archived" ? "ARCHIVED" : "ACTIVE",
  })) });
  await db.teamSeason.create({ data: { id: "old-one", teamId: "team-one", seasonId: "old-season", displayName: "Former season" } });
  await db.playerSquadMember.createMany({ data: rosters });
  await db.trainingSeries.createMany({ data: [
    { id: "series-one", tenantId: "alpha", teamSeasonId: "one", title: "Own training", startsAt: "17:00", endsAt: "18:00" },
    { id: "series-foreign", tenantId: "beta", teamSeasonId: "foreign", title: "Foreign training", startsAt: "17:00", endsAt: "18:00" },
  ] });
  await db.trainingSession.createMany({ data: [
    { id: "training-own", trainingSeriesId: "series-one" },
    { id: "training-conflicting-series", trainingSeriesId: "series-foreign" },
  ].map(row => ({
    ...row, tenantId: "alpha", teamSeasonId: "one", date: future, weekday: "MONDAY",
    startAt: future, endAt: new Date(+future + 3_600_000), timezone: "UTC",
  })) });
  await db.event.createMany({ data: [
    ...teams.map(id => ({
      id: "event-" + id, tenantId: id === "foreign" ? "beta" : "alpha", seasonId: "season",
      teamId: "team-" + id, type: "MATCH" as const, source: "MANUAL" as const, startAt: future, title: id,
    })),
    { id: "club-event", tenantId: "alpha", type: "OTHER", source: "MANUAL", startAt: future, title: "Private club event" },
    { id: "event-old", tenantId: "alpha", teamId: "team-one", seasonId: "old-season", type: "MATCH", source: "MANUAL", startAt: future, title: "Former-season event" },
    { id: "event-conflicting-anchor", tenantId: "alpha", teamId: "team-one", seasonId: "season", teamSeasonId: "foreign", type: "MATCH", source: "MANUAL", startAt: future, title: "Wrong canonical season" },
    { id: "event-conflicting-tournament", tenantId: "alpha", teamId: "team-one", seasonId: "season", teamSeasonId: "sibling", type: "TOURNAMENT", source: "MANUAL", startAt: future, title: "Wrong canonical tournament" },
  ] });
}, 45_000);

afterAll(async () => { if (fixture) await fixture.close(); });

it("resolves only active same-tenant subjects and inverse recipients, not foreign or inactive links", async () => {
  expect((await getAuthorizedPersonIdsForUser("alpha", "parent-user")).sort()).toEqual(["child-one", "child-two", "parent"]);
  expect(await getUserIdsAuthorizedToRespondForPerson("alpha", "child-one")).toEqual(["parent-user"]);
  expect(await getUserIdsAuthorizedToRespondForPerson("alpha", "foreign-child")).toEqual([]);
  expect(await getUserIdsAuthorizedToRespondForPerson("alpha", "inactive-child")).toEqual([]);
  expect(await assertActorCanRespondForPerson("alpha", "parent-user", "child-one")).toEqual({ source: "PARENT", actorPersonId: "parent" });
  expect(await assertActorCanRespondForPerson("alpha", "self-user", "self-person")).toEqual({ source: "PLAYER", actorPersonId: "self-person" });
});

it.each(["unrelated-child", "inactive-child", "foreign-child"])("rejects the exact subject %s before response lookup", async personId => {
  await expect(assertActorCanRespondForPerson("alpha", "parent-user", personId)).rejects.toBeInstanceOf(ParticipationUnauthorizedError);
  signIn();
  expect((await response(personId, "sibling", "event-sibling")).status).toBe(403);
});

it.each(["revoked-user", "inactive-user", "disabled-profile-user", "foreign-user"])("rejects stale or unrelated actor %s", async userId => {
  expect(await getAuthorizedPersonIdsForUser("alpha", userId)).toEqual([]);
  await expect(assertActorCanRespondForPerson("alpha", userId, "child-one")).rejects.toBeInstanceOf(ParticipationUnauthorizedError);
  signIn(userId);
  expect((await (await requestsGet()).json()).requests).toEqual([]);
  expect((await response("child-one", "one", "event-one")).status).toBe(403);
});

it("reads only exact active roster of own two children, including injured/absent", async () => {
  signIn();
  const res = await requestsGet();
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("private, no-store");
  const body = await res.json();
  expect(body.requests.map((row: { personId: string; teamSeasonId: string }) =>
    [row.personId, row.teamSeasonId].join(":")).sort()).toEqual(["child-one:one", "child-one:one", "child-two:two"]);
  expect(body.requests.map((row: { event: { eventId?: string; trainingSessionId?: string } }) =>
    row.event.eventId ?? row.event.trainingSessionId).sort()).toEqual(["event-one", "event-two", "training-own"]);
});

it.each([
  ["child-one", "former", "event-former"],
  ["child-one", "old-one", "event-old"],
  ["child-one", "one", "event-conflicting-anchor"],
  ["child-two", "archived", "event-archived"],
  ["child-two", "disabled", "event-disabled"],
  ["child-one", "sibling", "event-sibling"],
  ["child-one", "foreign", "event-foreign"],
  ["child-one", "one", "event-sibling"],
  ["child-one", "one", "event-foreign"],
])("rejects tampered response %s / %s / %s with no write", async (personId, teamSeasonId, eventId) => {
  signIn();
  const before = await fixture.db.participationResponse.count();
  const result = await response(personId, teamSeasonId, eventId);
  expect([400, 403, 404]).toContain(result.status);
  expect(await fixture.db.participationResponse.count()).toBe(before);
});

it("rejects club event and unknown discriminants on team-only response API", async () => {
  signIn();
  expect((await response("child-one", "one", "event-conflicting-tournament", "TOURNAMENT")).status).toBe(404);
  expect((await response("child-one", "one", "training-conflicting-series", "TRAINING")).status).toBe(404);
  for (const kind of ["CLUB_EVENT", "UNKNOWN"]) {
    expect((await response("child-one", "one", "club-event", kind)).status).toBe(400);
  }
  expect(await fixture.db.participationResponse.count()).toBe(0);
});

it("saves legitimate parent and own-player responses without exposing other players", async () => {
  signIn();
  expect((await response("child-one", "one", "event-one")).status).toBe(200);
  expect((await response("child-two", "two", "event-two")).status).toBe(200);
  expect((await response("child-one", "one", "training-own", "TRAINING")).status).toBe(200);
  signIn("self-user");
  expect((await response("self-person", "sibling", "event-sibling")).status).toBe(200);
  expect((await response("unrelated-child", "sibling", "event-sibling")).status).toBe(403);
  expect(await fixture.db.participationResponse.count()).toBe(4);
});

it("rejects anonymous, wrong tenant and impersonated sessions", async () => {
  holder.auth.mockResolvedValue(null);
  expect((await requestsGet()).status).toBe(401);
  expect((await response("child-one", "one", "event-one")).status).toBe(401);
  signIn("parent-user", "beta");
  expect((await (await requestsGet()).json()).requests).toEqual([]);
  expect((await response("child-one", "one", "event-one")).status).toBe(403);
  signIn("parent-user", "alpha", "self-user");
  expect((await requestsGet()).status).toBe(403);
  expect((await response("child-one", "one", "event-one")).status).toBe(403);
});

it("revocation takes effect on subsequent requests without a new login", async () => {
  signIn();
  const db = fixture.db;
  await db.playerSquadMember.update({
    where: { teamSeasonId_personId: { teamSeasonId: "one", personId: "child-one" } },
    data: { status: "ARCHIVED" },
  });
  expect((await (await requestsGet()).json()).requests.map((r: { personId: string }) => r.personId)).toEqual(["child-two"]);
  expect((await response("child-one", "one", "event-one")).status).toBe(400);
  await db.tenantMembership.update({
    where: { tenantId_userId: { tenantId: "alpha", userId: "parent-user" } }, data: { isActive: false },
  });
  expect((await (await requestsGet()).json()).requests).toEqual([]);
  expect((await response("child-two", "two", "event-two")).status).toBe(403);
  expect(await getUserIdsAuthorizedToRespondForPerson("alpha", "child-two")).toEqual([]);
  await db.tenantMembership.update({
    where: { tenantId_userId: { tenantId: "alpha", userId: "parent-user" } }, data: { isActive: true },
  });
  await db.tenant.update({ where: { id: "alpha" }, data: { status: "INACTIVE" } });
  expect((await (await requestsGet()).json()).requests).toEqual([]);
  expect((await response("child-two", "two", "event-two")).status).toBe(403);
});
