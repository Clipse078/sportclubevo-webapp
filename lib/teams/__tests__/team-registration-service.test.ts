/**
 * Tests for lib/teams/team-registration-service.ts
 *
 * Covers registerTeamSeason() — the canonical Team registration orchestration.
 *
 * Test matrix:
 *   - Authentication/permission errors (handled at API layer, not tested here)
 *   - Domain validation: Season, OrgUnit, Team identity
 *   - Creation paths: new Team, reuse existing Team
 *   - Slug uniqueness: cross-tenant allowed, same-tenant conflict rejected
 *   - Duplicate TeamSeason rejection
 *   - Federation mapping: valid, conflict, absent
 *   - Visibility defaults and explicit values
 *   - Transaction atomicity (mocked)
 */

import { describe, it, expect, beforeEach, vi } from "vitest";
import { ParticipationType } from "@prisma/client";
import type { RegisterTeamInput } from "../team-registration-service";

// ── Mock Prisma ────────────────────────────────────────────────────────────────

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    season: { findUnique: vi.fn(), findFirst: vi.fn() },
    orgUnit: { findMany: vi.fn() },
    competition: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      count: vi.fn(),
    },
    team: {
      findMany: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    teamSeason: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    teamSeasonOrgUnit: { createMany: vi.fn() },
    teamSeasonCompetition: { create: vi.fn() },
    teamExternalMapping: {
      findUnique: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

import { prisma } from "@/lib/db/prisma";
import {
  bulkRegisterExistingTeamsForSeason,
  getBulkRolloverCandidateTeams,
  registerTeamSeason,
} from "../team-registration-service";

// ── Fixtures ───────────────────────────────────────────────────────────────────

const TENANT_A = "tenant-a-id";
const TENANT_B = "tenant-b-id";
const SEASON_ID = "season-2025-id";
const TEAM_ID = "team-01-id";
const TEAM_SEASON_ID = "team-season-01-id";
const ORG_UNIT_ID_1 = "org-unit-01-id";
const ORG_UNIT_ID_2 = "org-unit-02-id";

const baseInput: RegisterTeamInput = {
  tenantId: TENANT_A,
  seasonId: SEASON_ID,
  orgUnitIds: [ORG_UNIT_ID_1],
  team: { name: "Frauen 1" },
  // TEAM-CREATE-02: participationType is now required
  participationType: ParticipationType.TRAINING,
  websiteVisible: true,
  infoboardVisible: true,
};

describe("bulk rollover visibility and scope", () => {
  it("fetches candidate teams and their prior source in a single bounded team projection", async () => {
    const targetStart = new Date("2025-07-01");
    vi.mocked(prisma.season.findUnique).mockResolvedValue({ startDate: targetStart } as never);
    vi.mocked(prisma.season.findFirst).mockResolvedValue({ id: "prior" } as never);
    vi.mocked(prisma.team.findMany).mockResolvedValue([{
      id: TEAM_ID,
      name: "Junioren",
      slug: "junioren",
      teamSeasons: [{
        season: { id: "prior", name: "2024/25" },
        orgUnits: [{ orgUnitId: ORG_UNIT_ID_1, isPrimary: false }],
        tournamentOnly: true,
        standingsEnabled: false,
      }],
    }] as never);

    expect(await getBulkRolloverCandidateTeams(TENANT_A, SEASON_ID)).toEqual([{
      id: TEAM_ID, name: "Junioren", slug: "junioren",
      hasOrgUnitHistory: true, sourceSeasonName: "2024/25", hasImmediateActiveSource: true, needsPrimaryReview: true,
      sportOffer: { tournamentOnly: true, standingsEnabled: false },
      sourceRevision: expect.stringMatching(/^[a-f0-9]{64}$/), sourceUnits:[{name:"",isPrimary:false}],
    }]);
    expect(prisma.team.findMany).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      where: { tenantId: TENANT_A, isActive: true, teamSeasons: { none: { seasonId: SEASON_ID } } },
      select: expect.objectContaining({
        teamSeasons: expect.objectContaining({
          take: 1,
          where: { status: "ACTIVE", season: { startDate: { lt: targetStart } } },
          select: expect.objectContaining({
            orgUnits: expect.objectContaining({ where: { tenantId: TENANT_A, orgUnit: { status: "ACTIVE", tenantId: TENANT_A } } }),
          }),
        }),
      }),
    }));
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("excludes older active sources and missing history from default selection", async () => {
    const targetStart = new Date("2027-07-01");
    vi.mocked(prisma.season.findUnique).mockResolvedValue({ startDate: targetStart } as never);
    vi.mocked(prisma.season.findFirst).mockResolvedValue({ id: "prior" } as never);
    vi.mocked(prisma.team.findMany).mockResolvedValue([
      { id: TEAM_ID, name: "Older", slug: "older", teamSeasons: [{
        season: { id: "older", name: "2025/26" }, orgUnits: [], tournamentOnly: false, standingsEnabled: false,
      }] },
      { id: "unassigned", name: "None", slug: "none", teamSeasons: [] },
    ] as never);
    expect(await getBulkRolloverCandidateTeams(TENANT_A, SEASON_ID)).toMatchObject([
      { sourceSeasonName: "2025/26", hasImmediateActiveSource: false },
      { sourceSeasonName: null, hasImmediateActiveSource: false },
    ]);
    expect(prisma.season.findFirst).toHaveBeenCalledWith({
      where: { endDate: { lt: targetStart } },
      orderBy: [{ startDate: "desc" }, { isActive: "desc" }, { id: "asc" }],
      select: { id: true },
    });
  });

  it("registers a new private season through the canonical transaction without changing the team identity", async () => {
    const create = vi.fn().mockResolvedValue({ id: TEAM_SEASON_ID });
    const createMany = vi.fn();
    vi.mocked(prisma.team.findUnique).mockResolvedValue({
      id: TEAM_ID, tenantId: TENANT_A, name: "Junioren", isActive: true,
      teamSeasons: [{ orgUnits: [{ orgUnitId: ORG_UNIT_ID_1, isPrimary: true }] }],
    } as never);
    vi.mocked(prisma.$transaction).mockImplementation(async (write) => {
      if (typeof write !== "function") throw new Error("Expected a registration transaction.");
      return write({
        season:{findUnique:prisma.season.findUnique},team:{findUnique:prisma.team.findUnique},
        teamSeason: { findUnique: vi.fn().mockResolvedValue(null), create },
        teamSeasonOrgUnit: { createMany },
      } as never);
    });

    const result = await bulkRegisterExistingTeamsForSeason({
      tenantId: TENANT_A, seasonId: SEASON_ID, teamIds: [TEAM_ID, TEAM_ID],
    });

    expect(result.createdCount).toBe(1);
    expect(create).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      data: expect.objectContaining({
        teamId: TEAM_ID, seasonId: SEASON_ID, websiteVisible: false, infoboardVisible: false,
      }),
    }));
    expect(createMany).toHaveBeenCalledExactlyOnceWith({
      data: [expect.objectContaining({ orgUnitId: ORG_UNIT_ID_1, tenantId: TENANT_A, isPrimary: true })],
    });
  });

  it("rejects reviewed source changes before a transaction and rechecks again inside the serializable write", async()=>{
    const stable={id:TEAM_ID,tenantId:TENANT_A,name:"Junioren",slug:"junioren",isActive:true,teamSeasons:[{
      id:"source",season:{name:"2024/25"},orgUnits:[{orgUnitId:ORG_UNIT_ID_1,isPrimary:true,orgUnit:{name:"Junioren"}}],
      tournamentOnly:false,standingsEnabled:true
    }]};
    vi.mocked(prisma.team.findMany).mockResolvedValue([stable] as never);
    const [candidate]=await getBulkRolloverCandidateTeams(TENANT_A,SEASON_ID);
    expect(candidate.sourceUnits).toEqual([{name:"Junioren",isPrimary:true}]);
    vi.mocked(prisma.team.findUnique).mockResolvedValue({...stable,name:"Geändert"} as never);
    const input={tenantId:TENANT_A,seasonId:SEASON_ID,teamIds:[TEAM_ID],sourceRevisions:{[TEAM_ID]:candidate.sourceRevision}};
    expect(await bulkRegisterExistingTeamsForSeason(input)).toMatchObject({createdCount:0,rejectedCount:1});
    expect(prisma.$transaction).not.toHaveBeenCalled();
    vi.mocked(prisma.team.findUnique).mockResolvedValue(stable as never);
    const create=vi.fn();
    vi.mocked(prisma.$transaction).mockImplementation(async write=>{
      if(typeof write!=="function") throw new Error("transaction");
      return write({season:{findUnique:prisma.season.findUnique},team:{findUnique:vi.fn().mockResolvedValue({...stable,isActive:false})},
        teamSeason:{findUnique:vi.fn().mockResolvedValue(null),create}} as never);
    });
    expect(await bulkRegisterExistingTeamsForSeason(input)).toMatchObject({createdCount:0,rejectedCount:1});
    expect(create).not.toHaveBeenCalled();
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function),{isolationLevel:"Serializable"});
  });

  it("keeps an out-of-scope team indistinguishable from an absent team", async () => {
    vi.mocked(prisma.team.findUnique).mockResolvedValue(null as never);
    const result = await bulkRegisterExistingTeamsForSeason({
      tenantId: TENANT_A, seasonId: SEASON_ID, teamIds: ["unavailable-team"],
    });

    expect(prisma.team.findUnique).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      where: { id: "unavailable-team", tenantId: TENANT_A },
    }));
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(result.outcomes).toEqual([{
      teamId: "unavailable-team",
      teamName: "unavailable-team",
      status: "REJECTED_NOT_FOUND",
      message: "Team nicht gefunden.",
    }]);
  });
});

// ── Setup ──────────────────────────────────────────────────────────────────────

beforeEach(() => {
  vi.clearAllMocks();

  vi.mocked(prisma.season.findUnique).mockResolvedValue({
    id: SEASON_ID,
    name: "2025/26",
    key: "2025/26",
    startDate: new Date("2025-07-01"),
    endDate: new Date("2026-06-30"),
    isActive: true,
  } as never);

  vi.mocked(prisma.orgUnit.findMany).mockResolvedValue([
    {
      id: ORG_UNIT_ID_1,
      tenantId: TENANT_A,
      status: "ACTIVE",
      name: "Frauen",
    },
  ] as never);

  vi.mocked(prisma.teamExternalMapping.findUnique).mockResolvedValue(
    null as never,
  );

  // TEAM-CREATE-02: competition mocks (no competitions by default)
  vi.mocked(prisma.competition.findFirst).mockResolvedValue(null as never);
  vi.mocked(prisma.competition.findUnique).mockResolvedValue(null as never);
  vi.mocked(prisma.competition.count).mockResolvedValue(0 as never);

  // Default transaction: simulate full flow
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  vi.mocked(prisma.$transaction).mockImplementation(async (fn: any) => {
    const tx = {
      team: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: TEAM_ID }),
      },
      teamSeason: {
        findUnique: vi.fn().mockResolvedValue(null),
        create: vi.fn().mockResolvedValue({ id: TEAM_SEASON_ID }),
      },
      teamSeasonOrgUnit: {
        createMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
      teamSeasonCompetition: {
        create: vi.fn().mockResolvedValue({ id: "tsc-01" }),
      },
      teamExternalMapping: {
        findUnique: vi.fn().mockResolvedValue(null),
        update: vi.fn().mockResolvedValue({}),
        create: vi.fn().mockResolvedValue({}),
      },
    };
    return fn(tx);
  });
});

// ── Success: new Team identity ─────────────────────────────────────────────────

describe("registerTeamSeason — new Team identity", () => {
  it("creates a new Team and TeamSeason with one OrgUnit", async () => {
    const result = await registerTeamSeason(baseInput);

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.createdTeamIdentity).toBe(true);
      expect(result.teamId).toBe(TEAM_ID);
      expect(result.teamSeasonId).toBe(TEAM_SEASON_ID);
      expect(result.slug).toBe("frauen-1");
    }
  });

  it("accepts multiple OrgUnits", async () => {
    vi.mocked(prisma.orgUnit.findMany).mockResolvedValue([
      { id: ORG_UNIT_ID_1, tenantId: TENANT_A, status: "ACTIVE", name: "Frauen" },
      { id: ORG_UNIT_ID_2, tenantId: TENANT_A, status: "ACTIVE", name: "Junioren" },
    ] as never);

    const result = await registerTeamSeason({
      ...baseInput,
      orgUnitIds: [ORG_UNIT_ID_1, ORG_UNIT_ID_2],
    });

    expect(result.ok).toBe(true);
  });

  it("uses custom slug when provided", async () => {
    const result = await registerTeamSeason({
      ...baseInput,
      team: { name: "Frauen 1", slug: "f1-custom" },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.slug).toBe("f1-custom");
    }
  });

  it("stores websiteVisible and infoboardVisible", async () => {
    const result = await registerTeamSeason({
      ...baseInput,
      websiteVisible: false,
      infoboardVisible: false,
    });

    expect(result.ok).toBe(true);
  });

  it("handles websiteVisible true and infoboardVisible false", async () => {
    const result = await registerTeamSeason({
      ...baseInput,
      websiteVisible: true,
      infoboardVisible: false,
    });

    expect(result.ok).toBe(true);
  });
});

// ── TEAM-IDENTITY-01 — canonical Team.shortName / Team.alternativeName ────────

describe("registerTeamSeason — TEAM-IDENTITY-01 canonical naming on new Team", () => {
  function captureTeamCreateData() {
    const teamCreateSpy = vi.fn().mockResolvedValue({ id: TEAM_ID });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.$transaction).mockImplementation(async (fn: any) => {
      const tx = {
        team: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: teamCreateSpy,
        },
        teamSeason: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ id: TEAM_SEASON_ID }),
        },
        teamSeasonOrgUnit: { createMany: vi.fn().mockResolvedValue({ count: 1 }) },
        teamSeasonCompetition: { create: vi.fn().mockResolvedValue({ id: "tsc-01" }) },
        teamExternalMapping: {
          findUnique: vi.fn().mockResolvedValue(null),
          update: vi.fn().mockResolvedValue({}),
          create: vi.fn().mockResolvedValue({}),
        },
      };
      return fn(tx);
    });
    return teamCreateSpy;
  }

  it("new Team identity mirrors explicit private season visibility without modifying another team", async () => {
    const teamCreateSpy = captureTeamCreateData();
    await registerTeamSeason({ ...baseInput, websiteVisible: false, infoboardVisible: false });
    expect(teamCreateSpy).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ websiteVisible: false, infoboardVisible: false }),
    }));
  });

  it("shortName optional: persists Team.shortName when provided", async () => {
    const teamCreateSpy = captureTeamCreateData();

    await registerTeamSeason({
      ...baseInput,
      team: { name: "Junioren B2", shortName: "B2" },
    });

    expect(teamCreateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ shortName: "B2" }) }),
    );
  });

  it("shortName optional: Team.shortName stays null when omitted (no guessed data)", async () => {
    const teamCreateSpy = captureTeamCreateData();

    await registerTeamSeason({ ...baseInput, team: { name: "Junioren B2" } });

    expect(teamCreateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ shortName: null }) }),
    );
  });

  it("alternativeName optional: persists Team.alternativeName when provided", async () => {
    const teamCreateSpy = captureTeamCreateData();

    await registerTeamSeason({
      ...baseInput,
      team: { name: "Junioren B2", alternativeName: "FC Allschwil Junioren B2" },
    });

    expect(teamCreateSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ alternativeName: "FC Allschwil Junioren B2" }),
      }),
    );
  });

  it("alternativeName optional: Team.alternativeName stays null when omitted (no guessed data)", async () => {
    const teamCreateSpy = captureTeamCreateData();

    await registerTeamSeason({ ...baseInput, team: { name: "Junioren B2" } });

    expect(teamCreateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ alternativeName: null }) }),
    );
  });

  it("manual team works: Team.name (long name) is always persisted", async () => {
    const teamCreateSpy = captureTeamCreateData();

    await registerTeamSeason({ ...baseInput, team: { name: "Trainingsgruppe Aktive" } });

    expect(teamCreateSpy).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ name: "Trainingsgruppe Aktive" }) }),
    );
  });

  it("never derives Team.shortName/alternativeName from Team.name (no string-parsing guess)", async () => {
    const teamCreateSpy = captureTeamCreateData();

    await registerTeamSeason({
      ...baseInput,
      team: { name: "FC Allschwil Junioren B2" },
    });

    const createArgs = teamCreateSpy.mock.calls[0][0];
    expect(createArgs.data.shortName).toBeNull();
    expect(createArgs.data.alternativeName).toBeNull();
  });
});

// ── Success: existing Team reuse ───────────────────────────────────────────────

describe("registerTeamSeason — existing Team reuse", () => {
  beforeEach(() => {
    vi.mocked(prisma.team.findUnique).mockResolvedValue({
      id: TEAM_ID,
      tenantId: TENANT_A,
    } as never);

    // Transaction mock for existing team path
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.$transaction).mockImplementation(async (fn: any) => {
      const tx = {
        teamSeason: {
          findUnique: vi.fn().mockResolvedValue(null), // no existing season
          create: vi.fn().mockResolvedValue({ id: TEAM_SEASON_ID }),
        },
        teamSeasonOrgUnit: {
          createMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        teamSeasonCompetition: {
          create: vi.fn().mockResolvedValue({ id: "tsc-01" }),
        },
        teamExternalMapping: {
          findUnique: vi.fn().mockResolvedValue(null),
          update: vi.fn().mockResolvedValue({}),
          create: vi.fn().mockResolvedValue({}),
        },
      };
      return fn(tx);
    });
  });

  it("reuses an existing Team identity (createdTeamIdentity = false)", async () => {
    const result = await registerTeamSeason({
      ...baseInput,
      existingTeamId: TEAM_ID,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.createdTeamIdentity).toBe(false);
      expect(result.teamId).toBe(TEAM_ID);
    }
  });
});

// ── Validation: Season ─────────────────────────────────────────────────────────

describe("registerTeamSeason — Season validation", () => {
  it("rejects missing Season", async () => {
    vi.mocked(prisma.season.findUnique).mockResolvedValue(null as never);

    const result = await registerTeamSeason(baseInput);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("SEASON_NOT_FOUND");
    }
  });
});

// ── Validation: OrgUnit ────────────────────────────────────────────────────────

describe("registerTeamSeason — OrgUnit validation", () => {
  it("rejects missing OrgUnit IDs", async () => {
    const result = await registerTeamSeason({
      ...baseInput,
      orgUnitIds: [],
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("ORG_UNIT_REQUIRED");
    }
  });

  it("rejects OrgUnit not found in DB", async () => {
    vi.mocked(prisma.orgUnit.findMany).mockResolvedValue([] as never);

    const result = await registerTeamSeason(baseInput);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("ORG_UNIT_NOT_FOUND");
    }
  });

  it("rejects cross-tenant OrgUnit", async () => {
    vi.mocked(prisma.orgUnit.findMany).mockResolvedValue([
      {
        id: ORG_UNIT_ID_1,
        tenantId: TENANT_B, // wrong tenant
        status: "ACTIVE",
        name: "Fremd",
      },
    ] as never);

    const result = await registerTeamSeason(baseInput);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("ORG_UNIT_TENANT_MISMATCH");
    }
  });

  it("SEASON-01-C3: allowEmptyOrgUnits permits empty orgUnitIds, creating the TeamSeason with zero TeamSeasonOrgUnit rows", async () => {
    vi.mocked(prisma.team.findUnique).mockResolvedValue({
      id: TEAM_ID,
      tenantId: TENANT_A,
    } as never);

    let capturedOrgUnitData: unknown = "not-called";
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.$transaction).mockImplementation(async (fn: any) => {
      const tx = {
        teamSeason: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ id: TEAM_SEASON_ID }),
        },
        teamSeasonOrgUnit: {
          createMany: vi.fn().mockImplementation((args: { data: unknown }) => {
            capturedOrgUnitData = args.data;
            return Promise.resolve({ count: 0 });
          }),
        },
        teamSeasonCompetition: { create: vi.fn().mockResolvedValue({ id: "tsc-01" }) },
        teamExternalMapping: {
          findUnique: vi.fn().mockResolvedValue(null),
          update: vi.fn(),
          create: vi.fn(),
        },
      };
      return fn(tx);
    });

    const result = await registerTeamSeason({
      ...baseInput,
      orgUnitIds: [],
      allowEmptyOrgUnits: true,
      existingTeamId: TEAM_ID,
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.teamSeasonId).toBe(TEAM_SEASON_ID);
    }
    expect(capturedOrgUnitData).toEqual([]);
  });

  it("SEASON-01-C3: allowEmptyOrgUnits does NOT weaken validation when an OrgUnit IS supplied — cross-tenant still rejected", async () => {
    vi.mocked(prisma.orgUnit.findMany).mockResolvedValue([
      { id: ORG_UNIT_ID_1, tenantId: TENANT_B, status: "ACTIVE", name: "Fremd" },
    ] as never);

    const result = await registerTeamSeason({
      ...baseInput,
      allowEmptyOrgUnits: true,
      orgUnitIds: [ORG_UNIT_ID_1],
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("ORG_UNIT_TENANT_MISMATCH");
    }
  });

  it("SEASON-01-C3: allowEmptyOrgUnits does NOT weaken validation when an OrgUnit IS supplied — archived still rejected", async () => {
    vi.mocked(prisma.orgUnit.findMany).mockResolvedValue([
      { id: ORG_UNIT_ID_1, tenantId: TENANT_A, status: "ARCHIVED", name: "Archiviert" },
    ] as never);

    const result = await registerTeamSeason({
      ...baseInput,
      allowEmptyOrgUnits: true,
      orgUnitIds: [ORG_UNIT_ID_1],
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("ORG_UNIT_NOT_ACTIVE");
    }
  });

  it("rejects archived OrgUnit", async () => {
    vi.mocked(prisma.orgUnit.findMany).mockResolvedValue([
      {
        id: ORG_UNIT_ID_1,
        tenantId: TENANT_A,
        status: "ARCHIVED",
        name: "Archiviert",
      },
    ] as never);

    const result = await registerTeamSeason(baseInput);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("ORG_UNIT_NOT_ACTIVE");
    }
  });

  it("rejects inactive OrgUnit", async () => {
    vi.mocked(prisma.orgUnit.findMany).mockResolvedValue([
      {
        id: ORG_UNIT_ID_1,
        tenantId: TENANT_A,
        status: "INACTIVE",
        name: "Inaktiv",
      },
    ] as never);

    const result = await registerTeamSeason(baseInput);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("ORG_UNIT_NOT_ACTIVE");
    }
  });
});

// ── Validation: existing Team ──────────────────────────────────────────────────

describe("registerTeamSeason — existing Team validation", () => {
  it("rejects existingTeamId that does not exist", async () => {
    vi.mocked(prisma.team.findUnique).mockResolvedValue(null as never);

    const result = await registerTeamSeason({
      ...baseInput,
      existingTeamId: "nonexistent-id",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("TEAM_NOT_FOUND");
    }
  });

  it("rejects existingTeamId from another tenant", async () => {
    vi.mocked(prisma.team.findUnique).mockResolvedValue({
      id: "other-team",
      tenantId: TENANT_B,
    } as never);

    const result = await registerTeamSeason({
      ...baseInput,
      existingTeamId: "other-team",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("TEAM_TENANT_MISMATCH");
    }
  });
});

// ── Validation: duplicate TeamSeason ──────────────────────────────────────────

describe("registerTeamSeason — duplicate TeamSeason", () => {
  it("rejects duplicate TeamSeason for reused Team", async () => {
    vi.mocked(prisma.team.findUnique).mockResolvedValue({
      id: TEAM_ID,
      tenantId: TENANT_A,
    } as never);

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.$transaction).mockImplementation(async (fn: any) => {
      const tx = {
        teamSeason: {
          findUnique: vi
            .fn()
            .mockResolvedValue({ id: "existing-ts-id" }), // already exists
          create: vi.fn(),
        },
        teamSeasonOrgUnit: { createMany: vi.fn() },
        teamSeasonCompetition: { create: vi.fn() },
        teamExternalMapping: {
          findUnique: vi.fn().mockResolvedValue(null),
          update: vi.fn(),
          create: vi.fn(),
        },
      };
      return fn(tx);
    });

    const result = await registerTeamSeason({
      ...baseInput,
      existingTeamId: TEAM_ID,
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("TEAM_SEASON_ALREADY_EXISTS");
    }
  });

  it("rejects duplicate slug within the same tenant for a new Team", async () => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.$transaction).mockImplementation(async (fn: any) => {
      const tx = {
        team: {
          findUnique: vi.fn().mockResolvedValue({ id: "other-team" }), // slug conflict
          create: vi.fn(),
        },
        teamSeason: { findUnique: vi.fn(), create: vi.fn() },
        teamSeasonOrgUnit: { createMany: vi.fn() },
        teamSeasonCompetition: { create: vi.fn() },
        teamExternalMapping: {
          findUnique: vi.fn().mockResolvedValue(null),
          update: vi.fn(),
          create: vi.fn(),
        },
      };
      return fn(tx);
    });

    const result = await registerTeamSeason(baseInput);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("SLUG_CONFLICT");
    }
  });
});

// ── Federation mapping ─────────────────────────────────────────────────────────

describe("registerTeamSeason — federation mapping", () => {
  it("manual Team without federation mapping succeeds", async () => {
    const result = await registerTeamSeason({
      ...baseInput,
      federationMapping: null,
    });

    expect(result.ok).toBe(true);
  });

  it("valid federation mapping succeeds (no existing row — create path)", async () => {
    const result = await registerTeamSeason({
      ...baseInput,
      federationMapping: {
        provider: "SFV",
        externalTeamId: 12345,
        externalSeasonId: 67,
        providerTeamName: "FC Test Frauen 1. Liga",
        providerLeagueName: "SFV Frauen 1. Liga",
      },
    });

    expect(result.ok).toBe(true);
  });

  it("valid federation mapping succeeds (existing unclaimed row — update path)", async () => {
    // Simulate existing unmapped row (teamSeasonId = null)
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.$transaction).mockImplementation(async (fn: any) => {
      const tx = {
        team: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ id: TEAM_ID }),
        },
        teamSeason: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ id: TEAM_SEASON_ID }),
        },
        teamSeasonOrgUnit: {
          createMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        teamSeasonCompetition: {
          create: vi.fn().mockResolvedValue({ id: "tsc-01" }),
        },
        teamExternalMapping: {
          findUnique: vi.fn().mockResolvedValue({
            id: "existing-unclaimed-mapping",
            teamSeasonId: null, // unclaimed
          }),
          update: vi.fn().mockResolvedValue({}),
          create: vi.fn(),
        },
      };
      return fn(tx);
    });

    const result = await registerTeamSeason({
      ...baseInput,
      federationMapping: {
        provider: "SFV",
        externalTeamId: 12345,
        externalSeasonId: 67,
      },
    });

    expect(result.ok).toBe(true);
  });

  it("rejects duplicate federation mapping (already linked to a TeamSeason)", async () => {
    // The authoritative check is inside the transaction.
    // Override the default $transaction mock so the federation findUnique
    // returns an already-claimed mapping.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.$transaction).mockImplementation(async (fn: any) => {
      const tx = {
        team: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ id: TEAM_ID }),
        },
        teamSeason: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ id: TEAM_SEASON_ID }),
        },
        teamSeasonOrgUnit: {
          createMany: vi.fn().mockResolvedValue({ count: 1 }),
        },
        teamSeasonCompetition: {
          create: vi.fn().mockResolvedValue({ id: "tsc-01" }),
        },
        teamExternalMapping: {
          findUnique: vi.fn().mockResolvedValue({
            id: "existing-mapping",
            teamSeasonId: "some-team-season-id", // already claimed
          }),
          update: vi.fn(),
          create: vi.fn(),
        },
      };
      return fn(tx);
    });

    const result = await registerTeamSeason({
      ...baseInput,
      federationMapping: {
        provider: "SFV",
        externalTeamId: 12345,
        externalSeasonId: 67,
      },
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("FEDERATION_MAPPING_CONFLICT");
    }
  });
});

// ── First OrgUnit is primary ───────────────────────────────────────────────────

describe("registerTeamSeason — OrgUnit ordering", () => {
  it("first OrgUnit in the list becomes primary", async () => {
    vi.mocked(prisma.orgUnit.findMany).mockResolvedValue([
      { id: ORG_UNIT_ID_1, tenantId: TENANT_A, status: "ACTIVE", name: "Frauen" },
      { id: ORG_UNIT_ID_2, tenantId: TENANT_A, status: "ACTIVE", name: "Junioren" },
    ] as never);

    let capturedOrgUnitData: Array<{
      orgUnitId: string;
      isPrimary: boolean;
      displayOrder: number;
    }> = [];

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    vi.mocked(prisma.$transaction).mockImplementation(async (fn: any) => {
      const tx = {
        team: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ id: TEAM_ID }),
        },
        teamSeason: {
          findUnique: vi.fn().mockResolvedValue(null),
          create: vi.fn().mockResolvedValue({ id: TEAM_SEASON_ID }),
        },
        teamSeasonOrgUnit: {
          createMany: vi.fn().mockImplementation((args: { data: typeof capturedOrgUnitData }) => {
            capturedOrgUnitData = args.data;
            return Promise.resolve({ count: args.data.length });
          }),
        },
        teamSeasonCompetition: {
          create: vi.fn().mockResolvedValue({ id: "tsc-01" }),
        },
        teamExternalMapping: {
          findUnique: vi.fn().mockResolvedValue(null),
          update: vi.fn(),
          create: vi.fn(),
        },
      };
      return fn(tx);
    });

    const result = await registerTeamSeason({
      ...baseInput,
      orgUnitIds: [ORG_UNIT_ID_1, ORG_UNIT_ID_2],
    });

    expect(result.ok).toBe(true);
    expect(capturedOrgUnitData[0]?.orgUnitId).toBe(ORG_UNIT_ID_1);
    expect(capturedOrgUnitData[0]?.isPrimary).toBe(true);
    expect(capturedOrgUnitData[1]?.orgUnitId).toBe(ORG_UNIT_ID_2);
    expect(capturedOrgUnitData[1]?.isPrimary).toBe(false);
  });
});

// ── Required field validation ──────────────────────────────────────────────────

describe("registerTeamSeason — required field validation", () => {
  it("rejects empty teamName", async () => {
    const result = await registerTeamSeason({
      ...baseInput,
      team: { name: "" },
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.code).toBe("TEAM_NAME_REQUIRED");
    }
  });
});


describe("inactive draft registration", () => {
  it("rejects public drafts before database writes", async () => {
    expect(await registerTeamSeason({...baseInput, draft: true})).toMatchObject({ok: false, code:"DRAFT_PUBLICATION_FORBIDDEN"});
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
  it("writes inactive private season and explicit primary atomically", async () => {
    vi.mocked(prisma.orgUnit.findMany).mockResolvedValue([
      {id: ORG_UNIT_ID_1, tenantId: TENANT_A, status:"ACTIVE", name:"First"},
      {id: ORG_UNIT_ID_2, tenantId: TENANT_A, status:"ACTIVE", name:"Second"},
    ] as never);
    const createTeam = vi.fn().mockResolvedValue({id: TEAM_ID});
    const createSeason = vi.fn().mockResolvedValue({id: TEAM_SEASON_ID});
    const createUnits = vi.fn().mockResolvedValue({count:2});
    vi.mocked(prisma.$transaction).mockImplementation(async write => {
      if (typeof write !== "function") throw new Error("Expected transaction");
      return write({team:{findUnique:vi.fn().mockResolvedValue(null),create:createTeam},
        teamSeason:{findUnique:vi.fn().mockResolvedValue(null),create:createSeason},
        teamSeasonOrgUnit:{createMany:createUnits}} as never);
    });
    const result = await registerTeamSeason({...baseInput, orgUnitIds:[ORG_UNIT_ID_1,ORG_UNIT_ID_2],primaryOrgUnitId:ORG_UNIT_ID_2,
      draft:true,websiteVisible:false,infoboardVisible:false});
    expect(result.ok).toBe(true);
    expect(createTeam).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({websiteVisible:false,infoboardVisible:false})}));
    expect(createSeason).toHaveBeenCalledWith(expect.objectContaining({data:expect.objectContaining({status:"INACTIVE",websiteVisible:false,infoboardVisible:false})}));
    expect(createUnits).toHaveBeenCalledWith({data:expect.arrayContaining([
      expect.objectContaining({orgUnitId:ORG_UNIT_ID_1,isPrimary:false}),
      expect.objectContaining({orgUnitId:ORG_UNIT_ID_2,isPrimary:true}),
    ])});
  });
});
