import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  teamSeasonFindFirst: vi.fn(),
  teamSeasonFindMany: vi.fn(),
  personFindFirst: vi.fn(),
  personFindMany: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    teamSeason: {
      findFirst: mocks.teamSeasonFindFirst,
      findMany: mocks.teamSeasonFindMany,
    },
    person: {
      findFirst: mocks.personFindFirst,
      findMany: mocks.personFindMany,
    },
  },
}));

import {
  loadEligibleTargetsByPerson,
  mapTargetDiscoveryToPickerOptions,
  resolvePlayerReleaseTargetTeams,
} from "../player-release-target-discovery";

describe("player-release-target-discovery", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.teamSeasonFindFirst.mockResolvedValue({
      id: "ts-b1",
      seasonId: "season-1",
      team: { category: "JUNIOREN", ageGroup: "B", genderGroup: "JUNIOREN" },
      season: { startDate: new Date("2025-07-01T00:00:00.000Z") },
    });
    mocks.personFindFirst.mockResolvedValue({
      dateOfBirth: new Date("2008-05-01T00:00:00.000Z"),
    });
    mocks.teamSeasonFindMany.mockResolvedValue([
      {
        id: "ts-b1",
        teamId: "team-b1",
        displayName: "Junioren B1",
        shortName: null,
        status: "ACTIVE",
        seasonId: "season-1",
        team: {
          id: "team-b1",
          name: "FC Allschwil Junioren B1",
          shortName: null,
          isActive: true,
          tenantId: "tenant-a",
          category: "JUNIOREN",
          ageGroup: "B",
          genderGroup: "JUNIOREN",
        },
      },
      {
        id: "ts-b2",
        teamId: "team-b2",
        displayName: "Junioren B2",
        shortName: null,
        status: "ACTIVE",
        seasonId: "season-1",
        team: {
          id: "team-b2",
          name: "FC Allschwil Junioren B2",
          shortName: null,
          isActive: true,
          tenantId: "tenant-a",
          category: "JUNIOREN",
          ageGroup: "B",
          genderGroup: "JUNIOREN",
        },
      },
      {
        id: "ts-frauen",
        teamId: "team-frauen",
        displayName: "Frauen 1",
        shortName: null,
        status: "ACTIVE",
        seasonId: "season-1",
        team: {
          id: "team-frauen",
          name: "FC Allschwil Frauen 1",
          shortName: null,
          isActive: true,
          tenantId: "tenant-a",
          category: "FRAUEN",
          ageGroup: "FRAUEN",
          genderGroup: "FRAUEN",
        },
      },
    ]);
  });

  it("uses three tenant-scoped reads for 1000 people and preserves individual eligibility", async () => {
    const ids = Array.from({ length: 1000 }, (_, i) => "p" + i);
    const birth = new Date("2008-05-01T00:00:00.000Z");
    mocks.personFindMany.mockResolvedValueOnce(ids.slice(0, 999).map((id, i) => ({
      id, dateOfBirth: i === 1 ? null : i === 2 ? new Date("1970-01-01") : birth,
    })));
    const scope = { tenantId: "tenant-a", sourceTeamSeasonId: "ts-b1" };
    const result = await loadEligibleTargetsByPerson({ ...scope, personIds: [...ids, "p0"] });
    expect(result.size).toBe(1000);
    expect(mocks.teamSeasonFindFirst).toHaveBeenCalledTimes(1);
    expect(mocks.teamSeasonFindFirst.mock.calls[0]![0].where).toEqual({ id: "ts-b1", team: { tenantId: "tenant-a" } });
    expect(mocks.teamSeasonFindMany).toHaveBeenCalledTimes(1);
    expect(mocks.teamSeasonFindMany.mock.calls[0]![0].where).toEqual({ seasonId: "season-1", team: { tenantId: "tenant-a" } });
    expect(mocks.personFindMany).toHaveBeenCalledTimes(1);
    expect(mocks.personFindMany.mock.calls[0]![0].where).toEqual({ id: { in: ids }, tenantId: "tenant-a" });
    expect(mocks.personFindFirst).not.toHaveBeenCalled();
    for (const id of ["p1", "p2", "p999"]) expect(result.get(id)?.size).toBe(0);
    const single = await resolvePlayerReleaseTargetTeams({ ...scope, personId: "p0" });
    expect([...result.get("p0")!]).toEqual(single.map(row => row.teamSeasonId));
    expect([...result.get("p998")!]).toEqual(["ts-b2"]);
  });

  it("skips empty groups and fails closed for an unavailable source", async () => {
    const scope = { tenantId: "tenant-b", sourceTeamSeasonId: "ts-b1" };
    expect((await loadEligibleTargetsByPerson({ ...scope, personIds: [] })).size).toBe(0);
    expect(mocks.teamSeasonFindFirst).not.toHaveBeenCalled();
    mocks.teamSeasonFindFirst.mockResolvedValueOnce(null);
    const result = await loadEligibleTargetsByPerson({ ...scope, personIds: ["p1"] });
    expect(result.get("p1")?.size).toEqual(0);
    expect(mocks.teamSeasonFindMany).not.toHaveBeenCalled();
    expect(mocks.personFindMany).not.toHaveBeenCalled();
  });

  it("excludes source team and adult category targets for junior player", async () => {
    const rows = await resolvePlayerReleaseTargetTeams({
      tenantId: "tenant-a",
      personId: "person-1",
      sourceTeamSeasonId: "ts-b1",
    });

    const ids = rows.map((row) => row.teamSeasonId);
    expect(ids).toContain("ts-b2");
    expect(ids).not.toContain("ts-b1");
    expect(ids).not.toContain("ts-frauen");
    expect(rows.every((row) => row.eligibilityState === "ELIGIBLE")).toBe(true);
  });

  it("returns plausible junior targets for 2010-born B1 player (SCE-style UAT)", async () => {
    mocks.personFindFirst.mockResolvedValue({
      dateOfBirth: new Date("2010-06-01T00:00:00.000Z"),
    });
    mocks.teamSeasonFindMany.mockResolvedValue([
      {
        id: "ts-b1",
        teamId: "team-b1",
        displayName: "Junioren B1",
        shortName: null,
        status: "ACTIVE",
        seasonId: "season-1",
        team: {
          id: "team-b1",
          name: "FC Allschwil Junioren B1",
          shortName: null,
          isActive: true,
          tenantId: "tenant-a",
          category: "JUNIOREN",
          ageGroup: "B",
          genderGroup: "JUNIOREN",
        },
      },
      {
        id: "ts-b2",
        teamId: "team-b2",
        displayName: "Junioren B2",
        shortName: null,
        status: "ACTIVE",
        seasonId: "season-1",
        team: {
          id: "team-b2",
          name: "FC Allschwil Junioren B2",
          shortName: null,
          isActive: true,
          tenantId: "tenant-a",
          category: "JUNIOREN",
          ageGroup: "B",
          genderGroup: "JUNIOREN",
        },
      },
      {
        id: "ts-c1",
        teamId: "team-c1",
        displayName: "Junioren C1",
        shortName: null,
        status: "ACTIVE",
        seasonId: "season-1",
        team: {
          id: "team-c1",
          name: "FC Allschwil Junioren C1",
          shortName: null,
          isActive: true,
          tenantId: "tenant-a",
          category: "JUNIOREN",
          ageGroup: "C",
          genderGroup: "JUNIOREN",
        },
      },
      {
        id: "ts-inactive",
        teamId: "team-inactive",
        displayName: "Junioren C1 (inaktiv)",
        shortName: null,
        status: "INACTIVE",
        seasonId: "season-1",
        team: {
          id: "team-inactive",
          name: "FC Allschwil Junioren C1",
          shortName: null,
          isActive: true,
          tenantId: "tenant-a",
          category: "JUNIOREN",
          ageGroup: "C",
          genderGroup: "JUNIOREN",
        },
      },
      {
        id: "ts-frauen",
        teamId: "team-frauen",
        displayName: "Frauen 1",
        shortName: null,
        status: "ACTIVE",
        seasonId: "season-1",
        team: {
          id: "team-frauen",
          name: "FC Allschwil Frauen 1",
          shortName: null,
          isActive: true,
          tenantId: "tenant-a",
          category: "FRAUEN",
          ageGroup: "FRAUEN",
          genderGroup: "FRAUEN",
        },
      },
    ]);

    const rows = await resolvePlayerReleaseTargetTeams({
      tenantId: "tenant-a",
      personId: "person-uat-03",
      sourceTeamSeasonId: "ts-b1",
    });

    const ids = rows.map((row) => row.teamSeasonId);
    expect(ids).toContain("ts-c1");
    expect(ids).not.toContain("ts-b1");
    expect(ids).not.toContain("ts-b2");
    expect(ids).not.toContain("ts-inactive");
    expect(ids).not.toContain("ts-frauen");
  });

  it("maps eligible rows to picker options only", () => {
    const options = mapTargetDiscoveryToPickerOptions([
      {
        teamSeasonId: "ts-b2",
        teamId: "team-b2",
        label: "Junioren B2",
        secondaryLabel: "B",
        category: "JUNIOREN",
        ageGroup: "B",
        genderGroup: "JUNIOREN",
        eligibilityState: "ELIGIBLE",
        reasons: ["JUNIOR_BIRTH_YEAR_ELIGIBLE"],
      },
      {
        teamSeasonId: "ts-x",
        teamId: "team-x",
        label: "X",
        secondaryLabel: null,
        category: "FRAUEN",
        ageGroup: null,
        genderGroup: null,
        eligibilityState: "INELIGIBLE",
        reasons: ["CATEGORY_MISMATCH"],
      },
    ]);
    expect(options).toHaveLength(1);
    expect(options[0]?.teamSeasonId).toBe("ts-b2");
  });
});
