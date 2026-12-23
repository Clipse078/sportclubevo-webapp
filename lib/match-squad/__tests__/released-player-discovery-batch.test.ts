import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  playerRelease: { findMany: vi.fn() },
  participationResponse: { findMany: vi.fn() },
  playerReleaseRequest: { findMany: vi.fn() },
  matchSquadMember: { findMany: vi.fn() },
  teamSeason: { findMany: vi.fn(), findFirst: vi.fn() },
  person: { findMany: vi.fn(), findFirst: vi.fn() },
}));

vi.mock("@/lib/db/prisma", () => ({ prisma: db }));

import { discoverReleasedPlayersForTargetActivity } from "../player-release-discovery-service";
import { loadReleaseEligibilityById, resolvePlayerReleaseTargetTeams } from "../player-release-target-discovery";
import { loadPersonActivityConflictHints } from "../person-activity-conflict-hints";

const input = {
  tenantId: "tenant-a", targetTeamSeasonId: "target", targetEventId: "game",
  targetEventType: "MATCH" as const, timezone: "Europe/Zurich",
  targetActivityStartAt: new Date("2025-09-01T12:00Z"), targetEndAt: null,
};
function team(id: string, category = "JUNIOREN", seasonId = "s1") {
  return {
    id, teamId: "team" + id, displayName: id, shortName: null, status: "ACTIVE",
    seasonId, season: { startDate: new Date("2025-07-01T00:00Z") },
    team: {
      id: "team" + id, name: id, shortName: null, isActive: true,
      tenantId: input.tenantId, category, genderGroup: "JUNIOREN", ageGroup: "B",
    },
  };
}
const teams = [team("source"), team("target"), team("adult", "AKTIVE"), team("old", "JUNIOREN", "s0")];
const people = Array.from({ length: 1000 }, (_, i) => ({
  id: "p" + i, dateOfBirth: i === 2 ? null : new Date("2008-05-01T00:00Z"),
}));
const releases = people.map(({ id }, i) => ({
  id: "r" + i, personId: id, sourceTeamSeasonId: "source", sourceTeamSeason: teams[0],
  targetTeamSeasonId: "target", person: { id, firstName: "Test", lastName: id, displayName: id },
  status: "ACTIVE", scope: "PERIOD", reason: "SPIELPRAXIS", maxMinutes: null,
  validFrom: new Date("2020-01-01Z"), validUntil: new Date("2099-01-01Z"),
}));
function selection(personId: string, startAt: string) {
  return { personId, matchSquad: {
    teamSeason: teams[0], event: { title: "Cup", startAt: new Date(startAt), endAt: null },
  } };
}

describe("release discovery read budget", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.playerRelease.findMany.mockResolvedValue(releases);
    db.teamSeason.findMany.mockResolvedValue(teams);
    db.person.findMany.mockResolvedValue(people);
    db.participationResponse.findMany.mockResolvedValue([{ personId: "p3", status: "NO" }]);
    db.playerReleaseRequest.findMany.mockResolvedValue([{
      id: "req", personId: "p4", playerReleaseId: "r4", status: "PENDING", updatedAt: new Date(),
    }]);
    db.matchSquadMember.findMany.mockResolvedValue([
      selection("p0", "2025-09-01T13:29Z"), selection("p1", "2025-09-01T13:30Z"),
    ]);
  });

  it("uses six scoped reads for 1,000 players without sharing conflicts or request state", async () => {
    const items = await discoverReleasedPlayersForTargetActivity(input);
    expect(items).toHaveLength(1000);
    for (const table of Object.values(db)) expect(table.findMany).toHaveBeenCalledTimes(1);
    expect(db.person.findFirst).not.toHaveBeenCalled();
    expect(db.teamSeason.findFirst).not.toHaveBeenCalled();
    for (const table of [db.playerRelease, db.participationResponse, db.playerReleaseRequest, db.person]) {
      expect(table.findMany.mock.calls[0][0].where.tenantId).toBe(input.tenantId);
    }
    expect(db.teamSeason.findMany.mock.calls[0][0].where).toEqual({
      team: { tenantId: input.tenantId }, id: { in: ["source", "target"] },
    });
    expect(db.matchSquadMember.findMany.mock.calls[0][0].where).toMatchObject({
      personId: { in: people.map(p => p.id) },
      matchSquad: { tenantId: input.tenantId, eventId: { not: "game" }, event: { status: { not: "CANCELLED" } } },
    });
    const byId = new Map(items.map(row => [row.personId, row] as const));
    expect(byId.get("p0")).toMatchObject({ hasHardConflict: true, canRequest: false });
    expect(byId.get("p1")).toMatchObject({ hasHardConflict: false, conflictHints: [{ level: "INFO" }] });
    expect(byId.get("p2")).toMatchObject({ eligibilityState: "UNKNOWN", conflictHints: [] });
    expect(byId.get("p3")).toMatchObject({ availabilityBlocksRequest: true, canRequest: false });
    expect(byId.get("p4")).toMatchObject({ request: { status: "PENDING" }, canRequest: false });
    expect(byId.get("p999")).toMatchObject({ eligibilityState: "ELIGIBLE", canRequest: true, request: null });
  });

  it("matches individual discovery for distinct sources, missing dates, seasons and records", async () => {
    const rows = ["source", "adult", "source", "old", "missing", "target", "source"].map((sourceTeamSeasonId, i) => ({
      id: "case" + i, sourceTeamSeasonId, personId: i === 2 ? "p2" : i === 6 ? "missing" : "p1",
    }));
    const states = await loadReleaseEligibilityById({ ...input, releases: rows });
    for (const row of rows) {
      const source = teams.find(team => team.id === row.sourceTeamSeasonId);
      db.teamSeason.findFirst.mockResolvedValue(source ?? null);
      db.teamSeason.findMany.mockResolvedValue(teams.filter(team => team.seasonId === source?.seasonId));
      db.person.findFirst.mockResolvedValue(people.find(p => p.id === row.personId) ?? null);
      const options = await resolvePlayerReleaseTargetTeams({
        ...row, tenantId: input.tenantId, includeUnknown: true, includeIneligible: true,
      });
      expect(states.get(row.id)).toBe(options.find(o => o.teamSeasonId === "target")?.eligibilityState ?? "UNKNOWN");
    }
    expect(new Set(states.values())).toEqual(new Set(["ELIGIBLE", "INELIGIBLE", "UNKNOWN"]));
  });

  it("keeps single-person hints isolated and skips secondary reads when nothing applies", async () => {
    db.playerRelease.findMany.mockResolvedValue([]);
    expect(await discoverReleasedPlayersForTargetActivity(input)).toEqual([]);
    for (const table of Object.values(db)) {
      if (table !== db.playerRelease) expect(table.findMany).not.toHaveBeenCalled();
    }
    const hints = await loadPersonActivityConflictHints({
      ...input, personId: "p0", targetStartAt: input.targetActivityStartAt,
    });
    expect(hints.map(h => h.code)).toEqual(["OVERLAPPING_ACTIVITY"]);
  });
});
