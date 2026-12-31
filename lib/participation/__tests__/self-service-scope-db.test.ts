import { afterAll, beforeAll, expect, it, vi } from "vitest";
import type { PrismaClient, PlayerSquadStatus, EventStatus, TrainingSessionStatus, ReviewWorkflowStage, EventSource } from "@prisma/client";
import { logAction } from "@/lib/audit/log-action";
import { notifyPersonalDashboardDomainMutation } from "@/lib/dashboard/read-model/invalidate";
import { NextRequest } from "next/server";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { GET as requestsGet } from "@/app/api/participation/my/requests/route";
import { POST as responsesPost } from "@/app/api/participation/my/responses/route";
import { respondToPersonalParticipationAction } from "@/app/(admin)/dashboard/aufgaben/personal-participation-actions";
import { loadAttendanceObligationCandidates } from "@/lib/personal-actions/sources/attendance-obligations";
import { buildParticipationPersonalActionId } from "@/lib/personal-actions/identity";
import {
  assertActorCanRespondForPerson,
  getAuthorizedPersonIdsForUser,
  getUserIdsAuthorizedToRespondForPerson,
} from "../authorization";
import { ParticipationUnauthorizedError } from "../errors";
import { getMyUpcomingParticipationRequests, listUpcomingParticipationEvents } from "../queries";
import { resolveAttendanceEventContext } from "@/lib/attendance/event-reference";

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null, auth: vi.fn(), afterProjection: null as (() => Promise<unknown>) | null, afterAuthorization: null as (() => Promise<unknown>) | null }));
vi.mock("@/auth", () => ({ auth: holder.auth }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({
  get prisma() {
    if (!holder.db) throw new Error("Disposable database unavailable");
    return holder.db;
  },
}));
// Simulate revocation after the actual database-backed projection, before
// the last live scope check. The production reader is never replaced.
vi.mock("../queries", async importOriginal => {
  const actual = await importOriginal<typeof import("../queries")>();
  return { ...actual, getMyUpcomingParticipationRequests: async (tenantId: string, personIds: string[]) => {
    const rows = await actual.getMyUpcomingParticipationRequests(tenantId, personIds);
    await holder.afterProjection?.();
    return rows;
  } };
});
vi.mock("../authorization", async importOriginal => {
  const actual = await importOriginal<typeof import("../authorization")>();
  return { ...actual, assertActorCanRespondForPerson: async (...args: Parameters<typeof actual.assertActorCanRespondForPerson>) => {
    const context = await actual.assertActorCanRespondForPerson(...args);
    await holder.afterAuthorization?.();
    return context;
  } };
});
// No external effects or shared dashboard cache in this disposable fixture.
vi.mock("@/lib/audit/log-action", () => ({ logAction: vi.fn() }));
vi.mock("@/lib/dashboard/read-model/invalidate", () => ({ notifyPersonalDashboardDomainMutation: vi.fn() }));

let fixture: Awaited<ReturnType<typeof accessDatabase>>;
const signIn = (id = "parent-user", activeTenantId = "alpha", effectiveUserId?: string,
  overrides: { activeMembershipId?: string | null; actorUserId?: string; isImpersonating?: boolean } = {}) =>
  holder.auth.mockResolvedValue({ user: {
    id, activeTenantId, effectiveUserId, activeMembershipId: "member-" + id, ...overrides,
  } });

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
    id: "member-" + userId, userId, tenantId: userId === "foreign-user" ? "beta" : "alpha", isActive: userId !== "revoked-user",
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
    { id: "series-one", tenantId: "alpha", teamSeasonId: "one", title: "Own training", planningStage: "APPROVED", startsAt: "17:00", endsAt: "18:00" },
    { id: "series-foreign", tenantId: "beta", teamSeasonId: "foreign", title: "Foreign training", planningStage: "APPROVED", startsAt: "17:00", endsAt: "18:00" },
    { id: "series-draft", tenantId: "alpha", teamSeasonId: "one", title: "Draft training", planningStage: "DRAFT", startsAt: "17:00", endsAt: "18:00" },
    { id: "series-submitted", tenantId: "alpha", teamSeasonId: "one", title: "Submitted training", planningStage: "SUBMITTED", startsAt: "17:00", endsAt: "18:00" },
    { id: "series-archived", tenantId: "alpha", teamSeasonId: "one", title: "Archived training", planningStage: "APPROVED", archivedAt: new Date(now), startsAt: "17:00", endsAt: "18:00" },
  ] });
  await db.trainingSession.createMany({ data: [
    { id: "training-own", trainingSeriesId: "series-one" },
    { id: "training-conflicting-series", trainingSeriesId: "series-foreign" },
    { id: "training-draft", trainingSeriesId: "series-draft" },
    { id: "training-submitted", trainingSeriesId: "series-submitted" },
    { id: "training-archived", trainingSeriesId: "series-archived" },
  ].map(row => ({
    ...row, tenantId: "alpha", teamSeasonId: "one", date: future, weekday: "MONDAY",
    startAt: future, endAt: new Date(+future + 3_600_000), timezone: "UTC",
  })) });
  await db.event.createMany({ data: [
    ...teams.map(id => ({
      id: "event-" + id, tenantId: id === "foreign" ? "beta" : "alpha", seasonId: "season",
      teamId: "team-" + id, type: "MATCH" as const, source: "MANUAL" as const, startAt: future, title: id,
    })),
    { id: "club-event", tenantId: "alpha", type: "OTHER" as const, source: "MANUAL" as const, startAt: future, title: "Private club event" },
    { id: "event-old", tenantId: "alpha", teamId: "team-one", seasonId: "old-season", type: "MATCH" as const, source: "MANUAL" as const, startAt: future, title: "Former-season event" },
    { id: "event-conflicting-anchor", tenantId: "alpha", teamId: "team-one", seasonId: "season", teamSeasonId: "foreign", type: "MATCH" as const, source: "MANUAL" as const, startAt: future, title: "Wrong canonical season" },
    { id: "event-conflicting-tournament", tenantId: "alpha", teamId: "team-one", seasonId: "season", teamSeasonId: "sibling", type: "TOURNAMENT" as const, source: "MANUAL" as const, startAt: future, title: "Wrong canonical tournament" },
  ].map(event => ({ ...event, reviewStage: "APPROVED" as const })) });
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
  const result = await requestsGet();
  if (userId === "disabled-profile-user") {
    expect(result.status).toBe(200);
    expect((await result.json()).requests).toEqual([]);
  } else {
    expect(result.status).toBe(403);
    expect(await result.json()).toEqual({ error: "Forbidden" });
  }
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

it("measures warm participant reads and strict resolver on the same synthetic two-child workload", async () => {
  signIn();
  const db = fixture.db;
  let operations = 0;
  holder.db = db.$extends({ query: { $allModels: { async $allOperations({ args, query }) {
    operations++;
    return query(args);
  } } } }) as unknown as PrismaClient;
  const paths = [
    ["list", async () => { const result = await requestsGet(); expect(result.status).toBe(200); await result.json(); }],
    ["obligations", async () => { await loadAttendanceObligationCandidates("alpha", ["child-one", "child-two"]); }],
    ["strict-resolver", async () => { await resolveAttendanceEventContext("alpha", "one", { eventKind: "MATCH", eventId: "event-one" }, { strictTeamScope: true }); }],
  ] as const;
  const samples = Object.fromEntries(paths.map(([name]) => [name, [] as number[]]));
  const counts = Object.fromEntries(paths.map(([name]) => [name, [] as number[]]));
  try {
    for (let i = 0; i < 33; i++) {
      for (const [name, run] of paths) {
        const before = operations;
        const start = performance.now();
        await run();
        if (i >= 3) {
          samples[name].push(performance.now() - start);
          counts[name].push(operations - before);
        }
      }
    }
    const summary = Object.fromEntries(paths.map(([name]) => {
      const ms = samples[name].sort((a, b) => a - b);
      return [name, { n: ms.length, median: +ms[14].toFixed(2), p75: +ms[22].toFixed(2), worst: +ms[29].toFixed(2), operations: [...new Set(counts[name])] }];
    }));
    console.info("AZ warm local PGlite evidence", JSON.stringify(summary));
    for (const [name] of paths) expect(new Set(counts[name]).size).toBe(1);
    expect([...new Set(counts.list)]).toEqual([14]);
  } finally { holder.db = db; }
}, 45_000);

it("adds six live authorization model operations including both resource kinds rather than one recheck per event", async () => {
  signIn();
  let reads = 0;
  const measured = fixture.db.$extends({ query: { $allModels: {
    async $allOperations({ args, query }) {
      reads += 1;
      return query(args);
    },
  } } });
  holder.db = measured as unknown as PrismaClient;
  try {
    // The previous route's read path (same real fixture and canonical reader).
    const ids = await getAuthorizedPersonIdsForUser("alpha", "parent-user");
    const baseline = await getMyUpcomingParticipationRequests("alpha", ids);
    const baselineReads = reads;
    expect(baseline).toHaveLength(3);
    reads = 0;
    const candidate = await requestsGet();
    expect(candidate.status).toBe(200);
    expect((await candidate.json()).requests).toEqual(baseline);
    expect(reads - baselineReads).toBe(6);
  } finally {
    holder.db = fixture.db;
  }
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

it("does not expose or accept unpublished training, while preserving the separate planning read path", async () => {
  signIn();
  const before = await fixture.db.participationResponse.count();
  const read = await requestsGet();
  expect(read.status).toBe(200);
  const feed = await read.json();
  for (const key of ["draft", "submitted", "archived"]) {
    expect(JSON.stringify(feed)).not.toContain("training-" + key);
    expect((await response("child-one", "one", "training-" + key, "TRAINING")).status).toBe(404);
  }
  expect(await fixture.db.participationResponse.count()).toBe(before);
  const planner = await listUpcomingParticipationEvents("alpha", "one", "team-one");
  expect(JSON.stringify(planner)).toContain("training-draft");
  await expect(resolveAttendanceEventContext("alpha", "one", { eventKind: "TRAINING", trainingSessionId: "training-draft" }))
    .resolves.toMatchObject({ trainingSessionId: "training-draft" });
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
  expect((await requestsGet()).status).toBe(403);
  expect((await response("child-one", "one", "event-one")).status).toBe(403);
  signIn("parent-user", "alpha", "self-user");
  expect((await requestsGet()).status).toBe(403);
  expect((await response("child-one", "one", "event-one")).status).toBe(403);
});

it.each([
  { activeMembershipId: null },
  { activeMembershipId: "member-self-user" },
  { activeMembershipId: "member-foreign-user" },
  { activeMembershipId: "unrecognized-membership" },
  { actorUserId: "self-user" },
  { isImpersonating: true },
])("rejects stale/substituted own-account identity %j before protected read or write", async patch => {
  signIn("parent-user", "alpha", undefined, patch);
  const before = await fixture.db.participationResponse.count();
  const get = await requestsGet();
  expect(get.status).toBe(403);
  expect(get.headers.get("cache-control")).toBe("private, no-store");
  expect(await get.json()).toEqual({ error: "Forbidden" });
  const post = await response("child-one", "one", "event-one");
  expect(post.status).toBe(403);
  expect(post.headers.get("cache-control")).toBe("private, no-store");
  expect(await fixture.db.participationResponse.count()).toBe(before);
});

it.each([
  "match-review", "match-status", "match-team", "match-season", "match-anchor", "match-kind", "match-tenant",
  "training-review", "training-status", "training-owner", "training-series",
] as const)("withholds a %s change during a real projected read while retaining the other child's cards", async boundary => {
  const db = fixture.db;
  signIn();
  const match = boundary.startsWith("match");
  const changeEvent = (data: Parameters<typeof db.event.update>[0]["data"]) =>
    db.event.update({ where: { id: "event-one" }, data });
  const changeSession = (data: Parameters<typeof db.trainingSession.update>[0]["data"]) =>
    db.trainingSession.update({ where: { id: "training-own" }, data });
  const changeSeries = (data: Parameters<typeof db.trainingSeries.update>[0]["data"]) =>
    db.trainingSeries.update({ where: { id: "series-one" }, data });
  const revoke = {
    "match-review": () => changeEvent({ reviewStage: "DRAFT" }),
    "match-status": () => changeEvent({ status: "CANCELLED" }),
    "match-team": () => changeEvent({ teamId: "team-two" }),
    "match-season": () => changeEvent({ seasonId: "old-season" }),
    "match-anchor": () => changeEvent({ teamSeasonId: "sibling" }),
    "match-kind": () => changeEvent({ type: "TOURNAMENT", teamSeasonId: "one" }),
    "match-tenant": () => changeEvent({ tenantId: "beta" }),
    "training-review": () => changeSeries({ planningStage: "DRAFT" }),
    "training-status": () => changeSession({ status: "CANCELLED" }),
    "training-owner": () => changeSession({ teamSeasonId: "two" }),
    "training-series": () => changeSeries({ teamSeasonId: "two" }),
  }[boundary];
  const restore = {
    "match-review": () => changeEvent({ reviewStage: "APPROVED" }),
    "match-status": () => changeEvent({ status: "SCHEDULED" }),
    "match-team": () => changeEvent({ teamId: "team-one" }),
    "match-season": () => changeEvent({ seasonId: "season" }),
    "match-anchor": () => changeEvent({ teamSeasonId: null }),
    "match-kind": () => changeEvent({ type: "MATCH", teamSeasonId: null }),
    "match-tenant": () => changeEvent({ tenantId: "alpha" }),
    "training-review": () => changeSeries({ planningStage: "APPROVED" }),
    "training-status": () => changeSession({ status: "SCHEDULED" }),
    "training-owner": () => changeSession({ teamSeasonId: "one" }),
    "training-series": () => changeSeries({ teamSeasonId: "one" }),
  }[boundary];
  holder.afterProjection = revoke;
  try {
    const result = await requestsGet();
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    const items = (await result.json()).requests as Array<{ event: { eventId?: string; trainingSessionId?: string } }>;
    const ids = items.map(row => row.event.eventId ?? row.event.trainingSessionId).sort();
    expect(ids).toEqual(match ? ["event-two", "training-own"] : ["event-one", "event-two"]);
  } finally {
    holder.afterProjection = null;
    await restore();
  }
});

it("rechecks guardian authority after the new event-ref read has completed", async () => {
  const db = fixture.db;
  signIn();
  let projected = false;
  let revoked = false;
  holder.afterProjection = async () => { projected = true; };
  holder.db = db.$extends({ query: { event: {
    async findMany({ args, query }) {
      const events = await query(args);
      if (projected && !revoked) {
        await db.guardianRelationship.update({
          where: { childPersonId_guardianPersonId: { childPersonId: "child-two", guardianPersonId: "parent" } },
          data: { guardianPersonId: "revoked" },
        });
        revoked = true;
      }
      return events;
    },
  } } }) as unknown as PrismaClient;
  try {
    const result = await requestsGet();
    expect(result.status).toBe(200);
    expect(revoked).toBe(true);
    expect(JSON.stringify(await result.json())).not.toContain("event-two");
  } finally {
    holder.afterProjection = null;
    holder.db = db;
    if (revoked) await db.guardianRelationship.update({
      where: { childPersonId_guardianPersonId: { childPersonId: "child-two", guardianPersonId: "revoked" } },
      data: { guardianPersonId: "parent" },
    });
  }
});

it("fails closed with a private retry response when the live resource read is unavailable", async () => {
  const db = fixture.db;
  signIn();
  let projected = false;
  holder.afterProjection = async () => { projected = true; };
  holder.db = db.$extends({ query: { event: {
    async findMany({ args, query }) {
      if (projected) throw new Error("synthetic resource read outage");
      return query(args);
    },
  } } }) as unknown as PrismaClient;
  try {
    const result = await requestsGet();
    expect(result.status).toBe(503);
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    expect(await result.json()).toEqual({ error: "Teilnahmen konnten nicht aktualisiert werden." });
  } finally {
    holder.afterProjection = null;
    holder.db = db;
  }
});

it("revalidates many projected event cards in two batch queries, not one query per card", async () => {
  const db = fixture.db;
  signIn();
  const extras = Array.from({ length: 8 }, (_, index) => ({
    id: "batch-match-" + index, tenantId: "alpha", teamId: index < 4 ? "team-one" : "team-two",
    seasonId: "season", type: "MATCH" as const, source: "MANUAL" as const, reviewStage: "APPROVED" as const,
    status: "SCHEDULED" as const, title: "Synthetic extra match " + index,
    startAt: new Date(Date.now() + (index === 3 ? 5 * 86400000 : (index + 1) * 120_000)),
  }));
  await db.event.createMany({ data: extras });
  let projected = false;
  const reads: Record<string, number> = {};
  holder.afterProjection = async () => { projected = true; };
  holder.db = db.$extends({ query: { $allModels: {
    async $allOperations({ model, operation, args, query }) {
      if (projected && operation === "findMany") reads[model] = (reads[model] ?? 0) + 1;
      return query(args);
    },
  } } }) as unknown as PrismaClient;
  try {
    const result = await requestsGet();
    expect(result.status).toBe(200);
    const body = await result.json();
    // Per-roster bounded list: five for each independent child.
    expect(body.requests).toHaveLength(10);
    expect(reads.Event).toBe(1);
    expect(reads.TrainingSession).toBe(1);
  } finally {
    holder.afterProjection = null;
    holder.db = db;
    await db.event.updateMany({ where: { id: { in: extras.map(event => event.id) } }, data: { status: "ARCHIVED" } });
  }
});

it("reuses verified team-season metadata and one activity list for two current subjects of the same team, not their replies", async () => {
  const db = fixture.db;
  signIn();
  await db.playerSquadMember.create({ data: { personId: "child-two", teamSeasonId: "one", status: "ACTIVE" } });
  let projected = false;
  const reads: Record<string, number> = {};
  holder.afterProjection = async () => { projected = true; };
  holder.db = db.$extends({ query: { $allModels: {
    async $allOperations({ model, operation, args, query }) {
      if (!projected && (operation === "findMany" || operation === "findFirst")) reads[model] = (reads[model] ?? 0) + 1;
      return query(args);
    },
  } } }) as unknown as PrismaClient;
  try {
    const result = await requestsGet();
    expect(result.status).toBe(200);
    const ownTeam = (await result.json()).requests.filter((row: { teamSeasonId: string; event: { eventId?: string } }) => row.teamSeasonId === "one" && row.event.eventId === "event-one");
    expect(ownTeam.map((row: { personId: string }) => row.personId).sort()).toEqual(["child-one", "child-two"]);
    expect(ownTeam.find((row: { personId: string }) => row.personId === "child-two").status).toBe("OPEN");
    expect(reads.TeamSeason ?? 0).toBe(0);
    expect(reads.Event).toBe(2);
    expect(reads.TrainingSession).toBe(2);
  } finally {
    holder.afterProjection = null;
    holder.db = db;
    await db.playerSquadMember.update({
      where: { teamSeasonId_personId: { teamSeasonId: "one", personId: "child-two" } }, data: { status: "ARCHIVED" },
    });
  }
});

it("withholds a roster pair revoked during a real read, without hiding an independently assigned child", async () => {
  const db = fixture.db;
  const key = { teamSeasonId: "one", personId: "child-one" };
  signIn();
  holder.afterProjection = () => db.playerSquadMember.update({
    where: { teamSeasonId_personId: key }, data: { status: "ARCHIVED" },
  });
  try {
    const result = await requestsGet();
    expect(result.status).toBe(200);
    const body = await result.json();
    expect(body.requests.map((row: { personId: string }) => row.personId)).toEqual(["child-two"]);
    expect(JSON.stringify(body)).not.toContain("training-own");
  } finally {
    holder.afterProjection = null;
    await db.playerSquadMember.update({ where: { teamSeasonId_personId: key }, data: { status: "INJURED" } });
  }
});

it("withholds a child whose recorded relationship changed while projecting events", async () => {
  const db = fixture.db;
  signIn();
  holder.afterProjection = () => db.guardianRelationship.update({
    where: { childPersonId_guardianPersonId: { childPersonId: "child-two", guardianPersonId: "parent" } },
    data: { guardianPersonId: "revoked" },
  });
  try {
    const result = await requestsGet();
    expect(result.status).toBe(200);
    const body = await result.json();
    expect(body.requests.map((row: { personId: string }) => row.personId)).toEqual(["child-one", "child-one"]);
    expect(JSON.stringify(body)).not.toContain("event-two");
  } finally {
    holder.afterProjection = null;
    await db.guardianRelationship.update({
      where: { childPersonId_guardianPersonId: { childPersonId: "child-two", guardianPersonId: "revoked" } },
      data: { guardianPersonId: "parent" },
    });
  }
});

it("withholds guardian projections when the live tenant response policy changes mid-read", async () => {
  const db = fixture.db;
  signIn();
  const policy = await db.tenantCommunicationSafeguardingPolicy.create({
    data: { tenantId: "alpha", guardianResponseAuthorityEnabled: true },
  });
  holder.afterProjection = () => db.tenantCommunicationSafeguardingPolicy.update({
    where: { id: policy.id }, data: { guardianResponseAuthorityEnabled: false },
  });
  try {
    const result = await requestsGet();
    expect(result.status).toBe(200);
    expect((await result.json()).requests).toEqual([]);
  } finally {
    holder.afterProjection = null;
    await db.tenantCommunicationSafeguardingPolicy.update({
      where: { id: policy.id }, data: { guardianResponseAuthorityEnabled: true },
    });
  }
});

it("withholds the complete response if the exact membership is revoked mid-read", async () => {
  const db = fixture.db;
  signIn();
  holder.afterProjection = () => db.tenantMembership.update({
    where: { id: "member-parent-user" }, data: { isActive: false },
  });
  try {
    const result = await requestsGet();
    expect(result.status).toBe(403);
    expect(await result.json()).toEqual({ error: "Forbidden" });
  } finally {
    holder.afterProjection = null;
    await db.tenantMembership.update({ where: { id: "member-parent-user" }, data: { isActive: true } });
  }
});

it("rejects a command when its exact membership is revoked after domain authorization", async () => {
  const db = fixture.db;
  signIn();
  const before = await db.participationResponse.count();
  holder.afterAuthorization = () => db.tenantMembership.update({
    where: { id: "member-parent-user" }, data: { isActive: false },
  });
  try {
    const result = await response("child-one", "one", "event-one");
    expect(result.status).toBe(403);
    expect(await result.json()).toEqual({ error: "Forbidden" });
    expect(await db.participationResponse.count()).toBe(before);
  } finally {
    holder.afterAuthorization = null;
    await db.tenantMembership.update({ where: { id: "member-parent-user" }, data: { isActive: true } });
  }
});

it.each(["membership", "relationship", "policy", "roster", "publication", "match-status", "training-status", "match-review"] as const)(
  "denies a self-service response after %s revocation at the existing response lookup", async boundary => {
    const db = fixture.db;
    signIn();
    const before = await db.participationResponse.findMany({ orderBy: { id: "asc" } });
    const policy = await db.tenantCommunicationSafeguardingPolicy.findUniqueOrThrow({ where: { tenantId: "alpha" } });
    const membership = (isActive: boolean) => db.tenantMembership.update({
      where: { id: "member-parent-user" }, data: { isActive },
    });
    const relink = (from: string, to: string) => db.guardianRelationship.update({
      where: { childPersonId_guardianPersonId: { childPersonId: "child-two", guardianPersonId: from } },
      data: { guardianPersonId: to },
    });
    const guardianPolicy = (enabled: boolean) => db.tenantCommunicationSafeguardingPolicy.update({
      where: { id: policy.id }, data: { guardianResponseAuthorityEnabled: enabled },
    });
    const roster = (status: PlayerSquadStatus) => db.playerSquadMember.update({
      where: { teamSeasonId_personId: { teamSeasonId: "two", personId: "child-two" } }, data: { status },
    });
    const publication = (planningStage: "APPROVED" | "DRAFT") => db.trainingSeries.update({
      where: { id: "series-one" }, data: { planningStage },
    });
    const matchReview = (reviewStage: ReviewWorkflowStage) => db.event.update({ where: { id: "event-two" }, data: { reviewStage } });
    const matchStatus = (status: EventStatus) => db.event.update({ where: { id: "event-two" }, data: { status } });
    const trainingStatus = (status: TrainingSessionStatus) => db.trainingSession.update({ where: { id: "training-own" }, data: { status } });
    const revoke = {
      "match-review": () => matchReview("DRAFT"), "match-status": () => matchStatus("CANCELLED"), "training-status": () => trainingStatus("CANCELLED"),
      membership: () => membership(false), relationship: () => relink("parent", "revoked"),
      policy: () => guardianPolicy(false), roster: () => roster("ARCHIVED"), publication: () => publication("DRAFT"),
    }[boundary];
    const restore = {
      "match-review": () => matchReview("APPROVED"), "match-status": () => matchStatus("SCHEDULED"), "training-status": () => trainingStatus("SCHEDULED"),
      membership: () => membership(true), relationship: () => relink("revoked", "parent"),
      policy: () => guardianPolicy(true), roster: () => roster("ABSENT"), publication: () => publication("APPROVED"),
    }[boundary];
    let revoked = false;
    holder.db = db.$extends({ query: { participationResponse: {
      async findFirst({ args, query }) {
        const row = await query(args);
        if (!revoked) { await revoke(); revoked = true; }
        return row;
      },
    } } }) as unknown as PrismaClient;
    try {
      const result = boundary === "publication" || boundary === "training-status"
        ? await response("child-one", "one", "training-own", "TRAINING")
        : await response("child-two", "two", "event-two");
      expect(revoked).toBe(true);
      expect([400, 403, 404]).toContain(result.status);
      expect(await db.participationResponse.findMany({ orderBy: { id: "asc" } })).toEqual(before);
    } finally {
      holder.db = db;
      if (revoked) await restore();
    }
  },
);

it("binds the personal task action to the exact account and returns a safe stale-event message", async () => {
  const db = fixture.db;
  const input = {
    personId: "child-one", teamSeasonId: "one", eventKind: "TRAINING", trainingSessionId: "training-own",
    personalActionId: buildParticipationPersonalActionId("child-one", { eventKind: "TRAINING", trainingSessionId: "training-own" }),
    status: "NO",
  } as const;
  const before = await db.participationResponse.findMany({ orderBy: { id: "asc" } });
  for (const patch of [{ activeMembershipId: null }, { activeMembershipId: "member-self-user" }, { isImpersonating: true }]) {
    signIn("parent-user", "alpha", undefined, patch);
    expect(await respondToPersonalParticipationAction(input)).toMatchObject({ ok: false });
    expect(await db.participationResponse.findMany({ orderBy: { id: "asc" } })).toEqual(before);
  }
  signIn();
  await db.trainingSeries.update({ where: { id: "series-one" }, data: { planningStage: "DRAFT" } });
  try {
    expect(await respondToPersonalParticipationAction(input)).toEqual({ ok: false, message: "Diese Teilnahme-Anfrage ist nicht mehr verfügbar." });
    expect(await db.participationResponse.findMany({ orderBy: { id: "asc" } })).toEqual(before);
  } finally {
    await db.trainingSeries.update({ where: { id: "series-one" }, data: { planningStage: "APPROVED" } });
  }
  expect(await respondToPersonalParticipationAction(input)).toEqual({ ok: true });
  expect((await db.participationResponse.findFirst({ where: { personId: "child-one", trainingSessionId: "training-own" } }))?.status).toBe("NO");
});

it.each(["DRAFT", "LIVE", "COMPLETED", "CANCELLED", "POSTPONED", "ARCHIVED"] satisfies EventStatus[])(
  "does not offer or save self-service participation for a %s match", async status => {
    const db = fixture.db;
    signIn();
    const before = await db.participationResponse.findMany({ orderBy: { id: "asc" } });
    await db.event.update({ where: { id: "event-one" }, data: { status } });
    try {
      expect(JSON.stringify(await (await requestsGet()).json())).not.toContain("event-one");
      expect((await loadAttendanceObligationCandidates("alpha", ["child-one"])).some(row => row.eventId === "event-one")).toBe(false);
      expect((await response("child-one", "one", "event-one")).status).toBe(404);
      expect(await db.participationResponse.findMany({ orderBy: { id: "asc" } })).toEqual(before);
      // Independent staff operational event resolver remains available.
      await expect(resolveAttendanceEventContext("alpha", "one", {eventKind:"MATCH",eventId:"event-one"})).resolves.toMatchObject({eventId:"event-one"});
    } finally {
      await db.event.update({ where: { id: "event-one" }, data: { status: "SCHEDULED" } });
    }
  },
);
it.each(["CANCELLED", "POSTPONED", "MOVED", "RECURRENCE_REMOVED"] satisfies TrainingSessionStatus[])(
  "does not accept a stale %s training-session response", async status => {
    const db = fixture.db;
    signIn();
    const before = await db.participationResponse.findMany({ orderBy: { id: "asc" } });
    await db.trainingSession.update({ where: { id: "training-own" }, data: { status } });
    try {
      expect(JSON.stringify(await (await requestsGet()).json())).not.toContain("training-own");
      expect((await loadAttendanceObligationCandidates("alpha", ["child-one"])).some(row => row.trainingSessionId === "training-own")).toBe(false);
      expect((await response("child-one", "one", "training-own", "TRAINING")).status).toBe(404);
      expect(await db.participationResponse.findMany({ orderBy: { id: "asc" } })).toEqual(before);
    } finally {
      await db.trainingSession.update({ where: { id: "training-own" }, data: { status: "SCHEDULED" } });
    }
  },
);

it.each([
  ["MATCH", "MANUAL", "DRAFT"],
  ["MATCH", "MANUAL", "SUBMITTED"],
  ["MATCH", "MANUAL", "REJECTED"],
  ["MATCH", "SFV", "DRAFT"],
  ["MATCH", "CSV_EXCEL_IMPORT", "DRAFT"],
  ["TOURNAMENT", "MANUAL", "DRAFT"],
  ["TOURNAMENT", "MANUAL", "SUBMITTED"],
  ["TOURNAMENT", "MANUAL", "REJECTED"],
] as Array<["MATCH" | "TOURNAMENT", EventSource, ReviewWorkflowStage]>)(
  "withholds %s from %s at %s review despite scheduled status and visibility flags",
  async (eventKind, source, reviewStage) => {
    signIn();
    const db = fixture.db;
    const id = "unpublished-" + eventKind + "-" + source + "-" + reviewStage;
    const before = await db.participationResponse.findMany({ orderBy: { id: "asc" } });
    await db.event.create({ data: {
      id, tenantId: "alpha", teamId: "team-one", seasonId: "season",
      teamSeasonId: "one", type: eventKind, source, reviewStage, status: "SCHEDULED",
      title: id, startAt: new Date(Date.now() + 120_000),
      websiteVisible: true, teamPageVisible: true,
    } });
    try {
      const result = await requestsGet();
      expect(result.status).toBe(200);
      expect.soft(JSON.stringify(await result.json())).not.toContain(id);
      expect.soft((await loadAttendanceObligationCandidates("alpha", ["child-one"])).some(row => row.eventId === id)).toBe(false);
      expect.soft((await response("child-one", "one", id, eventKind)).status).toBe(404);
      expect.soft(await db.participationResponse.findMany({ orderBy: { id: "asc" } })).toEqual(before);
      const staff = await listUpcomingParticipationEvents("alpha", "one", "team-one", { limit: 30 });
      expect(staff.some(row => row.eventId === id)).toBe(true);
      await expect(resolveAttendanceEventContext("alpha", "one", { eventKind, eventId: id })).resolves.toMatchObject({ eventId: id });
    } finally {
      await db.event.update({ where: { id }, data: { status: "ARCHIVED" } });
    }
  },
);

it.each([
  ["APPROVED", "SFV", "MATCH", "season"],
  ["PUBLISHED", "MANUAL", "MATCH", "season"],
  ["APPROVED", "MANUAL", "TOURNAMENT", null],
  ["PUBLISHED", "MANUAL", "TOURNAMENT", "season"],
] as Array<[ReviewWorkflowStage, EventSource, "MATCH" | "TOURNAMENT", string | null]>)(
  "preserves %s %s %s in all self-service paths, including a canonically owned tournament without legacy season ID",
  async (reviewStage, source, eventKind, seasonId) => {
    signIn();
    const db = fixture.db;
    const id = "visible-" + eventKind + "-" + reviewStage;
    await db.event.create({ data: {
      id, tenantId: "alpha", teamId: "team-one", seasonId, teamSeasonId: eventKind === "TOURNAMENT" ? "one" : null,
      type: eventKind, source, reviewStage, status: "SCHEDULED",
      title: id, startAt: new Date(Date.now() + 120_000),
      websiteVisible: false, teamPageVisible: false,
    } });
    try {
      expect.soft(JSON.stringify(await (await requestsGet()).json())).toContain(id);
      expect.soft((await loadAttendanceObligationCandidates("alpha", ["child-one"])).some(row => row.eventId === id)).toBe(true);
      expect((await response("child-one", "one", id, eventKind)).status).toBe(200);
      expect((await db.participationResponse.findFirst({ where: { eventId: id, personId: "child-one", teamSeasonId: "one" } }))?.status).toBe("YES");
    } finally {
      await db.event.update({ where: { id }, data: { status: "ARCHIVED" } });
    }
  },
);

it.each(["create", "update", "wrong-team"] as const)(
  "rolls back %s and suppresses side effects when the command cannot commit", async mode => {
    signIn();
    const db = fixture.db;
    const eventId = "rollback-" + mode;
    await db.event.create({ data: {
      id: eventId, tenantId: "alpha", teamId: "team-one", seasonId: "season", teamSeasonId: "one",
      type: "MATCH", source: "MANUAL", reviewStage: "APPROVED", status: "SCHEDULED",
      title: eventId, startAt: new Date(Date.now() + 120_000),
    } });
    if (mode !== "create") {
      await db.participationResponse.create({ data: {
        tenantId: "alpha", personId: "child-one", teamSeasonId: mode === "wrong-team" ? "two" : "one",
        eventKind: "MATCH", eventId, status: "NO",
      } });
    }
    const read = () => db.participationResponse.findFirst({ where: { eventId } });
    const before = await read();
    let wrote = false;
    holder.db = db.$extends({ query: { participationResponse: {
      async $allOperations({ operation, args, query }) {
        const result = await query(args);
        if (operation === "create" || operation === "update") {
          wrote = true;
          throw new ParticipationUnauthorizedError();
        }
        return result;
      },
    } } }) as unknown as PrismaClient;
    vi.mocked(logAction).mockClear();
    vi.mocked(notifyPersonalDashboardDomainMutation).mockClear();
    try {
      expect((await response("child-one", "one", eventId)).status).toBe(403);
      expect(wrote).toBe(mode !== "wrong-team");
      expect(await read()).toEqual(before);
      expect(logAction).not.toHaveBeenCalled();
      expect(notifyPersonalDashboardDomainMutation).not.toHaveBeenCalled();
    } finally {
      holder.db = db;
      await db.event.update({ where: { id: eventId }, data: { status: "ARCHIVED" } });
    }
  },
);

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
  expect((await requestsGet()).status).toBe(403);
  expect((await response("child-two", "two", "event-two")).status).toBe(403);
  expect(await getUserIdsAuthorizedToRespondForPerson("alpha", "child-two")).toEqual([]);
  await db.tenantMembership.update({
    where: { tenantId_userId: { tenantId: "alpha", userId: "parent-user" } }, data: { isActive: true },
  });
  await db.tenant.update({ where: { id: "alpha" }, data: { status: "INACTIVE" } });
  expect((await requestsGet()).status).toBe(403);
  expect((await response("child-two", "two", "event-two")).status).toBe(403);
});
