import { describe, expect, it, vi, beforeEach } from "vitest";
import { SfvTenantConfigValidationError } from "../tenant-config-types";

const mockUpsert = vi.fn();
const mockFindFirstTeam = vi.fn();

vi.mock("../tenant-config-repository", () => ({
  findSfvConfigByTenantId: vi.fn(),
  getEnabledSfvConfigByTenantId: vi.fn(),
  upsertSfvConfigByTenantId: (...args: unknown[]) => mockUpsert(...args),
  findSpieldetailsDesignatedTeamIdForTenant: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    team: { findFirst: (...args: unknown[]) => mockFindFirstTeam(...args) },
  },
}));

import { upsertSfvConfigForTenant } from "../tenant-config-service";

const TENANT = "tenant-a";
const BASE_INPUT = {
  clubId: 483,
  defaultSeasonId: 2027,
  organisationId: null as number | null,
  enabled: true,
};

describe("upsertSfvConfigForTenant — spieldetailsTeamId", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockUpsert.mockResolvedValue({
      ...BASE_INPUT,
      id: "cfg-1",
      tenantId: TENANT,
      spieldetailsTeamId: "team-1",
      lastTeamSyncAt: null,
      lastScheduleSyncAt: null,
      lastMatchDetailSyncAt: null,
      lastCompetitionSyncAt: null,
      lastClubMasterImportAt: null,
      syncLockedAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  });

  it("rejects cross-tenant team selection", async () => {
    mockFindFirstTeam.mockResolvedValue(null);

    await expect(
      upsertSfvConfigForTenant(TENANT, {
        ...BASE_INPUT,
        spieldetailsTeamId: "team-other-tenant",
      }),
    ).rejects.toBeInstanceOf(SfvTenantConfigValidationError);

    expect(mockUpsert).not.toHaveBeenCalled();
  });

  it("persists explicit null to clear designation", async () => {
    await upsertSfvConfigForTenant(TENANT, {
      ...BASE_INPUT,
      spieldetailsTeamId: null,
    });

    expect(mockUpsert).toHaveBeenCalledWith(
      TENANT,
      expect.objectContaining({ spieldetailsTeamId: null }),
    );
    expect(mockFindFirstTeam).not.toHaveBeenCalled();
  });

  it("omitted field preserves via repository merge (undefined not passed)", async () => {
    await upsertSfvConfigForTenant(TENANT, BASE_INPUT);

    const [, input] = mockUpsert.mock.calls[0] as [string, { spieldetailsTeamId?: string | null }];
    expect(input.spieldetailsTeamId).toBeUndefined();
  });

  it("accepts tenant-owned team id", async () => {
    mockFindFirstTeam.mockResolvedValue({ id: "team-1" });

    await upsertSfvConfigForTenant(TENANT, {
      ...BASE_INPUT,
      spieldetailsTeamId: "team-1",
    });

    expect(mockFindFirstTeam).toHaveBeenCalledWith({
      where: { id: "team-1", tenantId: TENANT },
      select: { id: true },
    });
    expect(mockUpsert).toHaveBeenCalled();
  });
});