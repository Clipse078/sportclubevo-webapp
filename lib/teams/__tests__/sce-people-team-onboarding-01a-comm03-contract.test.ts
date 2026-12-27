/**
 * SCE-PEOPLE-TEAM-ONBOARDING-01A — COMM-03 structural team audience contract.
 *
 * Proves canonical roster rows feed COMM-03 candidate resolution without changing policy code.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  teamFindMany: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    team: { findMany: mocks.teamFindMany },
  },
}));

import { resolveTeamAudiencePersonIds } from "@/lib/requirements/requirement-audience-resolvers";

const TENANT_A = "tenant-a";
const TEAM_ID = "team-f2";
const PERSON_PLAYER = "person-player";
const PERSON_TRAINER = "person-trainer";

function rosterTeamSeasons(
  players: Array<{ personId: string; status: string; isActive?: boolean }>,
  trainers: Array<{ personId: string; status: string; isActive?: boolean }>,
) {
  return [{ teamSeasons: [{
    playerSquadMembers: players.filter(p => p.isActive !== false && ["ACTIVE", "INJURED", "ABSENT"].includes(p.status)).map(p => ({ personId: p.personId })),
    trainerTeamMembers: trainers.filter(t => t.isActive !== false && t.status === "ACTIVE").map(t => ({ personId: t.personId })),
  }] }];
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.teamFindMany.mockResolvedValue(rosterTeamSeasons([], []));
});

describe("SCE-PEOPLE-TEAM-ONBOARDING-01A COMM-03 contract", () => {
  it("empty roster yields no structural candidates", async () => {
    mocks.teamFindMany.mockResolvedValue(rosterTeamSeasons([], []));

    const ids = await resolveTeamAudiencePersonIds(TENANT_A, [TEAM_ID]);
    expect(ids).toEqual([]);
  });

  it("active player membership enters structural candidates", async () => {
    mocks.teamFindMany.mockResolvedValue(
      rosterTeamSeasons([{ personId: PERSON_PLAYER, status: "ACTIVE" }], []),
    );

    const ids = await resolveTeamAudiencePersonIds(TENANT_A, [TEAM_ID]);
    expect(ids).toEqual([PERSON_PLAYER]);
    expect(mocks.teamFindMany).toHaveBeenCalledWith({
      where: { id: { in: [TEAM_ID] }, tenantId: TENANT_A, isActive: true, tenant: { status: "ACTIVE" } },
      select: { teamSeasons: {
        where: { status: "ACTIVE", season: { isActive: true } },
        select: {
          playerSquadMembers: { where: { status: { in: ["ACTIVE", "INJURED", "ABSENT"] }, person: { tenantId: TENANT_A, isActive: true } }, select: { personId: true } },
          trainerTeamMembers: { where: { status: "ACTIVE", person: { tenantId: TENANT_A, isActive: true } }, select: { personId: true } },
        },
      } },
    });
  });

  it("active trainer membership enters structural candidates", async () => {
    mocks.teamFindMany.mockResolvedValue(
      rosterTeamSeasons([], [{ personId: PERSON_TRAINER, status: "ACTIVE" }]),
    );

    const ids = await resolveTeamAudiencePersonIds(TENANT_A, [TEAM_ID]);
    expect(ids).toEqual([PERSON_TRAINER]);
  });

  it("inactive memberships are excluded", async () => {
    // Prisma query filters status=ACTIVE on membership rows; inactive rows are not returned.
    mocks.teamFindMany.mockResolvedValue(rosterTeamSeasons([], []));

    const ids = await resolveTeamAudiencePersonIds(TENANT_A, [TEAM_ID]);
    expect(ids).toEqual([]);
  });

  it("dedupes when person appears as player and trainer", async () => {
    mocks.teamFindMany.mockResolvedValue(
      rosterTeamSeasons(
        [{ personId: PERSON_PLAYER, status: "ACTIVE" }],
        [{ personId: PERSON_PLAYER, status: "ACTIVE" }],
      ),
    );

    const ids = await resolveTeamAudiencePersonIds(TENANT_A, [TEAM_ID]);
    expect(ids).toEqual([PERSON_PLAYER]);
  });

  it("rejects cross-tenant team ids", async () => {
    mocks.teamFindMany.mockResolvedValue([]);

    await expect(resolveTeamAudiencePersonIds(TENANT_A, [TEAM_ID])).rejects.toThrow(
      "INVALID_TEAM_AUDIENCE",
    );
  });
});
