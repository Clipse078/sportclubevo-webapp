import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadTrainingComposerCreateSurfaceProps as training } from "@/lib/training/composer/load-training-composer-create-surface-props.server";
import { loadMatchComposerCreateSurfaceProps as match } from "@/lib/matchcenter/composer/load-match-composer-create-surface-props.server";
import { loadTournamentComposerCreateSurfaceProps as tournament } from "@/lib/tournaments/composer/load-tournament-composer-create-surface-props.server";

const mock = vi.hoisted(() => ({
  writable: vi.fn(), teams: vi.fn(), seasons: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { teamSeason: { findMany: mock.seasons }, team: { findMany: mock.teams }, season: { findMany: async () => [] } },
}));
vi.mock("@/lib/planning/planning-authorization-policy", () => ({
  createPlanningAuthorizationPolicy: () => ({ getWritableTeamIds: mock.writable }),
}));
vi.mock("@/lib/facilities/queries", () => ({ getFacilitiesForTenant: async () => [] }));
vi.mock("@/lib/operational/tenant-operational-duration-policy-service", () => ({
  getTenantOperationalDurationPolicy: async () => ({
    TRAINING: { durationMinutes: 90 }, TOURNAMENT: { durationMinutes: 180 },
  }),
}));
vi.mock("@/lib/training/composer/load-effective-governance-server", () => ({
  loadTrainingEffectiveGovernanceForSession: async () => null,
}));
vi.mock("@/lib/matchcenter/composer/load-effective-governance-server", () => ({
  loadMatchEffectiveGovernanceForSession: async () => null,
}));
vi.mock("@/lib/tournaments/composer/load-effective-governance-server", () => ({
  loadTournamentEffectiveGovernanceForSession: async () => null,
}));

const actor = { tenantId: "club", userId: "coach" };
const input = { ...actor, tenantClubName: "Test", tenantLogoUrl: null, timeZone: "Europe/Zurich" };
const teams = ["one", "two"].map(id => ({
  id, name: id, shortName: null, alternativeName: null, ageGroup: null, genderGroup: null,
}));
const choices = {
  training: async () => (await training(input)).teamSeasons.map(row => row.teamId),
  match: async () => (await match(input)).teamOptions.map(row => row.id),
  tournament: async () => (await tournament(input)).teamOptions.map(row => row.id),
};

beforeEach(() => {
  vi.clearAllMocks();
  mock.seasons.mockImplementation(async ({ where }) =>
    teams.filter(row => where.teamId.in.includes(row.id)).map(row => ({
      id: "season-" + row.id, teamId: row.id, team: row, season: { name: "Current" },
    })),
  );
  mock.teams.mockImplementation(async ({ where }) =>
    teams.filter(row => !where.id || where.id.in.includes(row.id)),
  );
});

describe.each(Object.entries(choices))("%s team selector", (domain, load) => {
  it("keeps empty write scope empty", async () => {
    mock.writable.mockResolvedValue([]);
    expect(await load()).toEqual([]);
    expect(mock.writable).toHaveBeenCalledWith(actor, domain);
    expect(mock.teams).not.toHaveBeenCalled();
    expect(mock.seasons).not.toHaveBeenCalled();
  });
  it.each([["one"], ["one", "two"]].map(ids => ({ ids })))("uses exactly the permitted IDs %#", async ({ ids }) => {
    mock.writable.mockResolvedValue(ids);
    expect(await load()).toEqual(ids);
    expect(mock.writable).toHaveBeenCalledWith(actor, domain);
    if (domain === "training") {
      expect(mock.seasons).toHaveBeenCalledWith(expect.objectContaining({
        where: {
          team: { tenantId: "club", isActive: true }, teamId: { in: ids },
          season: { isActive: true }, NOT: { status: "ARCHIVED" },
        },
      }));
      expect(mock.seasons.mock.calls[0][0].select).not.toHaveProperty("trainerTeamMembers");
    } else {
      expect(mock.teams).toHaveBeenCalledWith(expect.objectContaining({
        where: { tenantId: "club", id: { in: ids }, isActive: true },
      }));
    }
  });
});
