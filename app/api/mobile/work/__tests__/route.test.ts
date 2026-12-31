import { beforeEach, describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";

// Exercise the exported HTTP handlers and real canonical snapshot service.
// Only Auth.js, the permission reader and the disposable transaction adapter
// are simulated. Relational and real authentication gates remain separate.
const state = vi.hoisted(() => ({ auth: vi.fn(), transaction: vi.fn(), rights: vi.fn() }));
vi.mock("@/auth", () => ({ auth: state.auth }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: state.transaction } }));
vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({ readFreshRecordSources: state.rights }));
import { GET, POST } from "../route";

const own = { id: "user", activeTenantId: "club", activeMembershipId: "member" };
const timestamp = new Date("2026-12-31T00:00:00Z");
const task = { id: "own", title: "Own task", dueAt: null, updatedAt: timestamp };
const membership = { id: "member", tenant: { key: "club", timezone: "Europe/Zurich" } };
const url = "https://example.test/api/mobile/work";
const get = (query = "", headers?: HeadersInit) => GET(new Request(url + query, { headers }));
const permission = (keys: string[] = [], denied: string[] = []) => ({ tenant: keys, denied: new Set(denied) });
const team = (id: string, orgTenant = "club", current = [id]) => ({
  id, teamId: "team-" + id, seasonId: "season", displayName: id,
  team: { name: id, teamSeasons: current.map(id => ({ id })) },
  orgUnits: [{ tenantId: "club", orgUnit: { tenantId: orgTenant, status: "ACTIVE", archivedAt: null } }],
});
const allocation = (personId: string, row = team("own-team")) => ({ personId, teamSeason: row });
function training(id = "training", teamSeasonId = "own-team", seriesTeam = teamSeasonId) {
  const startAt = new Date(Date.now() + 86400000 * 3), endAt = new Date(startAt.getTime() + 3600000);
  return { id, teamSeasonId, startAt, endAt, overrideStartAt: null, overrideEndAt: null, updatedAt: timestamp,
    trainingSeries: { teamSeasonId: seriesTeam, title: id, updatedAt: timestamp } };
}
function fixture(options: {
  membership?: (typeof membership | null)[];
  rights?: (ReturnType<typeof permission> | null)[];
  player?: ReturnType<typeof allocation>[][];
  trainer?: ReturnType<typeof allocation>[][];
  training?: ReturnType<typeof training>[][];
  tasks?: (typeof task)[][];
} = {}) {
  let read = 0;
  const tx = {
    tenantMembership: { findFirst: vi.fn(async () => options.membership ? (options.membership[read] ?? null) : membership) },
    playerSquadMember: { findMany: vi.fn(async () => options.player?.[read] ?? []) },
    trainerTeamMember: { findMany: vi.fn(async () => options.trainer?.[read] ?? []) },
    guardianRelationship: { findMany: vi.fn(async () => [{ childPersonId: "child" }]) },
    trainingSession: { findMany: vi.fn(async () => options.training?.[read] ?? []) },
    event: { findMany: vi.fn(async () => []) },
    task: { findMany: vi.fn(async () => options.tasks?.[read] ?? []) },
  };
  state.rights.mockImplementation(async () => options.rights ? (options.rights[read] ?? null) : permission());
  state.transaction.mockImplementation(async (callback) => {
    const result = await callback(tx);
    read++;
    return result;
  });
  return tx;
}
async function privateResponse(response: Response, status: number) {
  expect(response.status).toBe(status);
  expect(response.headers.get("cache-control")).toBe("private, no-store, max-age=0");
  expect(response.headers.get("vary")).toBe("Cookie");
  expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  return response.json();
}
const every = <T,>(value: T): [T, T] => [value, value];
const trainerRights = permission([PERMISSIONS.TEAMS_VIEW, PERMISSIONS.TRAININGS_VIEW]);

beforeEach(() => {
  vi.resetAllMocks();
  state.auth.mockResolvedValue({ user: own });
});

describe("canonical native work HTTP contract (read only)", () => {
  it.each(["?tenantId=foreign", "?userId=other", "?membership=foreign"])("rejects injected scope %s before authentication", async query => {
    expect(await privateResponse(await get(query), 400)).toEqual({ error: "INVALID_REQUEST" });
    expect(state.auth).not.toHaveBeenCalled(); expect(state.transaction).not.toHaveBeenCalled();
  });
  it("rejects cross-site reads before any authorization or data work", async () => {
    expect(await privateResponse(await get("", { "sec-fetch-site": "cross-site" }), 403)).toEqual({ error: "FORBIDDEN" });
    expect(state.auth).not.toHaveBeenCalled(); expect(state.transaction).not.toHaveBeenCalled();
  });
  it("does not query data for a signed-out account", async () => {
    state.auth.mockResolvedValue(null);
    expect(await privateResponse(await get(), 401)).toEqual({ error: "UNAUTHENTICATED" });
    expect(state.transaction).not.toHaveBeenCalled();
  });
  it.each([{ activeMembershipId: null }, { activeTenantId: null }, { isImpersonating: true }, { effectiveUserId: "other" }, { actorUserId: "other" }])("rejects incomplete/substituted identity %j", async identity => {
    state.auth.mockResolvedValue({ user: { ...own, ...identity } });
    expect(await privateResponse(await get(), 403)).toEqual({ error: "FORBIDDEN" });
    expect(state.transaction).not.toHaveBeenCalled();
  });
  it("requires the exact active tenant, member and user, then rechecks fresh scope before disclosure", async () => {
    const tx = fixture({ rights: every(permission([PERMISSIONS.TASKS_VIEW])), tasks: every([task]) });
    const body = await privateResponse(await get(), 200);
    expect(body).toEqual({ contractVersion: 1, tenantId: "club", userId: "user", membership: "member", timezone: "Europe/Zurich",
      capabilities: { guardianSchedule: false, commands: false, readOnlyTasks: true },
      items: [{ id: "task:own", title: "Own task", label: "Meine Aufgabe", state: "OPEN", version: timestamp.toISOString(), actions: [] }] });
    expect(state.transaction).toHaveBeenCalledTimes(2);
    for (const call of state.transaction.mock.calls) expect(call[1]).toEqual({ isolationLevel: "RepeatableRead" });
    expect(tx.tenantMembership.findFirst).toHaveBeenCalledWith({ where: { id: "member", tenantId: "club", userId: "user", isActive: true, user: { isActive: true }, tenant: { status: "ACTIVE" } }, select: { id: true, tenant: { select: { key: true, timezone: true } } } });
    expect(tx.task.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { tenantId: "club", status: { in: ["OPEN", "IN_PROGRESS"] }, assignees: { some: { tenantId: "club", userId: "user" } }, visibilityScope: "ASSIGNEES_ONLY", orgUnitId: null, parentTaskId: null, contextType: null, contextId: null, primaryInitiativeId: null }, select: { id: true, title: true, dueAt: true, updatedAt: true } }));
    expect(tx.task.findMany).toHaveBeenCalledTimes(2);
  });
  it.each([[null, null], [membership, null]])("withholds all data when membership is absent or removed mid-query", async (...members) => {
    fixture({ membership: members, rights: every(permission([PERMISSIONS.TASKS_VIEW])), tasks: every([task]) });
    expect(await privateResponse(await get(), 403)).toEqual({ error: "FORBIDDEN" });
  });
  it("withholds the previous snapshot when assignment or permission changes", async () => {
    fixture({ rights: [permission([PERMISSIONS.TASKS_VIEW]), permission([PERMISSIONS.TASKS_VIEW], [PERMISSIONS.TASKS_VIEW])], tasks: every([task]) });
    expect(await privateResponse(await get(), 409)).toEqual({ error: "SCOPE_CHANGED" });
    fixture({ rights: every(permission([PERMISSIONS.TASKS_VIEW])), tasks: [[task], []] });
    expect(await privateResponse(await get(), 409)).toEqual({ error: "SCOPE_CHANGED" });
  });
  it("does not infer child visibility from guardian relationship or broaden permissions", async () => {
    const tx = fixture({ rights: every(permission([PERMISSIONS.TEAMS_VIEW])) });
    expect((await privateResponse(await get(), 200)).items).toEqual([]);
    expect(tx.guardianRelationship.findMany).not.toHaveBeenCalled();
    expect(tx.trainerTeamMember.findMany).not.toHaveBeenCalled();
    expect(tx.trainingSession.findMany).not.toHaveBeenCalled();
  });
  it("requires both current trainer permissions and an own tenant organisation", async () => {
    const valid = allocation("same-person"), foreign = allocation("same-person", team("foreign-team", "foreign"));
    const schedule = [training(), training("never-display-foreign", "foreign-team"), training("mismatched-series", "own-team", "other")];
    const tx = fixture({ rights: every(trainerRights), trainer: every([valid, foreign]), training: every(schedule) });
    const items = (await privateResponse(await get(), 200)).items;
    expect(items).toEqual([expect.objectContaining({ id: "coach:TRAINING:training", label: "own-team · Trainerteam", actions: [] })]);
    expect(tx.trainerTeamMember.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ person: { tenantId: "club", userId: "user", isActive: true }, teamSeason: expect.objectContaining({ team: { tenantId: "club", isActive: true, tenant: { status: "ACTIVE", key: "club" } } }) }) }));
    expect(tx.trainingSession.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ tenantId: "club", teamSeasonId: { in: ["own-team"] }, trainingSeries: expect.objectContaining({ tenantId: "club", teamSeasonId: { in: ["own-team"] }, planningStage: { in: ["APPROVED"] } }) }) }));
    const denied = fixture({ rights: every(permission([PERMISSIONS.TEAMS_VIEW, PERMISSIONS.TRAININGS_VIEW], [PERMISSIONS.TRAININGS_VIEW])), trainer: every([valid]) });
    expect((await privateResponse(await get(), 200)).items).toEqual([]);
    expect(denied.trainerTeamMember.findMany).not.toHaveBeenCalled();
  });
  it("uses the exact player membership independently of trainer rights and denies ambiguous person identity", async () => {
    const valid = allocation("same-person"), stale = allocation("same-person", team("stale-team", "club", ["another-season"]));
    const tx = fixture({ player: every([valid, stale]), training: every([training()]) });
    expect((await privateResponse(await get(), 200)).items).toEqual([expect.objectContaining({ id: "reply:TRAINING:training:self", label: "Ich · own-team", actions: [] })]);
    expect(tx.playerSquadMember.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ person: { tenantId: "club", isActive: true, isPlayer: true, userId: "user" }, teamSeason: expect.objectContaining({ status: "ACTIVE", season: { isActive: true }, team: { tenantId: "club", isActive: true, tenant: { status: "ACTIVE" } } }) }) }));
    fixture({ rights: every(trainerRights), player: every([valid]), trainer: every([valid]), training: every([training()]) });
    expect((await privateResponse(await get(), 200)).items).toEqual([expect.objectContaining({ id: "coach:TRAINING:training", label: "own-team · Spieler / Trainerteam", actions: [] })]);
    fixture({ rights: every(trainerRights), player: every([valid]), trainer: every([allocation("foreign-person")]), training: every([training()]) });
    expect(await privateResponse(await get(), 403)).toEqual({ error: "FORBIDDEN" });
  });
  it("masks an internal failure without leaking private data", async () => {
    state.transaction.mockRejectedValue(new Error("NEVER_DISCLOSE_INTERNAL_DATA"));
    expect(await privateResponse(await get(), 503)).toEqual({ error: "NOT_AVAILABLE" });
  });
  // The former proposal write acceptance is not claimed. The actual current
  // route must reject every previously installed command without reading or
  // mutating a data source, even with forged identity, version or context.
  it.each(["YES", "NO", "MAYBE", "REQUEST", "APPROVED", "REJECTED", "COMMENT", "DONE"])("denies legacy command %s unconditionally", async action => {
    const req = new Request(url, { method: "POST", headers: { "content-type": "application/json", "x-sce-mobile": "1" }, body: JSON.stringify({ action, id: "task:own", tenantId: "foreign", userId: "other", membership: "stale", version: "old" }) });
    const response = await Reflect.apply(POST, undefined, [req]);
    expect(await privateResponse(response, 405)).toEqual({ error: "COMMANDS_NOT_AVAILABLE" });
    expect(state.auth).not.toHaveBeenCalled(); expect(state.transaction).not.toHaveBeenCalled(); expect(state.rights).not.toHaveBeenCalled();
  });
});
