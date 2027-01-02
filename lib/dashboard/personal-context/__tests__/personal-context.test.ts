import { beforeEach, describe, expect, it, vi } from "vitest";
import { PersonAssignmentStatus } from "@prisma/client";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    $queryRaw: vi.fn(),
    trainerTeamMember: { findMany: vi.fn() },
    playerSquadMember: { findMany: vi.fn() },
    personAssignment: { findMany: vi.fn() },
    orgUnitMembership: { findMany: vi.fn() },
    teamSeason: { findMany: vi.fn() },
  },
}));

import { prisma } from "@/lib/db/prisma";
import {
  getPersonallyRelevantTeamIds,
  isTeamPersonallyRelevant,
  permissionKeysArePersonalRelevance,
  pickPrimaryTeamRelationship,
  resolvePersonalContext,
  resolvePersonalContextFresh,
} from "@/lib/dashboard/personal-context";
import { readLivePersonalContextIdentity } from "../live-context-identity";
import { PERMISSIONS } from "@/lib/permissions/permissions";

describe("DASHBOARD-01 — resolvePersonalContext", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ membershipId: "tm-1", personId: null }]);
    vi.mocked(prisma.orgUnitMembership.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.trainerTeamMember.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.playerSquadMember.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.personAssignment.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.teamSeason.findMany).mockResolvedValue([] as never);
  });

  it("returns empty relationships when user has no linked Person", async () => {

    const ctx = await resolvePersonalContext({ tenantId: "tenant-a", userId: "user-a" });

    expect(ctx.personId).toBeNull();
    expect(ctx.hasLinkedPerson).toBe(false);
    expect(ctx.teams).toEqual([]);
    expect(getPersonallyRelevantTeamIds(ctx)).toEqual([]);
  });

  it("scopes Person lookup to tenant (cross-tenant Person excluded)", async () => {

    await resolvePersonalContext({ tenantId: "tenant-b", userId: "user-a" });

    expect(prisma.$queryRaw).toHaveBeenCalledTimes(2);
    expect(prisma.$queryRaw).toHaveBeenNthCalledWith(1, expect.anything(), "user-a", "tenant-b", null);
    expect(prisma.$queryRaw).toHaveBeenNthCalledWith(2, expect.anything(), "user-a", "tenant-b", "tm-1");
  });

  it("merges trainer and player relationships for the same team", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ membershipId: "tm-1", personId: "person-1" }]);
    vi.mocked(prisma.trainerTeamMember.findMany).mockResolvedValue([
      {
        teamSeason: {
          id: "ts-f2",
          teamId: "team-f2",
          team: { name: "F2", shortName: "F2" },
        },
      },
    ] as never);
    vi.mocked(prisma.playerSquadMember.findMany).mockResolvedValue([
      {
        teamSeason: {
          id: "ts-f2",
          teamId: "team-f2",
          team: { name: "F2", shortName: "F2" },
        },
      },
    ] as never);

    const ctx = await resolvePersonalContext({ tenantId: "tenant-a", userId: "user-a" });

    expect(ctx.teams).toHaveLength(1);
    expect(ctx.teams[0].kinds.sort()).toEqual(["PLAYER", "TRAINER"]);
    expect(ctx.teams[0].teamSeasonIds.sort()).toEqual(["ts-f2"]);
    expect(isTeamPersonallyRelevant(ctx, "team-f2")).toBe(true);
  });

  it("includes PersonAssignment team and org scopes", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ membershipId: "tm-1", personId: "person-1" }]);
    vi.mocked(prisma.personAssignment.findMany).mockResolvedValue([
      {
        id: "asg-1",
        orgUnitId: "ou-board",
        teamId: "team-f2",
        seasonId: "season-current",
        functionKey: "VIZEPRAESIDENT",
        orgUnit: { id: "ou-board", name: "Vorstand" },
        team: { id: "team-f2", name: "F2", shortName: "F2", teamSeasons: [{ id: "ts-f2", seasonId: "season-current", orgUnits: [{ orgUnitId: "ou-board" }] }] },
      },
    ] as never);

    const ctx = await resolvePersonalContext({ tenantId: "tenant-a", userId: "user-a" });

    expect(ctx.assignments).toHaveLength(1);
    expect(ctx.teams[0].kinds).toContain("PERSON_ASSIGNMENT");
    expect(ctx.teams[0].kinds).not.toContain("TRAINER");
    expect(getPersonallyRelevantTeamIds(ctx)).toEqual([]);
    expect(ctx.orgUnits.some((o) => o.orgUnitId === "ou-board")).toBe(true);
    expect(prisma.personAssignment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: "tenant-a",
          status: PersonAssignmentStatus.ACTIVE,
        }),
      }),
    );
  });

  it("denies an inactive account before any relationship read", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([]);
    expect(await resolvePersonalContext({ tenantId: "tenant-a", userId: "user-a" })).toMatchObject({
      hasActiveTenantMembership: false, personId: null, teams: [], orgUnits: [], assignments: [],
    });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(prisma.orgUnitMembership.findMany).not.toHaveBeenCalled();
    expect(prisma.trainerTeamMember.findMany).not.toHaveBeenCalled();
  });

  it.each([{ rows: [] }, { rows: [{ membershipId: "tm-replaced", personId: "person-1" }] }])(
    "denies an absent or replaced final membership (%#)", async ({ rows }) => {
      vi.mocked(prisma.$queryRaw)
        .mockResolvedValueOnce([{ membershipId: "tm-1", personId: "person-1" }])
        .mockResolvedValueOnce(rows);
      expect(await resolvePersonalContext({ tenantId: "tenant-a", userId: "user-a" })).toMatchObject({
        hasActiveTenantMembership: false, personId: null, teams: [], orgUnits: [], assignments: [],
      });
    },
  );

  it.each([
    ["person-1", null], ["person-1", "person-2"], [null, "person-2"],
  ])("withholds mixed relationships if link changes (%s → %s)", async (before, after) => {
    vi.mocked(prisma.$queryRaw)
      .mockResolvedValueOnce([{ membershipId: "tm-1", personId: before }])
      .mockResolvedValueOnce([{ membershipId: "tm-1", personId: after }]);
    vi.mocked(prisma.orgUnitMembership.findMany).mockResolvedValue([
      { userId: "user-a", personId: null, orgUnitId: "unit", orgUnit: { name: "Unit" } },
    ] as never);
    expect(await resolvePersonalContext({ tenantId: "tenant-a", userId: "user-a" })).toMatchObject({
      hasActiveTenantMembership: true, hasLinkedPerson: false, personId: null,
      teams: [], orgUnits: [], assignments: [],
    });
  });

  it("fresh revalidation proves the previous person with one uncached final read", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ membershipId: "tm-1", personId: "person-1" }]);
    const context = await resolvePersonalContext({ tenantId: "tenant-a", userId: "user-a" });
    vi.mocked(prisma.$queryRaw).mockClear();
    expect(await resolvePersonalContextFresh(context)).toEqual(context);
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ membershipId: "tm-1", personId: null }]);
    expect(await resolvePersonalContextFresh(context)).toMatchObject({
      hasActiveTenantMembership: false, personId: null, teams: [], orgUnits: [], assignments: [],
    });
  });

  it("fails closed on malformed or nonunique identity results, and propagates query failure", async () => {
    for (const rows of [null, [null], [{}], [{ membershipId: "", personId: null }],
      [{ membershipId: "tm-1", personId: "" }], [{ membershipId: "tm-1", personId: 3 }],
      [{ membershipId: "tm-1", personId: null }, { membershipId: "tm-2", personId: null }]]) {
      vi.mocked(prisma.$queryRaw).mockResolvedValue(rows);
      expect(await readLivePersonalContextIdentity(prisma, "user-a", "tenant-a")).toBeNull();
    }
    vi.mocked(prisma.$queryRaw).mockClear();
    expect(await readLivePersonalContextIdentity(prisma, "", "tenant-a")).toBeNull();
    expect(await readLivePersonalContextIdentity(prisma, "user-a", "tenant-a", "")).toBeNull();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
    vi.mocked(prisma.$queryRaw).mockRejectedValue(new Error("Unavailable"));
    await expect(resolvePersonalContext({ tenantId: "tenant-a", userId: "user-a" })).rejects.toThrow("Unavailable");
  });

  it("technical permissions do not expand personal relevance", () => {
    expect(
      permissionKeysArePersonalRelevance([
        PERMISSIONS.EVENTS_VIEW,
        PERMISSIONS.EVENTS_MANAGE,
        PERMISSIONS.USERS_MANAGE,
      ]),
    ).toBe(false);
  });
});

describe("DASHBOARD-01 — context labels", () => {
  it("prefers trainer label over assignment on same team", () => {
    const label = pickPrimaryTeamRelationship({
      teamId: "t1",
      teamName: "F2",
      kinds: ["PERSON_ASSIGNMENT", "TRAINER"],
      assignmentFunctionKeys: ["VIZEPRAESIDENT"],
      teamSeasonIds: [],
    });
    expect(label?.label).toBe("F2 · Trainer");
  });

  it("uses human function label for org assignment without exposing functionKey", () => {
    const label = pickPrimaryTeamRelationship({
      teamId: "t1",
      teamName: "F2",
      kinds: ["PERSON_ASSIGNMENT"],
      assignmentFunctionKeys: ["VIZEPRAESIDENT"],
      teamSeasonIds: [],
    });
    expect(label?.label).toContain("Vizepräsident");
    expect(label?.label).not.toContain("VIZEPRAESIDENT");
  });
});
