import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    teamSeason: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
  },
}));

import { prisma } from "@/lib/db/prisma";
import { updateTeamSeasonPublication as savePublication } from "../team-season-service";

const updateTeamSeasonPublication = savePublication.bind(null, prisma);

const findFirst = vi.mocked(prisma.teamSeason.findFirst);
const update = vi.mocked(prisma.teamSeason.update);

function teamSeason(
  overrides: Partial<{
    teamId: string;
    tenantId: string;
    showNextMatch: boolean;
    showNextTournament: boolean;
    squadWebsiteVisible: boolean;
    trainerTeamWebsiteVisible: boolean;
    trainingWebsiteVisible: boolean;
  }> = {},
) {
  return {
    teamId: overrides.teamId ?? "team-a",
    websiteVisible: true,
    infoboardVisible: true,
    showNextMatch: overrides.showNextMatch ?? true,
    showNextTournament: overrides.showNextTournament ?? false,
    squadWebsiteVisible: overrides.squadWebsiteVisible ?? true,
    trainerTeamWebsiteVisible: overrides.trainerTeamWebsiteVisible ?? true,
    trainingWebsiteVisible: overrides.trainingWebsiteVisible ?? true,
    team: { tenantId: overrides.tenantId ?? "tenant-a" },
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  findFirst.mockResolvedValue(teamSeason() as never);
  update.mockResolvedValue({
    showNextMatch: false,
    showNextTournament: false,
    squadWebsiteVisible: true,
    trainerTeamWebsiteVisible: true,
    trainingWebsiteVisible: true,
  } as never);
});

describe("updateTeamSeasonPublication", () => {
  it("rejects a stale reviewed snapshot without any write", async () => {
    findFirst.mockResolvedValueOnce({ ...teamSeason(), standingsEnabled:true, tournamentOnly:false } as never);
    const result = await updateTeamSeasonPublication({ tenantId:"tenant-a", teamId:"team-a", teamSeasonId:"season-a",
      standingsEnabled:false, expected:{websiteVisible:true,infoboardVisible:true,showNextMatch:false,showNextTournament:false,standingsEnabled:true,tournamentOnly:false,squadWebsiteVisible:true,trainerTeamWebsiteVisible:true,trainingWebsiteVisible:true} });
    expect(result).toMatchObject({ok:false, code:"PUBLICATION_CHANGED"});
    expect(update).not.toHaveBeenCalled();
  });
  it("compares the reviewed snapshot atomically when another writer races the update", async () => {
    const expected = {websiteVisible:true,infoboardVisible:true,showNextMatch:true,showNextTournament:false,standingsEnabled:true,tournamentOnly:false,squadWebsiteVisible:true,trainerTeamWebsiteVisible:true,trainingWebsiteVisible:true};
    findFirst.mockResolvedValueOnce({ ...teamSeason(), standingsEnabled:true, tournamentOnly:false } as never);
    update.mockRejectedValueOnce({code:"P2025"});
    const result = await updateTeamSeasonPublication({tenantId:"tenant-a", teamId:"team-a", teamSeasonId:"season-a", standingsEnabled:false, expected});
    expect(update).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      where: { ...expected, id:"season-a", teamId:"team-a", team:{tenantId:"tenant-a"} },
      data: {standingsEnabled:false},
    }));
    expect(result).toMatchObject({ok:false,code:"PUBLICATION_CHANGED"});
  });
  it.each(["websiteVisible", "infoboardVisible"] as const)(
    "updates only the specified seasonal %s flag",
    async (field) => {
      update.mockResolvedValueOnce({ ...teamSeason(), [field]: false } as never);
      const result = await updateTeamSeasonPublication({
        tenantId: "tenant-a", teamId: "team-a", teamSeasonId: "season-a", [field]: false,
      });
      expect(update.mock.calls[0][0]).toMatchObject({
        where: { id: "season-a", teamId: "team-a", team: { tenantId: "tenant-a" } },
        data: { [field]: false },
      });
      expect(update.mock.calls[0][0].data).toEqual({ [field]: false });
      expect(result).toMatchObject({ ok: true, before: { [field]: true }, publication: { [field]: false } });
    },
  );

  it("changes the tournament profile without rewriting publication options", async () => {
    findFirst.mockResolvedValueOnce({ ...teamSeason(), tournamentOnly: false } as never);
    update.mockResolvedValueOnce({ tournamentOnly: true } as never);

    const result = await updateTeamSeasonPublication({
      tenantId: "tenant-a", teamId: "team-a", teamSeasonId: "season-a", tournamentOnly: true,
    });

    expect(result).toMatchObject({ ok: true, before: { tournamentOnly: false }, publication: { tournamentOnly: true } });
    expect(update.mock.calls[0][0].data).toEqual({ tournamentOnly: true });
  });
  it("disables standings for one season without changing other settings", async () => {
    findFirst.mockResolvedValueOnce({ ...teamSeason(), standingsEnabled: true } as never);
    update.mockResolvedValueOnce({ standingsEnabled: false } as never);
    const result = await updateTeamSeasonPublication({
      tenantId: "tenant-a",
      teamId: "team-a",
      teamSeasonId: "season-a",
      standingsEnabled: false,
    });

    expect(result).toMatchObject({
      ok: true,
      before: { standingsEnabled: true },
      publication: { standingsEnabled: false },
    });
    expect(update).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
      where: { id: "season-a", teamId: "team-a", team: { tenantId: "tenant-a" } },
      data: { standingsEnabled: false },
    }));
  });
  it("persists showNextMatch independently and leaves unrelated fields untouched", async () => {
    const result = await updateTeamSeasonPublication({
      tenantId: "tenant-a",
      teamId: "team-a",
      teamSeasonId: "season-a",
      showNextMatch: false,
    });

    expect(result.ok).toBe(true);
    expect(update).toHaveBeenCalledWith({
      where: {
        id: "season-a",
        teamId: "team-a",
        team: { tenantId: "tenant-a" },
      },
      data: { showNextMatch: false },
      select: {
        websiteVisible: true,
        infoboardVisible: true,
        showNextMatch: true,
        showNextTournament: true,
        standingsEnabled: true,
        tournamentOnly: true,
        squadWebsiteVisible: true,
        trainerTeamWebsiteVisible: true,
        trainingWebsiteVisible: true,
      },
    });
  });

  it("persists showNextTournament independently", async () => {
    await updateTeamSeasonPublication({
      tenantId: "tenant-a",
      teamId: "team-a",
      teamSeasonId: "season-a",
      showNextTournament: true,
    });

    expect(update.mock.calls[0]?.[0].data).toEqual({
      showNextTournament: true,
    });
  });

  it("persists tournament-only OFF/ON in one update and preserves explicit false", async () => {
    update.mockResolvedValueOnce({
      showNextMatch: false,
      showNextTournament: true,
      standingsEnabled: true,
      tournamentOnly: false,
      squadWebsiteVisible: true,
      trainerTeamWebsiteVisible: true,
      trainingWebsiteVisible: true,
    } as never);

    const result = await updateTeamSeasonPublication({
      tenantId: "tenant-a",
      teamId: "team-a",
      teamSeasonId: "season-a",
      showNextMatch: false,
      showNextTournament: true,
    });

    expect(result.ok).toBe(true);
    expect(update).toHaveBeenCalledWith({
      where: {
        id: "season-a",
        teamId: "team-a",
        team: { tenantId: "tenant-a" },
      },
      data: {
        showNextMatch: false,
        showNextTournament: true,
      },
      select: {
        websiteVisible: true,
        infoboardVisible: true,
        showNextMatch: true,
        showNextTournament: true,
        standingsEnabled: true,
        tournamentOnly: true,
        squadWebsiteVisible: true,
        trainerTeamWebsiteVisible: true,
        trainingWebsiteVisible: true,
      },
    });
    if (result.ok) {
      expect(result.publication).toEqual({
        showNextMatch: false,
        showNextTournament: true,
        standingsEnabled: true,
        tournamentOnly: false,
        squadWebsiteVisible: true,
        trainerTeamWebsiteVisible: true,
        trainingWebsiteVisible: true,
      });
    }
  });

  it("updates only the addressed TeamSeason, so A cannot affect B", async () => {
    await updateTeamSeasonPublication({
      tenantId: "tenant-a",
      teamId: "team-a",
      teamSeasonId: "season-a",
      showNextMatch: false,
    });

    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0]?.[0].where).toEqual({
      id: "season-a",
      teamId: "team-a",
      team: { tenantId: "tenant-a" },
    });
  });

  it("allows different seasons of the same Team to persist different values", async () => {
    await updateTeamSeasonPublication({
      tenantId: "tenant-a",
      teamId: "team-a",
      teamSeasonId: "season-a",
      showNextMatch: false,
    });
    findFirst.mockResolvedValueOnce(
      teamSeason({ showNextMatch: false }) as never,
    );
    await updateTeamSeasonPublication({
      tenantId: "tenant-a",
      teamId: "team-a",
      teamSeasonId: "season-b",
      showNextTournament: true,
    });

    expect(update.mock.calls.map(([args]) => args.where)).toEqual([
      { id: "season-a", teamId: "team-a", team: { tenantId: "tenant-a" } },
      { id: "season-b", teamId: "team-a", team: { tenantId: "tenant-a" } },
    ]);
    expect(update.mock.calls.map(([args]) => args.data)).toEqual([
      { showNextMatch: false },
      { showNextTournament: true },
    ]);
  });

  it("rejects a TeamSeason belonging to another tenant", async () => {
    findFirst.mockResolvedValueOnce(null);

    const result = await updateTeamSeasonPublication({
      tenantId: "tenant-a",
      teamId: "team-a",
      teamSeasonId: "season-a",
      showNextMatch: false,
    });

    expect(result).toMatchObject({
      ok: false,
      code: "TEAM_SEASON_NOT_FOUND",
    });
    expect(update).not.toHaveBeenCalled();
  });

  it("rejects a mismatched teamId/teamSeasonId pair", async () => {
    findFirst.mockResolvedValueOnce(null);

    const result = await updateTeamSeasonPublication({
      tenantId: "tenant-a",
      teamId: "team-a",
      teamSeasonId: "season-b",
      showNextTournament: true,
    });

    expect(result).toMatchObject({
      ok: false,
      code: "TEAM_SEASON_NOT_FOUND",
    });
    expect(update).not.toHaveBeenCalled();
  });

  it("persists squadWebsiteVisible true → false independently", async () => {
    update.mockResolvedValueOnce({
      showNextMatch: true,
      showNextTournament: false,
      squadWebsiteVisible: false,
      trainerTeamWebsiteVisible: true,
    } as never);

    const result = await updateTeamSeasonPublication({
      tenantId: "tenant-a",
      teamId: "team-a",
      teamSeasonId: "season-a",
      squadWebsiteVisible: false,
    });

    expect(result.ok).toBe(true);
    expect(update.mock.calls[0]?.[0].data).toEqual({
      squadWebsiteVisible: false,
    });
  });

  it("persists squadWebsiteVisible false → true independently", async () => {
    findFirst.mockResolvedValueOnce(
      teamSeason({ squadWebsiteVisible: false }) as never,
    );
    update.mockResolvedValueOnce({
      showNextMatch: true,
      showNextTournament: false,
      squadWebsiteVisible: true,
      trainerTeamWebsiteVisible: true,
    } as never);

    await updateTeamSeasonPublication({
      tenantId: "tenant-a",
      teamId: "team-a",
      teamSeasonId: "season-a",
      squadWebsiteVisible: true,
    });

    expect(update.mock.calls[0]?.[0].data).toEqual({
      squadWebsiteVisible: true,
    });
  });

  it("persists trainerTeamWebsiteVisible true → false independently", async () => {
    update.mockResolvedValueOnce({
      showNextMatch: true,
      showNextTournament: false,
      squadWebsiteVisible: true,
      trainerTeamWebsiteVisible: false,
    } as never);

    await updateTeamSeasonPublication({
      tenantId: "tenant-a",
      teamId: "team-a",
      teamSeasonId: "season-a",
      trainerTeamWebsiteVisible: false,
    });

    expect(update.mock.calls[0]?.[0].data).toEqual({
      trainerTeamWebsiteVisible: false,
    });
  });

  it("persists trainerTeamWebsiteVisible false → true independently", async () => {
    findFirst.mockResolvedValueOnce(
      teamSeason({ trainerTeamWebsiteVisible: false }) as never,
    );
    update.mockResolvedValueOnce({
      showNextMatch: true,
      showNextTournament: false,
      squadWebsiteVisible: true,
      trainerTeamWebsiteVisible: true,
    } as never);

    await updateTeamSeasonPublication({
      tenantId: "tenant-a",
      teamId: "team-a",
      teamSeasonId: "season-a",
      trainerTeamWebsiteVisible: true,
    });

    expect(update.mock.calls[0]?.[0].data).toEqual({
      trainerTeamWebsiteVisible: true,
    });
  });

  it("persists trainingWebsiteVisible true → false independently", async () => {
    update.mockResolvedValueOnce({
      showNextMatch: true,
      showNextTournament: false,
      squadWebsiteVisible: true,
      trainerTeamWebsiteVisible: true,
      trainingWebsiteVisible: false,
    } as never);

    const result = await updateTeamSeasonPublication({
      tenantId: "tenant-a",
      teamId: "team-a",
      teamSeasonId: "season-a",
      trainingWebsiteVisible: false,
    });

    expect(result.ok).toBe(true);
    expect(update.mock.calls[0]?.[0].data).toEqual({
      trainingWebsiteVisible: false,
    });
  });

  it("persists trainingWebsiteVisible false → true independently", async () => {
    findFirst.mockResolvedValueOnce(
      teamSeason({ trainingWebsiteVisible: false }) as never,
    );
    update.mockResolvedValueOnce({
      showNextMatch: true,
      showNextTournament: false,
      squadWebsiteVisible: true,
      trainerTeamWebsiteVisible: true,
      trainingWebsiteVisible: true,
    } as never);

    await updateTeamSeasonPublication({
      tenantId: "tenant-a",
      teamId: "team-a",
      teamSeasonId: "season-a",
      trainingWebsiteVisible: true,
    });

    expect(update.mock.calls[0]?.[0].data).toEqual({
      trainingWebsiteVisible: true,
    });
  });
});
