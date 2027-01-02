import { loadSceActivityCreateSurfaceBundle as bundle } from "@/lib/sce/activity-create/load-activity-create-surface-bundle.server";
import { createComposerSharedReads } from "@/lib/sce/activity-create/composer-shared-reads.server";
import { loadClubEventComposerCreateSurfaceProps as event } from "@/lib/club-events/composer/load-club-event-composer-create-surface-props.server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadTrainingComposerCreateSurfaceProps as training } from "@/lib/training/composer/load-training-composer-create-surface-props.server";
import { loadMatchComposerCreateSurfaceProps as match } from "@/lib/matchcenter/composer/load-match-composer-create-surface-props.server";
import { loadTournamentComposerCreateSurfaceProps as tournament } from "@/lib/tournaments/composer/load-tournament-composer-create-surface-props.server";

const mock = vi.hoisted(() => ({
  writable: vi.fn(), teams: vi.fn(), seasons: vi.fn(), facilities: vi.fn(), durations: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { teamSeason: { findMany: mock.seasons }, team: { findMany: mock.teams }, season: { findMany: async () => [] } },
}));
vi.mock("@/lib/planning/planning-authorization-policy", async importOriginal => ({
  ...await importOriginal<typeof import("@/lib/planning/planning-authorization-policy")>(),
  createPlanningAuthorizationPolicy: () => ({ getWritableTeamIds: mock.writable }),
}));
vi.mock("@/lib/facilities/queries", () => ({ getFacilitiesForTenant: mock.facilities }));
vi.mock("@/lib/operational/tenant-operational-duration-policy-service", () => ({
  getTenantOperationalDurationPolicy: mock.durations,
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

vi.mock("@/lib/club-events/composer/load-effective-governance-server", () => ({
  loadClubEventEffectiveGovernanceForSession: async () => null,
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
  mock.facilities.mockReset().mockResolvedValue([]);
  mock.durations.mockReset().mockResolvedValue({
    TRAINING: { durationMinutes: 90 }, TOURNAMENT: { durationMinutes: 180 },
  });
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

const all = { training: true, match: true, tournament: true, veranstaltung: true };
const none = { training: false, match: false, tournament: false, veranstaltung: false };

function facilityRows(club: string, version = "v1") {
  const id = club + "-" + version;
  return [{
    id, name: id, type: "OUTDOOR", status: "ACTIVE",
    resources: [
      { id: id + "-pitch", name: "Pitch", type: "FULL_PITCH", status: "ACTIVE", code: "P1" },
      { id: id + "-room", name: "Room", type: "DRESSING_ROOM", status: "ACTIVE", code: "R1" },
      { id: id + "-other", name: "Other", type: "OTHER", status: "ACTIVE", code: "O1" },
      { id: id + "-archived", name: "Former", type: "FULL_PITCH", status: "ARCHIVED", code: "P0" },
    ],
  }];
}

describe("composer bundle shares scoped reads", () => {
  it("returns identical authorised standalone options with one facilities and duration read", async () => {
    mock.writable.mockResolvedValue(["one"]);
    mock.facilities.mockImplementation(async tenant => facilityRows(tenant));
    const [trainingComposer, matchComposer, tournamentComposer, clubEventComposer] =
      await Promise.all([training(input), match(input), tournament(input), event(input)]);
    expect(mock.facilities).toHaveBeenCalledTimes(4);
    expect(mock.durations).toHaveBeenCalledTimes(2);
    mock.facilities.mockClear();
    mock.durations.mockClear();
    mock.writable.mockClear();
    expect(await bundle({ ...input, permissions: all })).toEqual({
      trainingComposer, matchComposer, tournamentComposer, clubEventComposer,
    });
    expect(mock.facilities).toHaveBeenCalledExactlyOnceWith("club");
    expect(mock.durations).toHaveBeenCalledExactlyOnceWith("club");
    expect(mock.writable.mock.calls).toEqual([
      [actor, "training"], [actor, "match"], [actor, "tournament"],
    ]);
    expect(trainingComposer.pitchHallFacilityGroups[0].resources.map(r => r.code)).toEqual(["P1"]);
    expect(clubEventComposer.otherFacilityGroups[0].resources.map(r => r.code)).toEqual(["O1"]);
  });

  it("does no read for a denied bundle and does not load denied composers", async () => {
    expect(await bundle({ ...input, permissions: none })).toEqual({
      trainingComposer: null, matchComposer: null, tournamentComposer: null, clubEventComposer: null,
    });
    expect(mock.facilities).not.toHaveBeenCalled();
    expect(mock.durations).not.toHaveBeenCalled();
    expect(mock.writable).not.toHaveBeenCalled();
    const result = await bundle({ ...input, permissions: { ...none, veranstaltung: true } });
    expect(result.clubEventComposer).not.toBeNull();
    expect(result.trainingComposer).toBeNull();
    expect(result.matchComposer).toBeNull();
    expect(result.tournamentComposer).toBeNull();
    expect(mock.durations).not.toHaveBeenCalled();
    expect(mock.facilities).toHaveBeenCalledExactlyOnceWith("club");
  });

  it("isolates parallel tenants and refreshes data in the next bundle", async () => {
    mock.writable.mockResolvedValue([]);
    mock.facilities.mockImplementation(async tenant => facilityRows(tenant));
    const [a,b] = await Promise.all([
      bundle({ ...input, permissions: all }),
      bundle({ ...input, userId: "other-coach", tenantId: "other-club", permissions: all }),
    ]);
    expect(mock.facilities).toHaveBeenCalledTimes(2);
    expect(a.matchComposer?.pitchHallFacilityGroups[0].facilityId).toBe("club-v1");
    expect(b.matchComposer?.pitchHallFacilityGroups[0].facilityId).toBe("other-club-v1");
    expect(a.trainingComposer?.teamSeasons).toEqual([]);
    expect(b.matchComposer?.teamOptions).toEqual([]);
    mock.facilities.mockImplementation(async tenant => facilityRows(tenant, "v2"));
    const next = await bundle({ ...input, permissions: all });
    expect(next.matchComposer?.pitchHallFacilityGroups[0].facilityId).toBe("club-v2");
    expect(mock.facilities).toHaveBeenCalledTimes(3);
  });

  it("rejects the wrong tenant before lookup and does not persist rejected reads", async () => {
    const shared = createComposerSharedReads("club");
    expect(() => shared.facilities("other")).toThrow("tenant mismatch");
    expect(() => shared.durations("other")).toThrow("tenant mismatch");
    expect(mock.facilities).not.toHaveBeenCalled();
    expect(mock.durations).not.toHaveBeenCalled();
    mock.facilities.mockRejectedValueOnce(new Error("synthetic unavailable"));
    await expect(bundle({ ...input, permissions: all })).rejects.toThrow("synthetic unavailable");
    mock.facilities.mockResolvedValue(facilityRows("club"));
    mock.writable.mockResolvedValue([]);
    expect((await bundle({ ...input, permissions: all })).matchComposer).not.toBeNull();
    expect(mock.facilities).toHaveBeenCalledTimes(2);
  });
});


it("starts event picker rows without waiting for unrelated facility reads", async () => {
  let finish!: (rows: ReturnType<typeof facilityRows>) => void;
  mock.facilities.mockImplementation(() => new Promise(resolve => { finish = resolve; }));
  mock.writable.mockResolvedValue(["one"]);
  const result = match(input);
  try {
    await vi.waitFor(() => expect(mock.teams).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      where: { tenantId: "club", id: { in: ["one"] }, isActive: true },
    })));
  } finally {
    finish(facilityRows("club"));
    await result;
  }
});
