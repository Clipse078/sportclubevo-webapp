import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  requireContext: vi.fn(),
  teamSeasonFindFirst: vi.fn(),
  personFindMany: vi.fn(),
  resolveTeamBirthYearEligibility: vi.fn(),
}));

vi.mock("@/lib/permissions/require-api-tenant-context", () => ({
  requireApiTenantPermissionContext: mocks.requireContext,
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    teamSeason: { findFirst: mocks.teamSeasonFindFirst },
    person: { findMany: mocks.personFindMany },
  },
}));
vi.mock("@/lib/teams/player-birth-year-eligibility", () => ({
  resolveTeamBirthYearEligibility: mocks.resolveTeamBirthYearEligibility,
}));

import { GET } from "@/app/api/people/search/route";

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireContext.mockResolvedValue({
    ok: true,
    context: { tenantId: "tenant-a", actorUserId: "actor-a" },
  });
  mocks.resolveTeamBirthYearEligibility.mockReturnValue({
    mode: "JUNIOR_BIRTH_YEAR",
    allowedBirthYears: [2012],
    rawAgeGroup: "F2",
    normalizedJuniorCode: "F",
  });
});

describe("SCE-PEOPLE-TEAM-ONBOARDING-01B people search roster context", () => {
  it("excludes only ACTIVE squad members and includes non-player-capable persons", async () => {
    mocks.teamSeasonFindFirst.mockResolvedValue({
      season: { startDate: new Date("2026-07-01T00:00:00.000Z") },
      team: { ageGroup: "F2" },
    });

    mocks.personFindMany.mockResolvedValue([
      {
        id: "needs-capacity",
        firstName: "N",
        lastName: "Capacity",
        displayName: null,
        email: null,
        phone: null,
        dateOfBirth: new Date("2012-01-01T00:00:00.000Z"),
        isActive: true,
        isPlayer: false,
        isTrainer: false,
      },
    ]);

    const response = await GET(
      new NextRequest(
        "http://localhost/api/people/search?q=Ca&mode=player&teamSeasonId=ts-1",
      ),
    );

    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.map((p: { id: string }) => p.id)).toEqual(["needs-capacity"]);
    expect(mocks.personFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.not.objectContaining({ isPlayer: true }),
      }),
    );
    expect(mocks.personFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          playerSquadMembers: { none: { teamSeasonId: "ts-1", status: "ACTIVE" } },
          AND: {
            OR: [
              { dateOfBirth: null },
              { dateOfBirth: { gte: new Date("2012-01-01"), lt: new Date("2013-01-01") } },
            ],
          },
        }),
        take: 20,
      }),
    );
  });
});
