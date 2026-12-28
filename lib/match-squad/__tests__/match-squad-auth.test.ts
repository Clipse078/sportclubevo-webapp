import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  teamFindFirst: vi.fn(),
  teamSeasonFindFirst: vi.fn(),
  trainerFindFirst: vi.fn(),
  getEffectivePermissions: vi.fn(),
  isSuperAdmin: vi.fn(),
  isClubAdmin: vi.fn(),
  resolvePersonId: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    team: { findFirst: mocks.teamFindFirst },
    teamSeason: { findFirst: mocks.teamSeasonFindFirst },
    trainerTeamMember: { findFirst: mocks.trainerFindFirst },
  },
}));

vi.mock("@/lib/permissions/services/effective-permission-resolver", () => ({
  createEffectivePermissionResolver: () => ({
    getEffectivePermissions: mocks.getEffectivePermissions,
  }),
}));

vi.mock("@/lib/teams/team-document-auth", () => ({
  isPlatformSuperAdmin: mocks.isSuperAdmin,
  isTenantClubAdmin: mocks.isClubAdmin,
  resolvePersonIdForUser: mocks.resolvePersonId,
}));

import { resolveMatchSquadAccess } from "../auth";
import { PERMISSIONS } from "@/lib/permissions/permissions";

describe("resolveMatchSquadAccess", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.teamFindFirst.mockResolvedValue({ id: "team-1" });
    mocks.teamSeasonFindFirst.mockResolvedValue({ id: "ts-1" });
    mocks.isSuperAdmin.mockResolvedValue(false);
    mocks.isClubAdmin.mockResolvedValue(false);
    mocks.resolvePersonId.mockResolvedValue("person-trainer");
    mocks.getEffectivePermissions.mockResolvedValue({ tenant: [], platform: [] });
    mocks.trainerFindFirst.mockResolvedValue(null);
  });

  it("allows active trainer on same TeamSeason to edit", async () => {
    mocks.trainerFindFirst.mockResolvedValue({ id: "ttm-1" });
    mocks.getEffectivePermissions.mockResolvedValue({ tenant: [PERMISSIONS.EVENTS_VIEW], platform: [] });

    const access = await resolveMatchSquadAccess({
      userId: "user-1",
      tenantId: "tenant-a",
      tenantKey: "fca",
      teamId: "team-1",
      teamSeasonId: "ts-1",
    });

    expect(access?.canEdit).toBe(true);
    expect(access?.canView).toBe(true);
    expect(access?.canViewPlanningNotes).toBe(true);
  });

  it("checks tenant membership once and keeps view-only users read-only", async () => {
    mocks.getEffectivePermissions.mockResolvedValue({
      tenant: [PERMISSIONS.EVENTS_VIEW],
      platform: [PERMISSIONS.EVENTS_MANAGE, PERMISSIONS.TEAMS_MANAGE],
    });
    const access = await resolveMatchSquadAccess({
      userId: "reader", tenantId: "tenant-a", tenantKey: "fca", teamId: "team-1", teamSeasonId: "ts-1",
    });
    expect(access).toMatchObject({ canView: true, canEdit: false, canViewPlanningNotes: false });
    expect(mocks.getEffectivePermissions).toHaveBeenCalledTimes(1);
    expect(mocks.getEffectivePermissions).toHaveBeenCalledWith({ userId: "reader", tenantId: "tenant-a" });
  });

  it("rejects a season outside the requested team and tenant before looking up grants", async () => {
    mocks.teamSeasonFindFirst.mockResolvedValueOnce(null);
    expect(await resolveMatchSquadAccess({
      userId: "reader", tenantId: "tenant-b", tenantKey: "other", teamId: "team-1", teamSeasonId: "ts-1",
    })).toBeNull();
    expect(mocks.teamSeasonFindFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "ts-1", teamId: "team-1", team: { tenantId: "tenant-b", tenant: { key: "other", status: "ACTIVE" } } },
    }));
    expect(mocks.getEffectivePermissions).not.toHaveBeenCalled();
  });

  it("denies unrelated user without permissions", async () => {
    const access = await resolveMatchSquadAccess({
      userId: "user-2",
      tenantId: "tenant-a",
      tenantKey: "fca",
      teamId: "team-1",
      teamSeasonId: "ts-1",
    });
    expect(access).toBeNull();
  });

  it("allows events.manage coordinator", async () => {
    mocks.getEffectivePermissions.mockResolvedValue({ tenant: [PERMISSIONS.EVENTS_MANAGE], platform: [] });
    const access = await resolveMatchSquadAccess({
      userId: "coord",
      tenantId: "tenant-a",
      tenantKey: "fca",
      teamId: "team-1",
      teamSeasonId: "ts-1",
    });
    expect(access?.canEdit).toBe(true);
    expect(access?.canViewPlanningNotes).toBe(false);
  });
});
