// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  access: vi.fn(),
  crest: vi.fn(),
  fetchMatches: vi.fn(),
  redirect: vi.fn(),
  sfvConfig: vi.fn(),
}));
vi.mock("@/lib/teams/team-cockpit-layout", () => ({ requireTeamCockpitAccess: mocks.access }));
vi.mock("@/lib/server/request-cache", () => ({ getTenantClubCrestUrlCached: mocks.crest }));
vi.mock("@/lib/teams/team-cockpit-sporting-data", () => ({ getTeamCockpitSportingData: mocks.fetchMatches }));
vi.mock("@/lib/integrations/sfv/tenant-config-service", () => ({ getSpieldetailsDesignatedTeamIdForTenant: mocks.sfvConfig }));
vi.mock("next/navigation", () => ({ redirect: mocks.redirect }));
vi.mock("@/components/admin/teams/results/TeamResultsView", () => ({ default: () => null }));
vi.mock("@/components/admin/teams/upcoming-matches/TeamUpcomingMatchesView", () => ({ default: () => null }));

import TeamSpielePage from "../spiele/page";
import TeamResultatePage from "../resultate/page";

const params = Promise.resolve({ teamId: "junioren" });
const redirectPath = "/dashboard/teams/junioren/programm";

beforeEach(() => {
  vi.resetAllMocks();
  mocks.access.mockResolvedValue({
    tenantId: "tenant-a",
    tenant: {},
    team: {
      id: "junioren", currentTeamSeasonId: "season-a",
      teamSeasons: [{ id: "season-a", tournamentOnly: true }],
    },
  });
  mocks.redirect.mockImplementation((target: string) => { throw new Error(target); });
});

it.each([TeamSpielePage, TeamResultatePage])("redirects a match-only bookmark to the team programme", async (page) => {
  await expect(page({ params })).rejects.toThrow(redirectPath);
  expect(mocks.access).toHaveBeenCalledExactlyOnceWith("junioren");
  expect(mocks.redirect).toHaveBeenCalledExactlyOnceWith(redirectPath);
  expect(mocks.crest).not.toHaveBeenCalled();
  expect(mocks.fetchMatches).not.toHaveBeenCalled();
  expect(mocks.sfvConfig).not.toHaveBeenCalled();
});

it("leaves unauthorised callers at the original access gate", async () => {
  mocks.access.mockRejectedValueOnce(new Error("Forbidden"));

  await expect(TeamSpielePage({ params })).rejects.toThrow("Forbidden");

  expect(mocks.redirect).not.toHaveBeenCalled();
  expect(mocks.fetchMatches).not.toHaveBeenCalled();
});
