import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  sportingData: vi.fn(),
  crest: vi.fn(),
}));
vi.mock("@/lib/teams/team-cockpit-layout", () => ({ requireTeamCockpitAccess: mocks.access }));
vi.mock("@/lib/teams/team-cockpit-sporting-data", () => ({ getTeamCockpitSportingData: mocks.sportingData }));
vi.mock("@/lib/server/request-cache", () => ({ getTenantClubCrestUrlCached: mocks.crest }));

import TeamRanglistePage from "../page";

const params = Promise.resolve({ teamId: "team-a" });

beforeEach(() => {
  vi.resetAllMocks();
  mocks.crest.mockResolvedValue(null);
  mocks.sportingData.mockResolvedValue({ standings: null });
});

function teamSeason(standingsEnabled: boolean, currentSeasonSfvMapping: object | null, tournamentOnly = false) {
  return {
    tenantId: "tenant-a",
    tenant: { name: "Synth Club" },
    team: {
      id: "team-a",
      name: "Team A",
      teamSeasons: [{ id: "season-a", season: { key: "2026-2027" }, standingsEnabled, tournamentOnly }],
      currentTeamSeasonId: "season-a",
      currentSeasonSfvMapping,
    },
  };
}

it("serves an unavailable state to direct links without querying sporting data when disabled", async () => {
  mocks.access.mockResolvedValue(teamSeason(false, { externalTeamId: 2 }));

  const result = await TeamRanglistePage({ params });

  expect(result.props).toMatchObject({ standings: null, hasProviderMapping: false });
  expect(mocks.sportingData).not.toHaveBeenCalled();
  expect(mocks.crest).not.toHaveBeenCalled();
});

it("suppresses a bookmarked league table even when the stored settings and provider would allow one", async () => {
  mocks.access.mockResolvedValue(teamSeason(true, { externalTeamId: 2 }, true));

  const result = await TeamRanglistePage({ params });

  expect(result.props).toMatchObject({ standings: null, hasProviderMapping: false });
  expect(mocks.sportingData).not.toHaveBeenCalled();
});

it("cannot turn missing provider evidence into standings", async () => {
  mocks.access.mockResolvedValue(teamSeason(true, null));

  const result = await TeamRanglistePage({ params });

  expect(result.props).toMatchObject({ standings: null, hasProviderMapping: false });
  expect(mocks.sportingData).not.toHaveBeenCalled();
});

it("passes only the active tenant and selected season to the provider path", async () => {
  mocks.access.mockResolvedValue(teamSeason(true, { externalTeamId: 2 }));

  await TeamRanglistePage({ params });

  expect(mocks.sportingData).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
    tenantId: "tenant-a",
    teamId: "team-a",
    teamSeasonId: "season-a",
    seasonKey: "2026-2027",
  }));
});

it("stops at the existing access guard", async () => {
  mocks.access.mockRejectedValue(new Error("Forbidden"));

  await expect(TeamRanglistePage({ params })).rejects.toThrow("Forbidden");
  expect(mocks.sportingData).not.toHaveBeenCalled();
});
