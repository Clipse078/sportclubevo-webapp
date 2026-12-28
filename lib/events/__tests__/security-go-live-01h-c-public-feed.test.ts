import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  eventFindMany: vi.fn(),
  allocationDisplay: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: { event: { findMany: mocks.eventFindMany } },
}));
vi.mock("@/lib/facilities/display-helpers", () => ({
  batchGetEventAllocationDisplayForTenant: mocks.allocationDisplay,
}));

import { getPublicEvents } from "../public-event-feed";

describe("SECURITY-GO-LIVE-01H-C — public Event tenant isolation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.eventFindMany.mockResolvedValue([]);
    mocks.allocationDisplay.mockResolvedValue([]);
  });

  it("fails closed without a resolved public tenant", async () => {
    await expect(getPublicEvents({ surface: "infoboard" })).resolves.toEqual([]);
    expect(mocks.eventFindMany).not.toHaveBeenCalled();
  });

  it("constrains public InfoBoard events and related Teams to one tenant", async () => {
    await getPublicEvents({ surface: "infoboard", tenantId: "tenant-a" });

    expect(mocks.eventFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: "tenant-a",
          AND: expect.arrayContaining([
            {
              OR: [
                { teamId: null, teamSeasonId: null },
                { team: {
                  tenantId:"tenant-a", isActive:true, tenant:{status:"ACTIVE"},
                  OR:[{teamSeasons:{some:{status:"ACTIVE",infoboardVisible:true}}},
                    {teamSeasons:{none:{}},infoboardVisible:true}],
                } },
              ],
            },
          ]),
        }),
      }),
    );
  });

  it("binds a manipulated team slug to the resolved tenant", async () => {
    await getPublicEvents({
      surface: "infoboard",
      tenantId: "tenant-a",
      teamSlug: "tenant-b-team",
    });

    expect(mocks.eventFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          tenantId: "tenant-a",
          team: { slug: "tenant-b-team", tenantId: "tenant-a" },
        }),
      }),
    );
  });

  it("maps optional allDay on public feed rows (SCE-EVENTS-01 backward compatible)", async () => {
    mocks.eventFindMany.mockResolvedValue([
      {
        id: "evt-1",
        title: "Sommerfest",
        description: null,
        location: null,
        type: "OTHER",
        source: "MANUAL",
        status: "SCHEDULED",
        startAt: new Date("2026-09-25T22:00:00.000Z"),
        endAt: new Date("2026-09-26T22:00:00.000Z"),
        allDay: true,
        opponentName: null,
        organizerName: null,
        competitionLabel: null,
        homeAway: null,
        resultLabel: null,
        meetingTime: null,
        websiteVisible: true,
        infoboardVisible: true,
        homepageVisible: false,
        wochenplanVisible: true,
        trainingsplanVisible: false,
        teamPageVisible: false,
        remarks: null,
        pitchCode: null,
        homeDressingRoomCode: null,
        awayDressingRoomCode: null,
        season: null,
        team: null,
      },
      {
        id: "evt-2",
        title: "Legacy timed",
        description: null,
        location: null,
        type: "OTHER",
        source: "MANUAL",
        status: "SCHEDULED",
        startAt: new Date("2026-09-25T17:00:00.000Z"),
        endAt: null,
        allDay: null,
        opponentName: null,
        organizerName: null,
        competitionLabel: null,
        homeAway: null,
        resultLabel: null,
        meetingTime: null,
        websiteVisible: true,
        infoboardVisible: true,
        homepageVisible: false,
        wochenplanVisible: true,
        trainingsplanVisible: false,
        teamPageVisible: false,
        remarks: null,
        pitchCode: null,
        homeDressingRoomCode: null,
        awayDressingRoomCode: null,
        season: null,
        team: null,
      },
    ]);

    const events = await getPublicEvents({ surface: "all", tenantId: "tenant-a" });
    expect(events.find((e) => e.id === "evt-1")?.allDay).toBe(true);
    expect(events.find((e) => e.id === "evt-2")?.allDay).toBe(false);
  });

  it("preserves InfoBoard publication and status predicates", async () => {
    await getPublicEvents({ surface: "infoboard", tenantId: "tenant-a" });

    expect(mocks.eventFindMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          infoboardVisible: true,
          type: { in: ["TRAINING", "MATCH", "TOURNAMENT"] },
          status: { in: ["SCHEDULED", "LIVE", "COMPLETED", "POSTPONED"] },
        }),
      }),
    );
  });
});

describe("CR021 seasonal publication", () => {
  const team = { id:"t", name:"Team", teamSeasons:[{id:"ts",seasonId:"s"}] };
  const row = {id:"valid",team,season:{id:"s"},teamSeasonId:"ts",websiteVisible:true};
  it("keeps private seasons out and fills the requested page", async () => {
    mocks.eventFindMany.mockReset()
      .mockResolvedValueOnce([{...row,id:"hidden",season:{id:"past"},teamSeasonId:null}])
      .mockResolvedValueOnce([{...row,id:"wrong",teamSeasonId:"another"}])
      .mockResolvedValueOnce([row]);
    const events = await getPublicEvents({tenantId:"tenant-a",surface:"homepage",limit:1});
    expect(events.map(e=>e.id)).toEqual(["valid"]);
    expect(events[0].team).not.toHaveProperty("teamSeasons");
    expect(mocks.eventFindMany.mock.calls[0][0].select.team.select.teamSeasons.where)
      .toEqual({status:"ACTIVE",websiteVisible:true});
    expect(mocks.eventFindMany.mock.calls[2][0].cursor).toEqual({id:"wrong"});
  });
  it("keeps the channel fallback only for teams without any seasonal records", async () => {
    mocks.eventFindMany.mockReset().mockResolvedValue([
      {...row,id:"legacy",teamSeasonId:null,team:{...team,teamSeasons:[]}},
      {...row,id:"broken",team:{...team,teamSeasons:[]}},
    ]);
    const results=await getPublicEvents({tenantId:"tenant-a",surface:"all"});
    expect(results.map(e=>e.id)).toEqual(["legacy"]);
    const guard=mocks.eventFindMany.mock.calls[0][0].where.AND.at(-1).OR[1].team;
    expect(guard.OR).toContainEqual({teamSeasons:{none:{}},websiteVisible:true});
  });
  it("checks Infoboard independently of website visibility", async () => {
    mocks.eventFindMany.mockReset().mockResolvedValue([]);
    await getPublicEvents({tenantId:"tenant-a",surface:"infoboard"});
    expect(mocks.eventFindMany.mock.calls[0][0].select.team.select.teamSeasons.where)
      .toEqual({status:"ACTIVE",infoboardVisible:true});
  });
});
