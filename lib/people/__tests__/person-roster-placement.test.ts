import { beforeEach, describe, expect, it, vi } from "vitest";
import { withPersonRosterPlacements } from "../person-roster-placement";
import type { PersonSquadMembership } from "../queries";

const f = vi.hoisted(() => ({ actor: vi.fn(), supports: vi.fn(), primaries: vi.fn(), findMany: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { playerSquadMember: { findMany: f.findMany } } }));
vi.mock("@/lib/org/roster-access", () => ({ rosterActor: f.actor }));
vi.mock("@/lib/teams/roster-primary", () => ({ supportsRosterPrimary: f.supports, readRosterPrimaries: f.primaries }));

const tenant = "fictional-club", person = "fictional-person", season = "fictional-season";
const row = (id: string, teamSeasonId: string, seasonId = season, status = "ACTIVE") => ({
  id, status, teamSeason: { id: teamSeasonId, season: { id: seasonId } },
}) as PersonSquadMembership;
const rows = [row("one", "team-one"), row("two", "team-two"), row("historic", "team-old", "old"), row("inactive", "team-three", season, "INACTIVE")];

beforeEach(() => {
  vi.resetAllMocks();
  f.actor.mockResolvedValue("authorised-reader");
  f.supports.mockResolvedValue(true);
  f.primaries.mockResolvedValue([{ personId: person, teamSeasonId: "team-one", available: true }]);
  f.findMany.mockResolvedValue([{ id: "one", teamSeasonId: "team-one" }, { id: "two", teamSeasonId: "team-two" }]);
});

describe("person roster placements — private current-season projection", () => {
  it("projects the canonical primary and eligible additional rows only", async () => {
    const result = await withPersonRosterPlacements(tenant, person, season, rows);
    expect(result.map(r => r.rosterPlacement)).toEqual(["primary", "additional", undefined, undefined]);
    expect(f.primaries).toHaveBeenCalledWith(expect.anything(), { tenantId: tenant, seasonId: season }, [person]);
    expect(f.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        personId: person, person: { tenantId: tenant, isActive: true, isPlayer: true },
        teamSeason: { seasonId: season, season: { isActive: true }, status: "ACTIVE", team: { tenantId: tenant, isActive: true, tenant: { status: "ACTIVE" } } },
      }),
    }));
    expect(f.actor).toHaveBeenCalledTimes(2);
  });

  it("does not query markers when there is no current roster row", async () => {
    expect(await withPersonRosterPlacements(tenant, person, season, [rows[2]])).toEqual([rows[2]]);
    expect(f.actor).not.toHaveBeenCalled();
    expect(f.supports).not.toHaveBeenCalled();
  });

  it("does not query schema or placements without established roster read (and strips old projections)", async () => {
    f.actor.mockResolvedValue(null);
    const existing = { ...rows[0], rosterPlacement: "primary" as const };
    expect(await withPersonRosterPlacements(tenant, person, season, [existing])).toEqual([rows[0]]);
    expect(f.supports).not.toHaveBeenCalled();
    expect(f.findMany).not.toHaveBeenCalled();
  });

  it("preserves old schema and does not invent secondary teams", async () => {
    f.supports.mockResolvedValue(false);
    expect(await withPersonRosterPlacements(tenant, person, season, rows)).toEqual(rows);
    expect(f.primaries).not.toHaveBeenCalled();
  });

  it.each([
    [[]],
    [[{ personId: "foreign", teamSeasonId: "team-one", available: true }]],
    [[{ personId: person, teamSeasonId: "team-one", available: false }]],
    [[{ personId: person, teamSeasonId: "team-other", available: true }]],
    [[{ personId: person, teamSeasonId: "team-one", available: true }, { personId: person, teamSeasonId: "team-two", available: true }]],
  ])("does not infer placement from a missing or invalid primary %j", async (primary) => {
    f.primaries.mockResolvedValue(primary);
    expect(await withPersonRosterPlacements(tenant, person, season, rows)).toEqual(rows);
  });

  it("drops new projection after authority is revoked during lookup", async () => {
    f.actor.mockResolvedValueOnce("authorised-reader").mockResolvedValueOnce(null);
    expect(await withPersonRosterPlacements(tenant, person, season, rows)).toEqual(rows);
  });

  it("does not label a stale profile that no longer contains the canonical primary", async () => {
    expect(await withPersonRosterPlacements(tenant, person, season, [rows[1]])).toEqual([rows[1]]);
  });
});
