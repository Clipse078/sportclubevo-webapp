import { beforeEach, expect, test, vi } from "vitest";

const f = vi.hoisted(() => ({
  actor: vi.fn(), seasons: vi.fn(), teams: vi.fn(), members: vi.fn(), team: vi.fn(),
  supportsPrimary: vi.fn(), primaries: vi.fn(),
}));
vi.mock("./roster-access", () => ({ rosterActor: f.actor }));
vi.mock("@/lib/teams/roster-primary", () => ({
  supportsRosterPrimary: f.supportsPrimary, readRosterPrimaries: f.primaries,
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    season: { findMany: f.seasons },
    teamSeason: { findMany: f.teams, findFirst: f.team },
    playerSquadMember: { findMany: f.members },
  },
}));
import { loadOrganisationTeamRoster, loadRosterPlan } from "./roster-source";

const current = { id: "s26", name: "2026/27", startDate: new Date("2026-07-01"), endDate: new Date("2027-06-30"), isActive: true };
const future = { id: "s27", name: "2027/28", startDate: new Date("2027-07-01"), endDate: new Date("2028-06-30"), isActive: false };
const person = { id: "a", firstName: "Alex", lastName: "Test", displayName: null, imageUrl: null, dateOfBirth: new Date("2015-01-01"), isPlayer: true };

beforeEach(() => {
  vi.resetAllMocks();
  f.actor.mockResolvedValue("reader");
  f.supportsPrimary.mockResolvedValue(false);
  f.seasons.mockResolvedValue([current, future]);
  f.teams.mockResolvedValue([
    { id: "now", seasonId: "s26", displayName: "Rot", team: { ageGroup: "Aktive" } },
    { id: "next", seasonId: "s27", displayName: "Blau", team: { ageGroup: "Aktive" } },
  ]);
  f.members.mockResolvedValue([{ teamSeasonId: "now", person }]);
});

test("only reads canonical current and upcoming seasonal roster records and returns no birth dates", async () => {
  const plan = await loadRosterPlan("verein", "s26", "other");
  expect(plan).toMatchObject({ current: { id: "s26" }, upcoming: { id: "s27" }, rows: [{
    id: "a", name: "Alex Test", imageUrl: null, blockedGroups: [], current: ["now"], upcoming: [],
  }] });
  expect(JSON.stringify(plan)).not.toContain("2015");
  expect(f.seasons).toHaveBeenCalledWith(expect.objectContaining({
    where: { teamSeasons: { some: { status: "ACTIVE", team: { tenantId: "verein", isActive: true, tenant: { status: "ACTIVE" } } } } },
  }));
  expect(f.members).toHaveBeenCalledWith(expect.objectContaining({
    where: { teamSeasonId: { in: ["now", "next"] },
      teamSeason: { seasonId: { in: ["s26", "s27"] }, status: "ACTIVE", team: { tenantId: "verein", isActive: true, tenant: { status: "ACTIVE" } } },
      status: { in: ["ACTIVE", "INJURED", "ABSENT"] }, person: { tenantId: "verein", isActive: true } },
  }));
});

test("rejects missing or revoked access and reports excessive roster size without partial totals", async () => {
  f.actor.mockResolvedValueOnce(null);
  expect(await loadRosterPlan("verein")).toBeNull();
  expect(f.seasons).not.toHaveBeenCalled();
  f.actor.mockResolvedValueOnce("reader").mockResolvedValueOnce(null);
  expect(await loadRosterPlan("verein")).toBeNull();
  f.members.mockResolvedValue(Array.from({ length: 4001 }, () => ({ teamSeasonId: "now", person })));
  expect(await loadRosterPlan("verein")).toMatchObject({ tooLarge: true });
});

test("team view restricts the exact scope and keeps coaching and staff roles separate from player rows", async () => {
  f.team.mockResolvedValue({
    id: "now", teamId: "root", displayName: "Rot", season: current,
    playerSquadMembers: [{ person }], trainerTeamMembers: [{ person, roleLabel: "Assistenz" }],
    staffAssignments: [{ person, role: "CARE" }],
  });
  f.actor.mockResolvedValueOnce("reader").mockResolvedValueOnce(null).mockResolvedValueOnce("reader");
  const roster = await loadOrganisationTeamRoster("verein", "s26", "now");
  expect(roster).toMatchObject({
    canAdd: false, players: ["a"], trainers: ["a"],
    people: [{ name: "Alex Test", roles: ["Spieler/in", "Trainerteam · Assistenz", "Staff · Betreuung"] }],
  });
  expect(f.team).toHaveBeenCalledWith(expect.objectContaining({
    where: { status: "ACTIVE", team: { tenantId: "verein", isActive: true, tenant: { status: "ACTIVE" } }, id: "now", seasonId: "s26" },
  }));
  expect(f.team).toHaveBeenCalledTimes(2);
});

test("only offers staff rows without grants in the inline management view", async () => {
  f.team.mockResolvedValueOnce({
    id: "now", teamId: "root", displayName: "Rot", season: current,
    playerSquadMembers: [], trainerTeamMembers: [],
    staffAssignments: [
      { person, role: "CARE", readDocuments: false, recordAttendance: false },
      { person, role: "EQUIPMENT", readDocuments: true, recordAttendance: false },
      { person, role: "ASSISTANT", readDocuments: false, recordAttendance: true },
    ],
  }).mockResolvedValueOnce({ id: "now", season: { isActive: true } });
  const roster = await loadOrganisationTeamRoster("verein", "s26", "now");
  expect(roster).toMatchObject({ canAdd: true, editableStaff: [{ personId: "a", role: "CARE" }] });
});

test("shows a scoped primary or additional marker without disclosing another team's identity", async () => {
  f.team.mockResolvedValue({
    id: "now", teamId: "root", displayName: "Rot", season: current,
    playerSquadMembers: [{ person }], trainerTeamMembers: [], staffAssignments: [],
  });
  f.actor.mockImplementation(async (_tenant, edit) => edit ? null : "reader");
  f.supportsPrimary.mockResolvedValue(true);
  f.primaries.mockResolvedValueOnce([{ personId: "a", teamSeasonId: "other", teamId: "blue", name: "Blau", available: true }]);
  const team = await loadOrganisationTeamRoster("verein", "s26", "now");
  expect(team).toMatchObject({ canAdd: false, primaryAvailable: true, people: [{ id: "a", placement: "additional" }] });
  expect(JSON.stringify(team)).not.toContain("Blau");
  expect(f.primaries).toHaveBeenCalledWith(expect.anything(), { tenantId: "verein", seasonId: "s26" }, ["a"]);
  f.primaries.mockResolvedValueOnce([{ personId: "a", teamSeasonId: "now", teamId: "root", name: "Rot", available: true }]);
  expect(await loadOrganisationTeamRoster("verein", "s26", "now")).toMatchObject({ people: [{ placement: "primary" }] });
});

test("team archive, season rollover or write revocation while loading never exposes edit destinations", async () => {
  const row = { id: "now", teamId: "root", displayName: "Rot", season: current,
    playerSquadMembers: [{ person }], trainerTeamMembers: [], staffAssignments: [] };
  f.team.mockResolvedValueOnce(row).mockResolvedValueOnce(null);
  expect(await loadOrganisationTeamRoster("verein", "s26", "now")).toBeNull();
  f.team.mockResolvedValueOnce(row).mockResolvedValueOnce({ id: "now", season: { isActive: false } });
  expect(await loadOrganisationTeamRoster("verein", "s26", "now")).toMatchObject({ canAdd: false, destinations: [] });
  f.team.mockResolvedValueOnce(row).mockResolvedValueOnce({ id: "now", season: { isActive: true } });
  f.actor.mockResolvedValueOnce("reader").mockResolvedValueOnce("reader").mockResolvedValueOnce("reader").mockResolvedValueOnce(null);
  expect(await loadOrganisationTeamRoster("verein", "s26", "now")).toMatchObject({ canAdd: false, destinations: [] });
});

test("compares only valid primary marks in each scoped season and omits marker details", async () => {
  f.supportsPrimary.mockResolvedValue(true);
  f.teams.mockResolvedValue([
    { id: "now", seasonId: "s26", displayName: "Rot", team: { ageGroup: "Aktive" } },
    { id: "now2", seasonId: "s26", displayName: "Weiss", team: { ageGroup: "Aktive" } },
    { id: "next", seasonId: "s27", displayName: "Blau", team: { ageGroup: "Aktive" } },
  ]);
  f.members.mockResolvedValue(["now", "now2", "next"].map(teamSeasonId => ({ teamSeasonId, person })));
  f.primaries.mockResolvedValueOnce([{ personId: "a", teamSeasonId: "now2", available: true, name: "PRIVATE-MARK" }])
    .mockResolvedValueOnce([{ personId: "a", teamSeasonId: "foreign", available: true, name: "FOREIGN-MARK" }]);
  const plan = await loadRosterPlan("verein");
  expect(plan).toMatchObject({ rows: [{ currentPrimary: "now2", upcomingPrimary: null }] });
  expect(JSON.stringify(plan)).not.toMatch(/PRIVATE-MARK|FOREIGN-MARK|foreign/);
  expect(f.primaries).toHaveBeenCalledWith(expect.anything(), { tenantId: "verein", seasonId: "s26" }, ["a"]);
  expect(f.primaries).toHaveBeenCalledWith(expect.anything(), { tenantId: "verein", seasonId: "s27" }, ["a"]);
});

test("missing legacy schema does not label an inferred primary; ambiguous or retired marks stay unresolved", async () => {
  const legacy = await loadRosterPlan("verein");
  expect(legacy && !legacy.tooLarge && legacy.rows[0]).not.toHaveProperty("currentPrimary");
  expect(f.primaries).not.toHaveBeenCalled();
  f.supportsPrimary.mockResolvedValue(true);
  f.primaries.mockResolvedValueOnce([{ personId: "a", teamSeasonId: "now", available: true }, { personId: "a", teamSeasonId: "now", available: true }])
    .mockResolvedValueOnce([]);
  expect(await loadRosterPlan("verein")).toMatchObject({ rows: [{ currentPrimary: null }] });
  f.primaries.mockResolvedValueOnce([{ personId: "a", teamSeasonId: "now", available: false }]).mockResolvedValueOnce([]);
  expect(await loadRosterPlan("verein")).toMatchObject({ rows: [{ currentPrimary: null }] });
});
