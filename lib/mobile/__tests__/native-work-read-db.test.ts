// @vitest-environment node
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { GET as clubGet } from "@/app/api/mobile/club/route";
import { GET as workGet, POST as workPost } from "@/app/api/mobile/work/route";
import { getDatabaseFingerprintFromEffectivePrismaSource } from "@/lib/server/runtime-identity";
import { client } from "../../../apps/mobile/client.js";

const holder = vi.hoisted(() => ({ db: null as PrismaClient | null, auth: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ get prisma() { if (!holder.db) throw new Error("Fixture unavailable"); return holder.db; } }));
vi.mock("@/auth", () => ({ auth: holder.auth }));
const invalidate = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/lib/dashboard/read-model/invalidate", () => ({ notifyPersonalDashboardDomainMutation: invalidate }));
let fixture: Awaited<ReturnType<typeof accessDatabase>>;
const origin = "https://stage.sportclubevo.com";
const request = (path = "/api/mobile/work", headers?: HeadersInit) => new Request(origin + path, { headers });
const account = (id = "player", changes = {}) => ({
  id, activeTenantId: "alpha", activeMembershipId: "member-" + id,
  availableTenants: [{ id: "alpha", name: "Alpha", key: "alpha" }], ...changes,
});
const signIn = (id = "player", changes = {}) => holder.auth.mockResolvedValue({ user: account(id, changes) });
const ids = async () => {
  const res = await workGet(request());
  expect(res.status).toBe(200);
  return (await res.json()).items.map((row: { id: string }) => row.id).sort();
};
const startAt = new Date(Date.now() + 5 * 86400000);
const endAt = new Date(+startAt + 3600000);

beforeAll(async () => {
  fixture = await accessDatabase();
  holder.db = fixture.db;
  const db = fixture.db;
  await db.tenant.createMany({ data: [
    { id: "alpha", key: "alpha", name: "Alpha", primaryColor: "#123456", timezone: "Europe/Zurich" },
    { id: "beta", key: "beta", name: "Foreign Club" },
  ] });
  const users = ["player", "trainer", "coach-no-right", "parent", "foreign", "unassigned", "disabled"];
  await db.user.createMany({ data: users.map(id => ({ id, email: id + "@fixture.invalid", firstName: "Synthetic", lastName: id, passwordHash: "fixture", isActive: id !== "disabled" })) });
  await db.tenantMembership.createMany({ data: users.map(userId => ({ id: "member-" + userId, userId, tenantId: userId === "foreign" ? "beta" : "alpha" })) });
  await db.person.createMany({ data: users.map(id => ({
    id: "person-" + id, userId: id, firstName: "Synthetic", lastName: id,
    tenantId: id === "foreign" ? "beta" : "alpha", isPlayer: id === "player",
  })) });
  await db.person.create({ data: { id: "child", tenantId: "alpha", firstName: "Synthetic", lastName: "Child", isPlayer: true } });
  await db.guardianRelationship.create({ data: { tenantId: "alpha", guardianPersonId: "person-parent", childPersonId: "child" } });
  await db.season.createMany({ data: [
    { id: "current", key: "current", name: "Current", isActive: true, startDate: new Date(Date.now()-86400000), endDate: new Date(+startAt+86400000) },
    { id: "old", key: "old", name: "Old", isActive: false, startDate: new Date(Date.now()-400*86400000), endDate: new Date(Date.now()-86400000) },
  ] });
  const teams = ["own", "coach", "child-team", "other", "foreign", "old", "inactive"];
  await db.team.createMany({ data: teams.map(id => ({ id: "team-" + id, slug: id, name: id, tenantId: id === "foreign" ? "beta" : "alpha", category: "JUNIOREN", isActive: id !== "inactive" })) });
  await db.teamSeason.createMany({ data: teams.map(id => ({ id, teamId: "team-" + id, seasonId: id === "old" ? "old" : "current", displayName: id })) });
  await db.playerSquadMember.createMany({ data: ["own", "old", "inactive", "foreign"].map(teamSeasonId => ({ teamSeasonId, personId: "person-player" })).concat([{ teamSeasonId: "child-team", personId: "child" }]) });
  await db.trainerTeamMember.createMany({ data: [
    ...["coach","old","inactive","foreign"].map(teamSeasonId => ({ teamSeasonId, personId: "person-trainer" })),
    { teamSeasonId: "coach", personId: "person-coach-no-right" },
  ] });
  await db.permission.create({ data: { id: "training-permission", key: "trainings.manage", name: "Training management", module: "TRAININGS", scope: "TENANT" } });
  await db.role.create({ data: { id: "trainer-role", key: "trainer-role", name: "Trainer", tenantId: "alpha", scope: "TENANT" } });
  await db.rolePermission.create({ data: { roleId: "trainer-role", permissionId: "training-permission" } });
  await db.userRole.create({ data: { userId: "trainer", tenantId: "alpha", roleId: "trainer-role" } });
  await db.trainingSeries.createMany({ data: [
    ...teams.map(id => ({ id: "series-" + id, tenantId: id === "foreign" ? "beta" : "alpha", teamSeasonId: id, title: "Training " + id, planningStage: "APPROVED" as const, startsAt: "17:00", endsAt: "18:00" })),
    { id: "series-other-conflict", tenantId: "alpha", teamSeasonId: "other", title: "Foreign team", planningStage: "APPROVED", startsAt: "17:00", endsAt: "18:00" },
    { id: "series-draft", tenantId: "alpha", teamSeasonId: "own", title: "Draft", planningStage: "DRAFT", startsAt: "17:00", endsAt: "18:00" },
  ] });
  await db.trainingSession.createMany({ data: [
    ...teams.map(id => ({ id: "training-" + id, tenantId: id === "foreign" ? "beta" : "alpha", teamSeasonId: id, trainingSeriesId: "series-" + id })),
    { id: "wrong-series", tenantId: "alpha", teamSeasonId: "own", trainingSeriesId: "series-other-conflict" },
    { id: "draft", tenantId: "alpha", teamSeasonId: "own", trainingSeriesId: "series-draft" },
  ].map(row => ({ ...row, date: startAt, startAt, endAt, weekday: "MONDAY", timezone: "UTC" })) });
  await db.event.createMany({ data: [
    ...teams.map(id => ({ id: "match-" + id, tenantId: id === "foreign" ? "beta" : "alpha", teamId: "team-" + id, seasonId: id === "old" ? "old" : "current", title: "Match " + id, reviewStage: "APPROVED" as const })),
    { id: "match-draft", tenantId: "alpha", teamId: "team-own", seasonId: "current", title: "Draft match", reviewStage: "DRAFT" as const },
    { id: "wrong-season", tenantId: "alpha", teamId: "team-own", seasonId: "current", teamSeasonId: "foreign", title: "Wrong season", reviewStage: "APPROVED" as const },
  ].map(row => ({ ...row, startAt, endAt, type: "MATCH" as const, source: "MANUAL" as const })) });
}, 120_000);
afterAll(async () => { vi.unstubAllEnvs(); if (fixture) await fixture.close(); });
beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("VERCEL_TARGET_ENV", "production");
  vi.stubEnv("APP_ENV", "stage");
  vi.stubEnv("SCE_DATA_ENVIRONMENT", "STAGE");
  vi.stubEnv("DATABASE_URL", "postgresql://fixture.invalid/local");
  vi.stubEnv("SCE_DATA_DATABASE_FINGERPRINT", getDatabaseFingerprintFromEffectivePrismaSource(process.env)!);
  vi.stubEnv("SCE_MOBILE_WORK_READ_ENABLED", "true");
  vi.stubEnv("SCE_MOBILE_WORK_REPLY_ENABLED", "false");
  vi.stubEnv("SCE_MOBILE_WORK_TASK_ENABLED", "false");
  signIn();
});

it("returns branding only for the exact active account, with no-store", async () => {
  const res = await clubGet(request("/api/mobile/club"));
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toContain("no-store");
  expect(await res.json()).toMatchObject({ id: "alpha", key: "alpha", userId: "player", membership: "member-player", primaryColor: "#123456" });
});
it("returns only actor's current approved programme, exact time and no actions", async () => {
  const res = await workGet(request());
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(body.items.map((x: {id:string}) => x.id).sort()).toEqual(["reply:event:match-own", "reply:training:training-own"]);
  expect(body.items.every((x: {actions:string[];startAt:string}) => !x.actions.length && x.startAt === startAt.toISOString())).toBe(true);
  expect(body.membership).toBe("member-player");
});
it("requires both the trainer right and current exact allocation", async () => {
  signIn("trainer");
  expect(await ids()).toEqual(["reply:event:match-coach", "reply:training:training-coach"]);
  signIn("coach-no-right");
  expect(await ids()).toEqual([]);
  signIn("unassigned");
  expect(await ids()).toEqual([]);
});
it("does not infer verified general parental authority from a relationship record", async () => {
  signIn("parent"); expect(await ids()).toEqual([]);
});
it.each([{ isImpersonating: true }, { actorUserId: "foreign" }, { effectiveUserId: "foreign" }, { activeMembershipId: "member-foreign" }, { activeTenantId: "beta" }])("denies substituted session %j", async changes => {
  signIn("player", changes);
  expect((await workGet(request())).status).toBe(403);
  expect((await clubGet(request("/api/mobile/club"))).status).toBe(403);
});
it("fails closed if feature flag or runtime identity is wrong", async () => {
  vi.stubEnv("SCE_MOBILE_WORK_READ_ENABLED", "false"); expect((await workGet(request())).status).toBe(404);
  vi.stubEnv("SCE_MOBILE_WORK_READ_ENABLED", "true"); vi.stubEnv("SCE_DATA_DATABASE_FINGERPRINT", "wrong"); expect((await clubGet(request("/api/mobile/club"))).status).toBe(404);
});
it("rejects query-selected identities and cross-site reads", async () => {
  expect((await workGet(request("/api/mobile/work?tenantId=beta"))).status).toBe(400);
  expect((await clubGet(request("/api/mobile/club", { "sec-fetch-site": "cross-site" }))).status).toBe(403);
});
it("withdraws permission, roster, publication and membership immediately", async () => {
  const db = fixture.db;
  signIn("trainer"); await db.userRole.deleteMany({ where: { userId: "trainer" } });
  expect(await ids()).toEqual([]);
  await db.userRole.create({ data: { userId: "trainer", tenantId: "alpha", roleId: "trainer-role" } });
  signIn("player");
  await db.event.update({ where: { id: "match-own" }, data: { reviewStage: "DRAFT" } });
  expect(await ids()).toEqual(["reply:training:training-own"]);
  await db.event.update({ where: { id: "match-own" }, data: { reviewStage: "APPROVED" } });
  await db.playerSquadMember.updateMany({ where: { personId: "person-player", teamSeasonId: "own" }, data: { status: "INACTIVE" } });
  expect(await ids()).toEqual([]);
  await db.playerSquadMember.updateMany({ where: { personId: "person-player", teamSeasonId: "own" }, data: { status: "ACTIVE" } });
  await db.tenantMembership.update({ where: { id: "member-player" }, data: { isActive: false } });
  expect((await workGet(request())).status).toBe(403);
  await db.tenantMembership.update({ where: { id: "member-player" }, data: { isActive: true } });
});
it("the installed client consumes the actual club and work envelopes", async () => {
  const api = client(async (input: RequestInfo | URL) => {
    const url = input instanceof Request ? input.url : String(input);
    const p = new URL(url).pathname;
    if (p === "/api/auth/session") return Response.json({ user: account() });
    if (p === "/api/mobile/club") return clubGet(request(p));
    if (p === "/api/mobile/work") return workGet(request(p));
    throw new Error("Unexpected client route");
  });
  const data = await api.load();
  expect(data.theme.bg).toBe("#123456");
  expect(data.events.map((event: {id:string}) => event.id).sort()).toEqual(["reply:event:match-own", "reply:training:training-own"]);
  expect(data.inbox).toEqual([]);
});

type Card = { id: string; version: string; state: string; actions: string[] };
const enableReplies = async () => {
  const db = fixture.db;
  vi.stubEnv("SCE_MOBILE_WORK_REPLY_ENABLED", "true");
  await db.participationResponse.deleteMany({ where: { tenantId: "alpha", personId: "person-player" } });
  const participationResponseDueAt = new Date(Date.now() + 86400000);
  await db.trainingSession.update({ where: { id: "training-own" }, data: { participationResponseDueAt, overrideStartAt: null } });
  await db.event.update({ where: { id: "match-own" }, data: { participationResponseDueAt } });
};
const cards = async (): Promise<Card[]> => {
  const res = await workGet(request()); expect(res.status).toBe(200);
  return (await res.json()).items;
};
const submit = (card: Card, overrides: Record<string, unknown> = {}, headers: HeadersInit = {}) => workPost(new Request(origin + "/api/mobile/work", {
  method: "POST",
  headers: { "content-type": "application/json", "x-sce-mobile": "1", ...headers },
  body: JSON.stringify({ id: card.id, version: card.version, action: "YES", tenantId: "alpha", userId: "player", membership: "member-player", ...overrides }),
}));
it("native confirmed RSVP remains independently disabled by default", async () => {
  await enableReplies();
  const [item] = await cards();
  vi.stubEnv("SCE_MOBILE_WORK_REPLY_ENABLED", "false");
  expect((await cards()).every(card => !card.actions.length)).toBe(true);
  expect((await submit(item)).status).toBe(404);
});
it("native client confirms exact own match and training, and refresh shows the new state", async () => {
  await enableReplies();
  const api = client(async (input: RequestInfo | URL, options?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const p = new URL(url).pathname;
    if (p === "/api/auth/session") return Response.json({ user: account() });
    if (p === "/api/mobile/club") return clubGet(request(p));
    if (p === "/api/mobile/work") return options?.method === "POST" ? workPost(new Request(url, options)) : workGet(request(p));
    throw Error("Unexpected client route");
  });
  const initial = await api.load();
  expect(initial.inbox).toHaveLength(2);
  for (const item of initial.inbox) await api.act(initial.user, item, "YES");
  const refreshed = await api.load();
  expect(refreshed.inbox).toEqual([]);
  expect(refreshed.events.every((item: Card) => item.state === "YES")).toBe(true);
  const db = fixture.db;
  expect(await db.participationResponse.count({ where: { tenantId: "alpha", personId: "person-player", status: "YES", responseSource: "PLAYER" } })).toBe(2);
  expect(await db.auditLog.count({ where: { tenantId: "alpha", moduleKey: "participation", actorUserId: "player" } })).toBeGreaterThanOrEqual(2);
  expect(invalidate).toHaveBeenCalledWith({ tenantId: "alpha", personId: "person-player" });
  expect(invalidate).toHaveBeenCalledWith({ tenantId: "alpha", userId: "player" });
  expect((await submit(initial.inbox[0])).status).toBe(409);
  // The existing note must survive an explicitly reconfirmed state change.
  await db.participationResponse.updateMany({ where: { personId: "person-player" }, data: { note: "Existing synthetic note" } });
  const [fresh] = await cards();
  expect((await submit(fresh, { action: "NO" })).status).toBe(200);
  expect(await db.participationResponse.count({ where: { personId: "person-player", note: "Existing synthetic note" } })).toBe(2);
});
it("no write for stale publication, changed timing or deadline, stale response, or tampered version", async () => {
  await enableReplies();
  const db = fixture.db;
  const training = (await cards()).find(x => x.id.includes("training-own"))!;
  expect(training.actions).toEqual(["YES", "NO", "MAYBE"]);
  expect((await submit(training, { version: "0".repeat(64) })).status).toBe(409);
  await db.trainingSession.update({ where: { id: "training-own" }, data: { overrideStartAt: new Date(+startAt + 3600000) } });
  expect((await submit(training)).status).toBe(409);
  const moved = (await cards()).find(x => x.id.includes("training-own"))!;
  await db.trainingSession.update({ where: { id: "training-own" }, data: { participationResponseDueAt: new Date(Date.now() - 1000) } });
  expect((await submit(moved)).status).toBe(409);
  expect((await cards()).find(x => x.id.includes("training-own"))?.actions).toEqual([]);
  const match = (await cards()).find(x => x.id.includes("match-own"))!;
  await db.event.update({ where: { id: "match-own" }, data: { reviewStage: "DRAFT" } });
  expect((await submit(match)).status).toBe(403);
  await db.event.update({ where: { id: "match-own" }, data: { reviewStage: "APPROVED" } });
  expect(await db.participationResponse.count({ where: { personId: "person-player" } })).toBe(0);
});
it("direct native commands never trust client scope, proxy links or trainer rights", async () => {
  await enableReplies();
  const db = fixture.db;
  const [item] = await cards();
  expect((await submit(item, { tenantId: "beta" })).status).toBe(403);
  expect((await submit(item, { membership: "member-foreign" })).status).toBe(403);
  expect((await submit(item, { personId: "child" })).status).toBe(400);
  expect((await submit(item, {}, { origin: "https://foreign.invalid" })).status).toBe(403);
  expect((await submit(item, {}, { "x-sce-mobile": "" })).status).toBe(400);
  expect((await submit(item, { id: "reply:event:match-foreign:foreign" })).status).toBe(403);
  signIn("parent");
  expect((await submit(item, { userId: "parent", membership: "member-parent" })).status).toBe(403);
  signIn("trainer");
  expect((await submit(item, { userId: "trainer", membership: "member-trainer" })).status).toBe(403);
  signIn();
  await db.playerSquadMember.updateMany({ where: { personId: "person-player", teamSeasonId: "own" }, data: { status: "INACTIVE" } });
  expect((await submit(item)).status).toBe(403);
  await db.playerSquadMember.updateMany({ where: { personId: "person-player", teamSeasonId: "own" }, data: { status: "ACTIVE" } });
  await db.tenantMembership.update({ where: { id: "member-player" }, data: { isActive: false } });
  expect((await submit(item)).status).toBe(403);
  await db.tenantMembership.update({ where: { id: "member-player" }, data: { isActive: true } });
  expect(await db.participationResponse.count({ where: { tenantId: "alpha" } })).toBe(0);
});

const taskCards = async () => (await cards()).filter(card => card.id.startsWith("task:"));
const complete = (card: Card, overrides: Record<string, unknown> = {}) => submit(card, { action: "DONE", ...overrides });
const enableTaskFixture = async () => {
  vi.stubEnv("SCE_MOBILE_WORK_TASK_ENABLED", "true");
  const db = fixture.db;
  await db.task.deleteMany({ where: { id: { startsWith: "native-task-" } } });
  await db.orgUnitMembership.deleteMany({ where: { id: { startsWith: "native-unit-" } } });
  await db.userRole.deleteMany({ where: { roleId: "native-task-role" } });
  await db.userPermissionOverride.deleteMany({ where: { permissionId: "native-task-view" } });
  await db.permission.upsert({ where: { id: "native-task-view" }, create: {
    id: "native-task-view", key: "tasks.view", name: "View tasks", module: "TASKS", scope: "TENANT",
  }, update: {} });
  await db.role.upsert({ where: { id: "native-task-role" }, create: {
    id: "native-task-role", tenantId: "alpha", key: "native-task-role", name: "Native task access", scope: "TENANT",
  }, update: {} });
  await db.rolePermission.upsert({ where: { roleId_permissionId: { roleId: "native-task-role", permissionId: "native-task-view" } },
    create: { roleId: "native-task-role", permissionId: "native-task-view" }, update: {} });
  await db.userRole.createMany({ data: ["player", "trainer"].map(userId => ({ userId, tenantId: "alpha", roleId: "native-task-role" })) });
  for (const id of ["current", "old", "other", "archived", "foreign"]) {
    await db.orgUnit.upsert({
      where: { id: "native-unit-" + id },
      create: { id: "native-unit-" + id, key: id, name: "Synthetic work unit " + id, tenantId: id === "foreign" ? "beta" : "alpha", status: id === "archived" ? "ARCHIVED" : "ACTIVE" },
      update: {},
    });
  }
  await db.orgUnitMembership.createMany({ data: [
    { id: "native-unit-member-current", orgUnitId: "native-unit-current", tenantId: "alpha", userId: "player", seasonId: "current" },
    { id: "native-unit-member-old", orgUnitId: "native-unit-old", tenantId: "alpha", userId: "player", seasonId: "old" },
    { id: "native-unit-member-archived", orgUnitId: "native-unit-archived", tenantId: "alpha", userId: "player" },
    { id: "native-unit-member-foreign", orgUnitId: "native-unit-foreign", tenantId: "alpha", userId: "player" },
  ] });
  const assigned = ["private", "current", "old", "other", "archived", "foreign-unit", "foreign", "club", "context", "blocked", "completed", "malformed"];
  await db.task.createMany({ data: [
    { id: "native-task-private", tenantId: "alpha", title: "Own private task", visibilityScope: "ASSIGNEES_ONLY", description: "Do not project private description" },
    ...["current", "old", "other", "archived"].map(id => ({ id: "native-task-" + id, tenantId: "alpha", title: "Unit " + id, visibilityScope: "ORG_UNIT" as const, orgUnitId: "native-unit-" + id })),
    { id: "native-task-foreign-unit", tenantId: "alpha", title: "Foreign unit", orgUnitId: "native-unit-foreign", visibilityScope: "ORG_UNIT" },
    { id: "native-task-foreign", tenantId: "beta", title: "Foreign task", visibilityScope: "ASSIGNEES_ONLY" },
    { id: "native-task-club", tenantId: "alpha", title: "Club task", visibilityScope: "CLUB" },
    { id: "native-task-context", tenantId: "alpha", title: "Context task", contextId: "restricted-case", contextType: "TARGET", visibilityScope: "ASSIGNEES_ONLY" },
    { id: "native-task-blocked", tenantId: "alpha", title: "Parent task", visibilityScope: "ASSIGNEES_ONLY" },
    { id: "native-task-completed", tenantId: "alpha", title: "Done", status: "DONE", visibilityScope: "ASSIGNEES_ONLY" },
    { id: "native-task-unassigned", tenantId: "alpha", title: "Unassigned", visibilityScope: "ASSIGNEES_ONLY" },
    { id: "native-task-malformed", tenantId: "alpha", title: "Malformed assignment", visibilityScope: "ASSIGNEES_ONLY" },
  ] });
  await db.task.create({ data: { id: "native-task-child", tenantId: "alpha", title: "Other person's open child", parentTaskId: "native-task-blocked" } });
  await db.taskAssignee.createMany({ data: assigned.map(id => ({
    taskId: "native-task-" + id, tenantId: id === "foreign" || id === "malformed" ? "beta" : "alpha", userId: "player",
  })) });
  await db.taskAssignee.create({ data: { tenantId: "alpha", taskId: "native-task-private", userId: "trainer" } });
};
it("native task projection respects independent flag, current org, tenant, context and direct assignment", async () => {
  await enableTaskFixture();
  const work = await taskCards();
  expect(work.map(row => row.id).sort()).toEqual(["task:native-task-current", "task:native-task-private"]);
  expect(work.every(row => row.actions.join(",") === "DONE")).toBe(true);
  expect(JSON.stringify(work)).not.toContain("Do not project private description");
  vi.stubEnv("SCE_MOBILE_WORK_TASK_ENABLED", "false");
  expect(await taskCards()).toEqual([]);
  expect((await complete(work[0])).status).toBe(404);
});
it("installed client completes assigned task through canonical transaction, audit and live dashboard refresh", async () => {
  await enableTaskFixture();
  const api = client(async (input: RequestInfo | URL, options?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    const p = new URL(url).pathname;
    if (p === "/api/auth/session") return Response.json({ user: account() });
    if (p === "/api/mobile/club") return clubGet(request(p));
    if (p === "/api/mobile/work") return options?.method === "POST" ? workPost(new Request(url, options)) : workGet(request(p));
    throw Error("Unexpected client route");
  });
  const initial = await api.load();
  expect(initial.inbox.filter((row: Card) => row.id.startsWith("task:"))).toHaveLength(2);
  const item = initial.inbox.find((row: Card) => row.id === "task:native-task-private")!;
  await api.act(initial.user, item, "DONE");
  const refreshed = await api.load();
  expect(refreshed.inbox.some((row: Card) => row.id === item.id)).toBe(false);
  expect((await fixture.db.task.findUniqueOrThrow({ where: { id: "native-task-private" } })).status).toBe("DONE");
  expect(await fixture.db.auditLog.count({ where: { tenantId: "alpha", moduleKey: "tasks", entityId: "native-task-private", action: "TASK_COMPLETED" } })).toBe(1);
  expect(invalidate).toHaveBeenCalledWith({ tenantId: "alpha", userId: "player" });
  expect(invalidate).toHaveBeenCalledWith({ tenantId: "alpha", userId: "trainer" });
  expect((await complete(item)).status).toBe(403);
});
it("task version rejects changed title and remove/reassign, open children and lost org authority", async () => {
  await enableTaskFixture();
  const db = fixture.db;
  const privateCard = (await taskCards()).find(row => row.id === "task:native-task-private")!;
  await db.task.update({ where: { id: "native-task-private" }, data: { title: "Renamed task" } });
  expect((await complete(privateCard)).status).toBe(409);
  const fresh = (await taskCards()).find(row => row.id === "task:native-task-private")!;
  await db.taskAssignee.deleteMany({ where: { taskId: "native-task-private", userId: "player" } });
  expect((await complete(fresh)).status).toBe(403);
  await db.taskAssignee.create({ data: { tenantId: "alpha", taskId: "native-task-private", userId: "player" } });
  expect((await complete(fresh)).status).toBe(409);
  const current = (await taskCards()).find(row => row.id === "task:native-task-current")!;
  await db.orgUnitMembership.update({ where: { id: "native-unit-member-current" }, data: { endsAt: new Date(Date.now() - 1000) } });
  expect((await complete(current)).status).toBe(403);
  const reassigned = (await taskCards()).find(row => row.id === "task:native-task-private")!;
  await db.task.create({ data: { id: "native-task-added-child", tenantId: "alpha", title: "New child", parentTaskId: "native-task-private" } });
  expect((await complete(reassigned)).status).toBe(403);
  expect(await db.task.count({ where: { id: { in: ["native-task-private", "native-task-current"] }, status: "DONE" } })).toBe(0);
});
it("native completion denies stale permission, explicit DENY, foreign task or actor, context, and comment command", async () => {
  await enableTaskFixture();
  const db = fixture.db;
  const item = (await taskCards()).find(row => row.id === "task:native-task-private")!;
  for (const target of ["foreign", "club", "context", "blocked", "unassigned", "old", "malformed"]) {
    expect((await complete(item, { id: "task:native-task-" + target })).status).toBe(403);
  }
  expect((await complete(item, { action: "COMMENT", note: "Never send" })).status).toBe(400);
  expect((await complete(item, { membership: "member-trainer" })).status).toBe(403);
  signIn("trainer");
  expect((await complete(item, { userId: "trainer", membership: "member-trainer" })).status).toBe(409);
  signIn();
  await db.userPermissionOverride.create({ data: { tenantId: "alpha", userId: "player", permissionId: "native-task-view", effect: "DENY" } });
  expect(await taskCards()).toEqual([]);
  expect((await complete(item)).status).toBe(403);
  await db.userPermissionOverride.deleteMany({ where: { tenantId: "alpha", userId: "player", permissionId: "native-task-view" } });
  await db.userRole.deleteMany({ where: { userId: "player", roleId: "native-task-role" } });
  expect((await complete(item)).status).toBe(403);
  expect((await db.task.findUniqueOrThrow({ where: { id: "native-task-private" } })).status).toBe("OPEN");
});
