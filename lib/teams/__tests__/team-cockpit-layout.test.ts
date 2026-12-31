/**
 * @vitest-environment node
 */

import { describe, it, expect, vi, beforeEach } from "vitest";

const mocks = vi.hoisted(() => ({
  requireAnyPermission: vi.fn(),
  hasPermission: vi.fn(),
  getTeamDetailData: vi.fn(),
  getActiveTenant: vi.fn(),
  notFound: vi.fn(() => {
    throw new Error("NOT_FOUND");
  }),
}));

vi.mock("@/lib/permissions/require-any-permission", () => ({
  requireAnyPermission: mocks.requireAnyPermission,
}));
vi.mock("@/lib/permissions/has-permission", () => ({
  hasPermission: mocks.hasPermission,
}));
vi.mock("@/lib/teams/queries", () => ({
  getTeamDetailData: mocks.getTeamDetailData,
}));
vi.mock("@/lib/tenants/active-tenant", () => ({
  getActiveTenant: mocks.getActiveTenant,
}));
vi.mock("next/navigation", () => ({
  notFound: mocks.notFound,
}));

import { requireTeamCockpitAccess } from "@/lib/teams/team-cockpit-layout";

const TENANT_ID = "tenant-a";
const TEAM_ID = "team-1";

const TEAM_FIXTURE = {
  id: TEAM_ID,
  name: "FC Test",
  displayName: "FC Test",
};

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireAnyPermission.mockResolvedValue({ user: { id: "user-1" } });
  mocks.hasPermission.mockReturnValue(true);
  mocks.getActiveTenant.mockResolvedValue({ id: TENANT_ID, key: "tenant-a" });
  mocks.getTeamDetailData.mockResolvedValue(TEAM_FIXTURE);
});

describe("TEAM-COCKPIT-PREMIUM-01D — requireTeamCockpitAccess", () => {
  it("scopes team lookup to the active tenant", async () => {
    await requireTeamCockpitAccess(TEAM_ID);

    expect(mocks.getTeamDetailData).toHaveBeenCalledWith(TENANT_ID, TEAM_ID);
  });

  it("returns notFound when team is outside tenant", async () => {
    mocks.getTeamDetailData.mockResolvedValue(null);

    await expect(requireTeamCockpitAccess(TEAM_ID)).rejects.toThrow("NOT_FOUND");
  });

  it("returns notFound when tenant is missing", async () => {
    mocks.getActiveTenant.mockResolvedValue(null);

    await expect(requireTeamCockpitAccess(TEAM_ID)).rejects.toThrow("NOT_FOUND");
  });

  it("requires teams view/manage/delete permission boundary", async () => {
    await requireTeamCockpitAccess(TEAM_ID);

    expect(mocks.requireAnyPermission).toHaveBeenCalled();
  });

  it.each([
    ["teams.view", true], ["teams.manage", true], ["teams.delete", false],
  ] as const)("checks attendance visibility separately for %s", async (key, visible) => {
    mocks.getTeamDetailData.mockResolvedValue({
      ...TEAM_FIXTURE, isActive: true, teamSeasons: [], currentSeasonPublication: { seasonStatus: "ACTIVE" },
    });
    mocks.hasPermission.mockImplementation((_session, permission) => permission === key);
    expect((await requireTeamCockpitAccess(TEAM_ID)).canViewAttendance).toBe(visible);
  });

  it("derives manage/delete flags from session permissions", async () => {
    mocks.hasPermission.mockImplementation((_session, permission) => {
      return permission === "teams.manage";
    });

    const access = await requireTeamCockpitAccess(TEAM_ID);

    expect(access.canManage).toBe(true);
    expect(access.canDelete).toBe(false);
  });
});

describe("cockpit roster privacy", () => {
  it.each(["teams.view", "teams.delete", "people.manage", "teams.manage"])(
    "only exposes internal notes with team management rights (%s)", async permission => {
      const teamSeasons = ["current", "prior"].map(id => ({
        id,
        playerSquadMembers: [{ id: "player", remarks: "private player", showInMatchPlan: true }],
        trainerTeamMembers: [{ id: "coach", roleLabel: "Trainer", remarks: "private coach" }],
      }));
      mocks.getTeamDetailData.mockResolvedValue({ ...TEAM_FIXTURE, teamSeasons });
      mocks.hasPermission.mockImplementation((_session, key) => key === permission ||
        (permission === "people.manage" && key === "teams.view"));
      const { team } = await requireTeamCockpitAccess(TEAM_ID);
      const manager = permission === "teams.manage";
      expect(team.teamSeasons).toHaveLength(2);
      for (const season of team.teamSeasons) {
        expect(season.trainerTeamMembers[0]).toMatchObject({
          id: "coach", roleLabel: "Trainer", remarks: manager ? "private coach" : null,
        });
        expect(season.playerSquadMembers[0]).toMatchObject({
          remarks: manager ? "private player" : null, showInMatchPlan: manager,
        });
      }
      expect(teamSeasons[0].trainerTeamMembers[0].remarks).toBe("private coach");
    },
  );
});
