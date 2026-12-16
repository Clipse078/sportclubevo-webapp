import { expect, it, vi } from "vitest";
import { trainingSeriesTeamSeasonEligibilityWhere } from "@/lib/training/team-season-eligibility";
import { getWaitingListScopeOptionsForTenant } from "../waiting-list-scope-options";

const mocks = vi.hoisted(() => ({ teams: vi.fn(), orgs: vi.fn(), tenant: vi.fn() }));
vi.mock("@/lib/tenants/require-tenant", () => ({ requireTenant: mocks.tenant }));
vi.mock("@/lib/db/prisma", () => ({
  moduleReadClient: () => ({ teamSeason: { findMany: mocks.teams } }),
  prisma: { orgUnit: { findMany: mocks.orgs } },
}));

it("preserves tenant and season eligibility without reading staff details", async () => {
  mocks.tenant.mockResolvedValue({ id: "club-id" });
  mocks.orgs.mockResolvedValue([]);
  mocks.teams.mockResolvedValue([
    { id: "u12-now", teamId: "u12", team: { name: "U12" }, season: { name: "Current" } },
  ]);
  const options = await getWaitingListScopeOptionsForTenant("club");
  expect(mocks.tenant).toHaveBeenCalledWith("club");
  const query = mocks.teams.mock.calls[0][0];
  expect(query.where).toEqual(trainingSeriesTeamSeasonEligibilityWhere("club-id"));
  expect(query.select).toEqual({
    id: true, teamId: true, team: { select: { name: true } }, season: { select: { name: true } },
  });
  expect(options.teamSeasons).toEqual([
    { id: "u12-now", teamId: "u12", teamName: "U12", seasonName: "Current" },
  ]);
});
