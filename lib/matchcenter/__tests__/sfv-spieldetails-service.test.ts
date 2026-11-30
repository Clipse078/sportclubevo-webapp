import { describe, expect, it, vi, beforeEach } from "vitest";

const mockFindFirstEvent = vi.fn();
const mockFindTeamMapping = vi.fn();
const mockFindSfvConfig = vi.fn();
const mockFetchPlayers = vi.fn();
const mockFetchBench = vi.fn();
const mockFetchEvents = vi.fn();

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    event: { findFirst: (...args: unknown[]) => mockFindFirstEvent(...args) },
    teamExternalMapping: { findFirst: (...args: unknown[]) => mockFindTeamMapping(...args) },
    tenantSfvConfig: { findUnique: (...args: unknown[]) => mockFindSfvConfig(...args) },
  },
}));

vi.mock("@/lib/integrations/sfv/client", () => ({
  fetchMatchDayPlayers: (...args: unknown[]) => mockFetchPlayers(...args),
  fetchMatchDayBench: (...args: unknown[]) => mockFetchBench(...args),
  fetchMatchDayEvents: (...args: unknown[]) => mockFetchEvents(...args),
}));

import {
  loadSfvSpieldetailsForMatch,
  SfvSpieldetailsAccessError,
} from "../sfv-spieldetails-service";

const TENANT = "tenant-a";
const MATCH = "match-1";

describe("loadSfvSpieldetailsForMatch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockFindSfvConfig.mockResolvedValue({ enabled: true });
    mockFindTeamMapping.mockResolvedValue({ id: "map-1" });
    mockFetchPlayers.mockResolvedValue([]);
    mockFetchBench.mockResolvedValue([]);
    mockFetchEvents.mockResolvedValue([]);
  });

  it("denies unmapped matches", async () => {
    mockFindFirstEvent.mockResolvedValue({
      id: MATCH,
      tenantId: TENANT,
      status: "COMPLETED",
      startAt: new Date("2020-01-01"),
      teamId: "team-1",
      teamSeasonId: "ts-1",
      seasonId: "season-1",
      matchExternalMapping: null,
    });
    await expect(loadSfvSpieldetailsForMatch(TENANT, MATCH)).rejects.toBeInstanceOf(
      SfvSpieldetailsAccessError,
    );
  });

  it("denies upcoming matches", async () => {
    mockFindFirstEvent.mockResolvedValue({
      id: MATCH,
      tenantId: TENANT,
      status: "SCHEDULED",
      startAt: new Date("2099-01-01"),
      teamId: "team-1",
      teamSeasonId: "ts-1",
      seasonId: "season-1",
      matchExternalMapping: { provider: "SFV", externalMatchId: 55 },
    });
    await expect(loadSfvSpieldetailsForMatch(TENANT, MATCH)).rejects.toMatchObject({
      reason: "NOT_COMPLETED",
    });
  });

  it("loads provider data when eligible", async () => {
    mockFindFirstEvent.mockResolvedValue({
      id: MATCH,
      tenantId: TENANT,
      status: "COMPLETED",
      startAt: new Date("2020-01-01"),
      teamId: "team-1",
      teamSeasonId: "ts-1",
      seasonId: "season-1",
      matchExternalMapping: { provider: "SFV", externalMatchId: 55 },
    });
  mockFetchPlayers.mockResolvedValue([
      { jerseyNumber: 10, firstname: "Alex", isHomeTeam: true } as never,
    ]);

    const payload = await loadSfvSpieldetailsForMatch(TENANT, MATCH);
    expect(payload.starters).toHaveLength(1);
    expect(mockFetchPlayers).toHaveBeenCalledWith(55);
  });

  it("admits any SFV-mapped squad team — not only tenant-designated first team", async () => {
    mockFindFirstEvent.mockResolvedValue({
      id: MATCH,
      tenantId: TENANT,
      status: "COMPLETED",
      startAt: new Date("2020-01-01"),
      teamId: "team-junioren-b2",
      teamSeasonId: "ts-junior",
      seasonId: "season-1",
      matchExternalMapping: { provider: "SFV", externalMatchId: 77 },
    });
    mockFindTeamMapping.mockResolvedValue({ id: "map-junior" });

    await expect(loadSfvSpieldetailsForMatch(TENANT, MATCH)).resolves.toBeDefined();
    expect(mockFindTeamMapping).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ teamId: "team-junioren-b2" }),
      }),
    );
  });

  it("denies when the match team lacks an active SFV team mapping", async () => {
    mockFindFirstEvent.mockResolvedValue({
      id: MATCH,
      tenantId: TENANT,
      status: "COMPLETED",
      startAt: new Date("2020-01-01"),
      teamId: "team-unmapped",
      teamSeasonId: "ts-1",
      seasonId: "season-1",
      matchExternalMapping: { provider: "SFV", externalMatchId: 55 },
    });
    mockFindTeamMapping.mockResolvedValue(null);

    await expect(loadSfvSpieldetailsForMatch(TENANT, MATCH)).rejects.toMatchObject({
      reason: "NOT_FIRST_TEAM_MAPPED",
    });
  });
});