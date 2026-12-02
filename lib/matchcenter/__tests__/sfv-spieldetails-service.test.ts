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

const mockResolveTeamSeason = vi.fn();

vi.mock("@/lib/planning/resolve-team-season-id", () => ({
  resolveTeamSeasonIdForTeamAndSeason: (...args: unknown[]) => mockResolveTeamSeason(...args),
}));

import { SfvError } from "@/lib/integrations/sfv/errors";
import {
  loadSfvSpieldetailsForMatch,
  loadSfvSpieldetailsForMatchWithDiagnostics,
  SfvSpieldetailsAccessError,
} from "../sfv-spieldetails-service";

const TENANT = "tenant-a";
const MATCH = "match-1";
const DESIGNATED = "team-1";

function completedEventFor(teamId: string) {
  return {
    id: MATCH,
    tenantId: TENANT,
    status: "COMPLETED",
    startAt: new Date("2020-01-01"),
    teamId,
    teamSeasonId: "ts-1",
    seasonId: "season-1",
    matchExternalMapping: { provider: "SFV", externalMatchId: 55 },
  };
}

describe("loadSfvSpieldetailsForMatch", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockResolveTeamSeason.mockResolvedValue("ts-1");
    mockFindSfvConfig.mockResolvedValue({
      enabled: true,
      spieldetailsTeamId: DESIGNATED,
    });
    mockFindTeamMapping.mockResolvedValue({ id: "map-1" });
    mockFetchPlayers.mockResolvedValue([]);
    mockFetchBench.mockResolvedValue([]);
    mockFetchEvents.mockResolvedValue([]);
  });

  it("denies unmapped matches", async () => {
    mockFindFirstEvent.mockResolvedValue({
      ...completedEventFor(DESIGNATED),
      matchExternalMapping: null,
    });
    await expect(loadSfvSpieldetailsForMatch(TENANT, MATCH)).rejects.toBeInstanceOf(
      SfvSpieldetailsAccessError,
    );
  });

  it("denies upcoming matches", async () => {
    mockFindFirstEvent.mockResolvedValue({
      ...completedEventFor(DESIGNATED),
      status: "SCHEDULED",
      startAt: new Date("2099-01-01"),
    });
    await expect(loadSfvSpieldetailsForMatch(TENANT, MATCH)).rejects.toMatchObject({
      reason: "NOT_COMPLETED",
    });
  });

  it("loads provider data for the designated team", async () => {
    mockFindFirstEvent.mockResolvedValue(completedEventFor(DESIGNATED));
    mockFetchPlayers.mockResolvedValue([
      { jerseyNumber: 10, firstname: "Alex", isHomeTeam: true } as never,
    ]);

    const payload = await loadSfvSpieldetailsForMatch(TENANT, MATCH);
    expect(payload.starters).toHaveLength(1);
    expect(mockFetchPlayers).toHaveBeenCalledWith(55);
  });

  it("denies another SFV-mapped squad", async () => {
    mockFindFirstEvent.mockResolvedValue(completedEventFor("team-junioren-b2"));

    await expect(loadSfvSpieldetailsForMatch(TENANT, MATCH)).rejects.toMatchObject({
      reason: "NOT_DESIGNATED_SPIELDETAILS_TEAM",
    });
    expect(mockFindTeamMapping).not.toHaveBeenCalled();
  });

  it("denies when designation is unset", async () => {
    mockFindSfvConfig.mockResolvedValue({ enabled: true, spieldetailsTeamId: null });
    mockFindFirstEvent.mockResolvedValue(completedEventFor(DESIGNATED));

    await expect(loadSfvSpieldetailsForMatch(TENANT, MATCH)).rejects.toMatchObject({
      reason: "SPIELDETAILS_TEAM_NOT_CONFIGURED",
    });
  });

  it("resolves teamSeasonId from teamId and seasonId when Event.teamSeasonId is null", async () => {
    mockFindFirstEvent.mockResolvedValue({
      ...completedEventFor(DESIGNATED),
      teamSeasonId: null,
    });
    mockResolveTeamSeason.mockResolvedValue("ts-resolved");

    await loadSfvSpieldetailsForMatch(TENANT, MATCH);

    expect(mockResolveTeamSeason).toHaveBeenCalledWith(TENANT, DESIGNATED, "season-1");
    expect(mockFindTeamMapping).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [{ teamSeasonId: "ts-resolved" }, { teamSeasonId: null }],
        }),
      }),
    );
  });

  it("denies when the match team lacks an active SFV team mapping", async () => {
    mockFindFirstEvent.mockResolvedValue(completedEventFor(DESIGNATED));
    mockFindTeamMapping.mockResolvedValue(null);

    await expect(loadSfvSpieldetailsForMatch(TENANT, MATCH)).rejects.toMatchObject({
      reason: "NO_SFV_TEAM_MAPPING",
    });
  });

  it("returns unavailable loadState when every SFV slice fails fast", async () => {
    mockFindFirstEvent.mockResolvedValue(completedEventFor(DESIGNATED));
    const tokenError = new SfvError("SFV_UNAUTHORIZED", "SFV token rejected.");
    mockFetchPlayers.mockRejectedValue(tokenError);
    mockFetchBench.mockRejectedValue(tokenError);
    mockFetchEvents.mockRejectedValue(tokenError);

    const { payload, diagnostics } = await loadSfvSpieldetailsForMatchWithDiagnostics(TENANT, MATCH);
    expect(payload.loadState).toBe("unavailable");
    expect(diagnostics.primaryFailureCode).toBe("SFV_UNAUTHORIZED");
    expect(diagnostics.sections.every((s) => s.errorCode === "SFV_UNAUTHORIZED")).toBe(true);
  });
});