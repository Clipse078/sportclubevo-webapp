import { beforeEach, describe, expect, it, vi } from "vitest";

const read = vi.hoisted(() => ({
  tenant: vi.fn(), membership: vi.fn(), teams: vi.fn(), permissions: vi.fn(),
  person: vi.fn(), superAdmin: vi.fn(), clubAdmin: vi.fn(),
  seasons: vi.fn(), players: vi.fn(), trainers: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  tenant: { findFirst: read.tenant },
  tenantMembership: { findFirst: read.membership },
  team: { findMany: read.teams },
  teamSeason: { findMany: read.seasons },
  playerSquadMember: { findMany: read.players },
  trainerTeamMember: { findMany: read.trainers },
} }));
vi.mock("@/lib/permissions/request-effective-permissions", () => ({
  getRequestEffectivePermissions: read.permissions,
}));
vi.mock("@/lib/teams/team-document-auth", () => ({
  isPlatformSuperAdmin: read.superAdmin,
  isTenantClubAdmin: read.clubAdmin,
  resolvePersonIdForUser: read.person,
}));

import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getTeamCommunicationAuthorizationScope, resolveTeamCommunicationFromScope } from "../team-communication-authorization-scope";

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

describe("team communication authorization critical path", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    read.tenant.mockResolvedValue({ key: "club-a" });
    read.membership.mockResolvedValue({ id: "membership-a" });
    read.teams.mockResolvedValue([{ id: "team-a" }, { id: "team-b" }]);
    read.permissions.mockResolvedValue({ platform: [], tenant: [PERMISSIONS.COMMUNICATION_TEAM_VIEW] });
    read.person.mockResolvedValue("person-a");
    read.superAdmin.mockResolvedValue(false);
    read.clubAdmin.mockResolvedValue(false);
    read.seasons.mockResolvedValue([{ id: "season-a", teamId: "team-a" }]);
    read.players.mockResolvedValue([]);
    read.trainers.mockResolvedValue([{ teamSeasonId: "season-a" }]);
  });

  it("starts the four independent reads only after live membership, and does not expand a trainer's send scope", async () => {
    const membership = deferred<{ id: string }>();
    const teams = deferred<{ id: string }[]>();
    read.membership.mockReturnValueOnce(membership.promise);
    read.teams.mockReturnValueOnce(teams.promise);
    const result = getTeamCommunicationAuthorizationScope("tenant-a", "user-a");
    try {
      await vi.waitFor(() => expect(read.membership).toHaveBeenCalledWith({
        where: { tenantId: "tenant-a", userId: "user-a", isActive: true,
          tenant: { key: "club-a", status: "ACTIVE" }, user: { isActive: true } },
        select: { id: true },
      }));
      expect(read.teams).not.toHaveBeenCalled();
      expect(read.clubAdmin).not.toHaveBeenCalled();
      expect(read.permissions).not.toHaveBeenCalled();
      expect(read.person).not.toHaveBeenCalled();
      membership.resolve({ id: "membership-a" });
      await vi.waitFor(() => expect(read.clubAdmin).toHaveBeenCalledExactlyOnceWith("user-a", "tenant-a", "club-a"));
      expect(read.teams).toHaveBeenCalledExactlyOnceWith({
        where: { tenantId: "tenant-a" }, select: { id: true },
      });
      expect(read.permissions).toHaveBeenCalledExactlyOnceWith("user-a", "tenant-a");
      expect(read.person).toHaveBeenCalledExactlyOnceWith("user-a", "tenant-a");
      expect(read.seasons).not.toHaveBeenCalled();
    } finally {
      membership.resolve({ id: "membership-a" });
      teams.resolve([{ id: "team-a" }, { id: "team-b" }]);
    }
    const scope = await result;
    expect(resolveTeamCommunicationFromScope(scope, "team-a")).toEqual({ canView: true, canSend: true });
    expect(resolveTeamCommunicationFromScope(scope, "team-b")).toEqual({ canView: true, canSend: false });
    expect(resolveTeamCommunicationFromScope(scope, "other-tenant")).toBeNull();
  });

  it("does not issue any of the independent queries for a revoked non-platform account", async () => {
    read.membership.mockResolvedValueOnce(null);
    const scope = await getTeamCommunicationAuthorizationScope("tenant-a", "revoked-user");
    expect(scope).toMatchObject({ tenantId: "tenant-a", userId: "revoked-user", allTeamIds: [], globalCanView: false, globalCanSend: false });
    for (const lookup of [read.teams, read.permissions, read.person, read.clubAdmin, read.seasons]) {
      expect(lookup).not.toHaveBeenCalled();
    }
  });

  it("rejects a failed Club Admin lookup instead of constructing partial view/send authority", async () => {
    read.clubAdmin.mockRejectedValueOnce(new Error("role read failed"));
    await expect(getTeamCommunicationAuthorizationScope("tenant-a", "user-a")).rejects.toThrow("role read failed");
    expect(read.seasons).not.toHaveBeenCalled();
  });
});
