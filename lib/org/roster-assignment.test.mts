import { beforeEach, expect, test, vi } from "vitest";

const f = vi.hoisted(() => {
  const people = [
    { id: "p1", firstName: "Alex", lastName: "Test", displayName: null, imageUrl: null, dateOfBirth: new Date("2016-01-01") },
    { id: "p2", firstName: "Kim", lastName: "Test", displayName: null, imageUrl: null, dateOfBirth: new Date("2016-01-01") },
  ];
  const team = { id: "team-season", teamId: "team", team: { ageGroup: "Aktive" }, season: { startDate: new Date("2026-07-01") } };
  return {
    actor: vi.fn(), live: vi.fn(), addPlayer: vi.fn(), addTrainer: vi.fn(), addStaff: vi.fn(), refresh: vi.fn(),
    people, team, supportsPrimary: vi.fn(), primaries: vi.fn(), assignPrimary: vi.fn(),
    tx: {
      teamSeason: { findFirst: vi.fn() }, person: { findMany: vi.fn() },
      playerSquadMember: { findMany: vi.fn() }, trainerTeamMember: { findMany: vi.fn() },
      teamStaffAssignment: { findMany: vi.fn(), findUnique: vi.fn() },
      auditLog: { create: vi.fn() },
    },
    transaction: vi.fn(),
  };
});
vi.mock("@/lib/db/prisma", () => ({ prisma: { ...f.tx, $transaction: f.transaction } }));
vi.mock("./roster-access", () => ({ rosterActor: f.actor, liveRosterActor: f.live }));
vi.mock("@/lib/teams/roster-membership-service", () => ({ addPlayerToTeamSeason: f.addPlayer, addTrainerToTeamSeason: f.addTrainer }));
vi.mock("@/lib/teams/staff-service", () => ({ changeStaff: f.addStaff }));
vi.mock("@/lib/teams/roster-primary", () => ({
  supportsRosterPrimary: f.supportsPrimary, readRosterPrimaries: f.primaries, assignRosterPrimary: f.assignPrimary,
}));
vi.mock("next/cache", () => ({ revalidatePath: f.refresh }));

import { previewRosterAssignment, saveRosterAssignment, searchRosterPeople } from "./roster-assignment";
const scope = { tenantId: "verein", seasonId: "s26", teamSeasonId: "team-season" };
const ids = ["p1", "p2"];

beforeEach(() => {
  vi.resetAllMocks();
  f.actor.mockResolvedValue("editor");
  f.live.mockResolvedValue("editor");
  f.supportsPrimary.mockResolvedValue(false);
  f.primaries.mockResolvedValue([]);
  f.tx.teamSeason.findFirst.mockResolvedValue(f.team);
  f.tx.person.findMany.mockResolvedValue(f.people);
  f.tx.playerSquadMember.findMany.mockResolvedValue([]);
  f.tx.trainerTeamMember.findMany.mockResolvedValue([]);
  f.tx.teamStaffAssignment.findMany.mockResolvedValue([]);
  f.tx.teamStaffAssignment.findUnique.mockResolvedValue({ id: "staff-new" });
  f.addStaff.mockResolvedValue(200);
  f.addPlayer.mockImplementation(async ({ personId }) => ({ ok: true, outcome: "CREATED", squadMember: { id: "member:" + personId } }));
  f.addTrainer.mockImplementation(async ({ personId }) => ({ ok: true, outcome: "CREATED", trainerMember: { id: "trainer:" + personId } }));
  f.transaction.mockImplementation(async run => run(f.tx));
});

test("search and preview disclose only scoped identities and do not book a roster change", async () => {
  const results = await searchRosterPeople(scope, "player", "Test");
  expect(results).toEqual([{ id: "p1", name: "Alex Test", imageUrl: null }, { id: "p2", name: "Kim Test", imageUrl: null }]);
  expect(f.tx.person.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ tenantId: "verein", isActive: true, isPlayer: true, playerSquadMembers: expect.anything() }),
  }));
  f.tx.playerSquadMember.findMany.mockResolvedValue([{
    id: "old-person-team", personId: "p1", teamSeasonId: "other-team", updatedAt: new Date("2026-12-26"),
    teamSeason: { displayName: "Testverein Blau" },
  }]);
  const preview = await previewRosterAssignment(scope, "player", ids);
  expect(preview?.rows[0]).toEqual({ id: "p1", name: "Alex Test", imageUrl: null, otherTeams: ["Testverein Blau"], conflict: undefined });
  expect(f.tx.playerSquadMember.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ teamSeason: { seasonId: "s26", status: "ACTIVE", team: { tenantId: "verein", isActive: true, tenant: { status: "ACTIVE" } } } }),
  }));
  expect(f.transaction).not.toHaveBeenCalled();
  expect(f.addPlayer).not.toHaveBeenCalled();
});

test("junior eligibility limits candidates before pagination and keeps birth dates private", async () => {
  f.tx.teamSeason.findFirst.mockResolvedValue({ ...f.team, team: { ageGroup: "E" } });
  const results = await searchRosterPeople(scope, "player", "Alex Test");
  const query = f.tx.person.findMany.mock.lastCall?.[0];
  expect(query.take).toBe(12);
  expect(query.where.AND[0].OR[0].dateOfBirth).toMatchObject({ gte: expect.any(Date), lt: expect.any(Date) });
  expect(JSON.stringify(results)).not.toContain("dateOfBirth");
});

test("confirmed batch reuses the canonical service in one serializable transaction and audits each private addition", async () => {
  const preview = (await previewRosterAssignment(scope, "trainer", ids))!;
  expect(await saveRosterAssignment(scope, "trainer", ids, preview.revision, true)).toEqual({ ok: true, count: 2 });
  expect(f.transaction).toHaveBeenCalledWith(expect.any(Function), { isolationLevel: "Serializable" });
  expect(f.live).toHaveBeenCalledWith(f.tx, "verein", "editor", true);
  expect(f.addTrainer.mock.calls).toEqual(ids.map(personId => [{
    tenantId: "verein", teamId: "team", teamSeasonId: "team-season", personId, isWebsiteVisible: false,
  }, f.tx]));
  expect(f.addPlayer).not.toHaveBeenCalled();
  expect(f.tx.auditLog.create).toHaveBeenCalledTimes(2);
  expect(f.refresh).toHaveBeenCalledWith("/dashboard/org-units");
});

test("confirmation, stale preview, lost authority, and competing writes fail closed", async () => {
  const preview = (await previewRosterAssignment(scope, "player", ids))!;
  expect((await saveRosterAssignment(scope, "player", ["p1", "p1"], preview.revision, true)).ok).toBe(false);
  expect((await saveRosterAssignment(scope, "player", ids, preview.revision, false)).ok).toBe(false);
  expect(f.transaction).not.toHaveBeenCalled();
  expect((await saveRosterAssignment(scope, "player", ids, "0".repeat(64), true)).ok).toBe(false);
  f.live.mockResolvedValueOnce(null);
  expect((await saveRosterAssignment(scope, "player", ids, preview.revision, true)).ok).toBe(false);
  expect(f.addPlayer).not.toHaveBeenCalled();
  f.transaction.mockRejectedValueOnce(Object.assign(new Error("synthetic collision"), { code: "P2034" }));
  expect((await saveRosterAssignment(scope, "player", ids, preview.revision, true)).ok).toBe(false);
  f.actor.mockResolvedValue(null);
  expect(await searchRosterPeople(scope, "player", "Test")).toEqual([]);
  expect(await previewRosterAssignment(scope, "player", ids)).toBeNull();
  expect(f.tx.auditLog.create).not.toHaveBeenCalled();
  expect(f.refresh).not.toHaveBeenCalled();
});

test("a duplicate discovered after the first insert aborts the whole batch", async () => {
  const preview = (await previewRosterAssignment(scope, "player", ids))!;
  f.addPlayer.mockResolvedValueOnce({ ok: true, outcome: "CREATED", squadMember: { id: "one" } })
    .mockResolvedValueOnce({ ok: true, outcome: "ALREADY_ACTIVE", squadMember: { id: "second" } });
  const commit = vi.fn();
  f.transaction.mockImplementation(async run => {
    const result = await run(f.tx);
    commit(result);
    return result;
  });
  expect((await saveRosterAssignment(scope, "player", ids, preview.revision, true)).ok).toBe(false);
  expect(f.addPlayer).toHaveBeenCalledTimes(2);
  expect(f.tx.auditLog.create).toHaveBeenCalledTimes(1);
  expect(commit).not.toHaveBeenCalled();
  expect(f.refresh).not.toHaveBeenCalled();
});

test("adds canonical staff labels with both access flags off and independent audit", async () => {
  f.tx.person.findMany.mockResolvedValue([f.people[0]]);
  const preview = (await previewRosterAssignment(scope, "CARE", ["p1"]))!;
  expect(await saveRosterAssignment(scope, "CARE", ["p1"], preview.revision, true)).toEqual({ ok: true, count: 1 });
  expect(f.addStaff).toHaveBeenCalledWith({
    tenantId: "verein", teamId: "team", teamSeasonId: "team-season",
  }, "editor", {
    action: "create", personId: "p1", role: "CARE", readDocuments: false, recordAttendance: false,
  }, f.tx);
  expect(f.addPlayer).not.toHaveBeenCalled();
  expect(f.addTrainer).not.toHaveBeenCalled();
  expect(f.tx.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({
    entityType: "TeamStaffAssignment", entityId: "staff-new", action: "CREATE",
  }) });
});

test("previews and audits a batch main-team change while keeping the old roster assignments", async () => {
  const main = { personId: "p1", teamSeasonId: "older-season-team", teamId: "old", name: "Blau", available: true };
  f.supportsPrimary.mockResolvedValue(true);
  f.primaries.mockResolvedValue([main]);
  const preview = await previewRosterAssignment(scope, "player", ids, "primary");
  expect(preview).toMatchObject({ effectiveOn: expect.stringMatching(/^\d\d\.\d\d\.\d{4}$/), rows: [{ primaryTeam: { name: "Blau" } }, { id: "p2" }] });
  expect(preview?.rows[0]?.primaryTeam).toEqual({ name: "Blau" });
  expect(f.addPlayer).not.toHaveBeenCalled();
  expect((await saveRosterAssignment(scope, "player", ids, preview!.revision, true, "additional")).ok).toBe(false);
  f.primaries.mockResolvedValueOnce([{ ...main, teamSeasonId: "changed" }]);
  expect((await saveRosterAssignment(scope, "player", ids, preview!.revision, true, "primary")).ok).toBe(false);
  expect(await saveRosterAssignment(scope, "player", ids, preview!.revision, true, "primary")).toEqual({ ok: true, count: 2 });
  expect(f.assignPrimary).toHaveBeenNthCalledWith(1, f.tx, { ...scope, personId: "p1" });
  expect(f.assignPrimary).toHaveBeenNthCalledWith(2, f.tx, { ...scope, personId: "p2" });
  expect(f.tx.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({
    metadataJson: expect.objectContaining({ placement: "primary", previousPrimary: "older-season-team" }),
  }) });
  expect(f.refresh).toHaveBeenCalledWith("/dashboard/teams/old", "layout");
});

test("blocks additional teams without a main team, wrong roles and an absent migration", async () => {
  expect(await previewRosterAssignment(scope, "player", ids, "primary")).toBeNull();
  f.supportsPrimary.mockResolvedValue(true);
  expect(await previewRosterAssignment(scope, "trainer", ids, "primary")).toBeNull();
  const preview = await previewRosterAssignment(scope, "player", ids, "additional");
  expect(preview?.rows[0]?.conflict).toBe("Zuerst ein aktives Hauptteam festlegen");
  expect((await saveRosterAssignment(scope, "player", ids, preview!.revision, true, "additional")).ok).toBe(false);
  expect(f.assignPrimary).not.toHaveBeenCalled();
  expect(f.addPlayer).not.toHaveBeenCalled();
});

test("adds an additional team while preserving the active primary designation", async () => {
  f.supportsPrimary.mockResolvedValue(true);
  f.tx.person.findMany.mockResolvedValue([f.people[0]]);
  f.primaries.mockResolvedValue([{ personId: "p1", teamSeasonId: "main-season", teamId: "main", name: "Blau", available: true }]);
  const preview = (await previewRosterAssignment(scope, "player", ["p1"], "additional"))!;
  expect(preview.rows).toMatchObject([{ primaryTeam: { name: "Blau" }, conflict: undefined }]);
  expect(await saveRosterAssignment(scope, "player", ["p1"], preview.revision, true, "additional")).toEqual({ ok: true, count: 1 });
  expect(f.addPlayer).toHaveBeenCalledWith({
    tenantId: "verein", teamId: "team", teamSeasonId: "team-season", personId: "p1", isWebsiteVisible: false,
  }, f.tx);
  expect(f.assignPrimary).not.toHaveBeenCalled();
});

test("rejects wildcard searches, invalid scope and a season that changes during preview", async () => {
  expect(await searchRosterPeople(scope, "player", "%%")).toEqual([]);
  expect(await searchRosterPeople({ ...scope, tenantId: "" }, "player", "Test")).toEqual([]);
  expect(f.tx.person.findMany).not.toHaveBeenCalled();
  f.tx.teamSeason.findFirst.mockResolvedValueOnce(f.team).mockResolvedValueOnce(null);
  expect(await searchRosterPeople(scope, "player", "Test")).toEqual([]);
  f.tx.teamSeason.findFirst.mockResolvedValueOnce(f.team).mockResolvedValueOnce(null);
  expect(await previewRosterAssignment(scope, "player", ids)).toBeNull();
  expect(f.addPlayer).not.toHaveBeenCalled();
});
test("confirmation is bound to the actual team context and previewed identities", async () => {
  const preview = (await previewRosterAssignment(scope, "player", ids))!;
  f.tx.teamSeason.findFirst.mockResolvedValueOnce({ ...f.team, season: { startDate: new Date("2026-06-01") } });
  expect((await saveRosterAssignment(scope, "player", ids, preview.revision, true)).ok).toBe(false);
  f.tx.person.findMany.mockResolvedValueOnce([{ ...f.people[0], firstName: "Changed" }, f.people[1]]);
  expect((await saveRosterAssignment(scope, "player", ids, preview.revision, true)).ok).toBe(false);
  expect(f.addPlayer).not.toHaveBeenCalled();
});

test("assignment preview cannot be reused by a different actor or after a team-label change", async () => {
  const preview = (await previewRosterAssignment(scope, "player", ids))!;
  f.actor.mockResolvedValueOnce("other-editor");
  expect((await saveRosterAssignment(scope, "player", ids, preview.revision, true)).ok).toBe(false);
  f.tx.teamSeason.findFirst.mockResolvedValueOnce({ ...f.team, displayName: "Neuer Name" });
  expect((await saveRosterAssignment(scope, "player", ids, preview.revision, true)).ok).toBe(false);
  expect(f.addPlayer).not.toHaveBeenCalled();
});
