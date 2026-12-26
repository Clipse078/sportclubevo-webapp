import { beforeEach, expect, test, vi } from "vitest";

const f = vi.hoisted(() => ({
  actor: vi.fn(), live: vi.fn(), lookup: vi.fn(), create: vi.fn(), update: vi.fn(),
  readPlan: vi.fn(), tx: vi.fn(),
}));
vi.mock("./roster-access", () => ({ rosterActor: f.actor, liveRosterActor: f.live }));
vi.mock("./roster-source", () => ({ readRosterPlan: f.readPlan }));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { $transaction: f.tx, rosterPlanDraft: { findUnique: f.lookup } },
}));
import { loadRosterDraft, saveRosterDraft } from "./roster-draft";

const scope = { tenantId: "club", fromSeasonId: "s26", toSeasonId: "s27" };
const person = { id: "player", current: ["original"], upcoming: [], blockedGroups: [] };
const team = { id: "new", ageGroup: "C" };
const proposal = { personId: "player", teamSeasonId: "new" };
const plan = { current: { id: "s26" }, upcoming: { id: "s27" }, rows: [person], upcomingTeams: [team], tooLarge: false };
const transaction = { rosterPlanDraft: { create: f.create, updateMany: f.update } };

beforeEach(() => {
  vi.resetAllMocks();
  f.actor.mockResolvedValue("planner");
  f.live.mockResolvedValue("planner");
  f.readPlan.mockResolvedValue(plan);
  f.tx.mockImplementation(callback => callback(transaction));
  f.lookup.mockResolvedValue({ revision: 4, proposals: [proposal] });
  f.update.mockResolvedValue({ count: 1 });
});

test("reads only the planner's draft for the exact tenant and season pair", async () => {
  expect(await loadRosterDraft(scope)).toEqual({ revision: 4, proposals: [proposal] });
  const key = {
    tenantId: "club", ownerId: "planner", fromSeasonId: "s26", toSeasonId: "s27",
  };
  expect(f.lookup).toHaveBeenCalledWith({
    where: { tenantId_ownerId_fromSeasonId_toSeasonId: key },
    select: { revision: true, proposals: true },
  });
  expect(f.actor).toHaveBeenCalledWith("club", true);
  f.actor.mockResolvedValue("other");
  f.lookup.mockResolvedValue(null);
  expect(await loadRosterDraft(scope)).toEqual({ revision: 0, proposals: [] });
  expect(f.lookup.mock.lastCall?.[0].where.tenantId_ownerId_fromSeasonId_toSeasonId.ownerId).toBe("other");
});

test("withholds the private draft after loss of access and preserves the unmigrated comparison fallback", async () => {
  f.actor.mockResolvedValueOnce("planner").mockResolvedValueOnce(null);
  expect(await loadRosterDraft(scope)).toBeNull();
  f.lookup.mockRejectedValue({ code: "P2021" });
  expect(await loadRosterDraft(scope)).toBeNull();
});

test("rejects a forged tenant or a view-only role before the draft lookup or a write", async () => {
  f.actor.mockResolvedValue(null);
  expect(await loadRosterDraft(scope)).toBeNull();
  expect(await saveRosterDraft(scope, 0, [proposal])).toMatchObject({ ok: false });
  expect(f.lookup).not.toHaveBeenCalled();
  expect(f.tx).not.toHaveBeenCalled();
});

test("persists a proposal only in the draft and uses the same roster source restricted to proposed people", async () => {
  expect(await saveRosterDraft(scope, 0, [{ ...proposal, name: "Ignored" } as typeof proposal]))
    .toEqual({ ok: true, revision: 1 });
  expect(f.tx.mock.lastCall?.[1]).toEqual({ isolationLevel: "Serializable" });
  expect(f.readPlan).toHaveBeenCalledWith(transaction, "club", "s26", "s27", ["player"]);
  expect(f.create).toHaveBeenCalledWith({ data: { ...scope, ownerId: "planner", proposals: [proposal] } });
  expect(f.update).not.toHaveBeenCalled();
});

test.each([
  { ...plan, upcoming: { id: "different-season" } },
  { ...plan, rows: [] },
  { ...plan, rows: [{ ...person, current: [] }] },
  { ...plan, rows: [{ ...person, upcoming: ["changed-squad"] }] },
  { ...plan, rows: [{ ...person, blockedGroups: ["C"] }] },
  { ...plan, upcomingTeams: [] },
])("rejects a stale roster or out-of-scope target without persisting a partial selection", async next => {
  f.readPlan.mockResolvedValue(next);
  expect(await saveRosterDraft(scope, 0, [proposal])).toMatchObject({ ok: false });
  expect(f.create).not.toHaveBeenCalled();
  expect(f.update).not.toHaveBeenCalled();
});

test("rechecks live write access after reading the canonical rosters", async () => {
  f.live.mockResolvedValueOnce("planner").mockResolvedValueOnce(null);
  expect(await saveRosterDraft(scope, 0, [proposal])).toMatchObject({ ok: false });
  expect(f.create).not.toHaveBeenCalled();
});

test("clears proposals only for the expected draft revision", async () => {
  expect(await saveRosterDraft(scope, 4, [])).toEqual({ ok: true, revision: 5 });
  expect(f.update).toHaveBeenCalledWith({
    where: { ...scope, ownerId: "planner", revision: 4 },
    data: { proposals: [], revision: { increment: 1 } },
  });
  f.update.mockResolvedValue({ count: 0 });
  expect(await saveRosterDraft(scope, 4, [])).toMatchObject({ ok: false });
  expect(f.create).not.toHaveBeenCalled();
});

test("rejects a concurrent first save and duplicate entries in a single draft", async () => {
  f.create.mockRejectedValue({ code: "P2002" });
  expect(await saveRosterDraft(scope, 0, [proposal])).toMatchObject({ ok: false });
  f.tx.mockClear();
  expect(await saveRosterDraft(scope, 0, [proposal, { ...proposal, teamSeasonId: "two" }]))
    .toMatchObject({ ok: false });
  expect(f.tx).not.toHaveBeenCalled();
});
