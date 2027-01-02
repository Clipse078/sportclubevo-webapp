import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    tenantSfvConfig: { findUnique: vi.fn().mockResolvedValue(null) },
    event: { findMany: vi.fn() },
    meeting: { findMany: vi.fn() },
    tenant: { findUnique: vi.fn() },
    trainingSession: { findMany: vi.fn() },
    trainingSessionAllocation: { findMany: vi.fn() },
    trainingAllocation: { findMany: vi.fn() },
  },
}));

vi.mock("@/lib/facilities/display-helpers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/facilities/display-helpers")>();
  return {
    ...actual,
    batchGetEventAllocationDisplayForTenant: vi.fn(async (events: unknown[]) =>
      events.map(() => ({
        pitchLabel: null,
        homeDressingRoomLabel: null,
        awayDressingRoomLabel: null,
      })),
    ),
  };
});

vi.mock("@/lib/website/public-matches-identity", () => ({
  loadMatchEventPoliciesByEventId: vi.fn(async () => new Map()),
}));

vi.mock("@/lib/matchcenter/query-service", () => ({
  listMatchcenterMatches: vi.fn(),
}));
vi.mock("@/lib/tournaments/tournament-service", () => ({
  listTournaments: vi.fn().mockResolvedValue([]),
}));
vi.mock("@/lib/server/request-cache", () => ({
  getTenantClubCrestUrlCached: vi.fn().mockResolvedValue(null),
}));

vi.mock("@/lib/training/session-generation-service", () => ({
  listTrainingSessions: vi.fn(),
}));

import { prisma } from "@/lib/db/prisma";
import { listMatchcenterMatches } from "@/lib/matchcenter/query-service";
import { listTrainingSessions } from "@/lib/training/session-generation-service";
import { loadPersonalCalendarEntryProjections } from "../calendar-entries";
import type { PersonalContext } from "@/lib/dashboard/personal-context";
import { PERMISSIONS } from "@/lib/permissions/permissions";

function buildContext(overrides: Partial<PersonalContext> = {}): PersonalContext {
  return {
    tenantId: "tenant-a",
    userId: "user-a",
    personId: "person-a",
    hasLinkedPerson: true,
    hasActiveTenantMembership: true,
    teams: [
      {
        teamId: "team-f2",
        teamName: "F2",
        kinds: ["TRAINER"],
        assignmentFunctionKeys: [],
        teamSeasonIds: ["ts-f2"],
      },
    ],
    orgUnits: [],
    assignments: [],
    ...overrides,
  };
}

const actor = {
  userId: "user-a",
  tenantId: "tenant-a",
  permissionKeys: [PERMISSIONS.EVENTS_VIEW],
};

describe("DASHBOARD-01 — event zero disclosure", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(prisma.meeting.findMany).mockResolvedValue([] as never);
    vi.mocked(listTrainingSessions).mockResolvedValue([]);
    vi.mocked(listMatchcenterMatches).mockResolvedValue([]);
    vi.mocked(prisma.trainingSession.findMany).mockResolvedValue([]);
    vi.mocked(prisma.event.findMany).mockResolvedValue([]);
    vi.mocked(prisma.tenant.findUnique).mockResolvedValue({ name: "FC Allschwil" } as never);
    vi.mocked(prisma.trainingSessionAllocation.findMany).mockResolvedValue([] as never);
    vi.mocked(prisma.trainingAllocation.findMany).mockResolvedValue([] as never);
  });

  it("excludes unauthorized event metadata entirely from projections", async () => {
    // Simulate a provider snapshot already loaded before the authoritative
    // publication check, including proof and a matching current team.
    vi.mocked(listMatchcenterMatches).mockResolvedValue([{
      id: "secret-event", tenantId: "tenant-a", teamId: "team-f2",
      teamSeasonId: "ts-f2", programmeScopeProof: "fixture-proof",
      title: "SECRET OPPONENT TITLE", reviewStage: "DRAFT",
      home: { canonicalTeamId: "team-f2" }, away: { canonicalTeamId: null },
      operational: { pitchCode: null },
    }] as never);
    vi.mocked(prisma.event.findMany).mockImplementation(args => Promise.resolve(args?.where?.type === "MATCH" ? [
      {
        id: "secret-event",
        tenantId: "tenant-a",
        teamId: "team-f2",
        type: "MATCH",
        status: "SCHEDULED",
        reviewStage: "DRAFT",
        title: "SECRET OPPONENT TITLE",
        startAt: new Date("2026-10-01T10:00:00.000Z"),
        endAt: null,
        allDay: false,
        opponentName: "Opponent FC",
        homeAway: null,
        location: null,
        pitchCode: null,
        team: { name: "F2" },
      },
    ] : []) as never);

    const items = await loadPersonalCalendarEntryProjections({
      tenantId: "tenant-a",
      userId: "user-a",
      personalContext: buildContext(),
      actor,
      timeZone: "Europe/Zurich",
      rangeStart: new Date("2026-10-01T00:00:00.000Z"),
      rangeEnd: new Date("2026-10-31T23:59:59.999Z"),
    });

    expect(prisma.event.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: { tenantId: "tenant-a", type: "MATCH", id: { in: ["secret-event"] } },
    }));
    const serialized = JSON.stringify(items);
    expect(items).toHaveLength(0);
    expect(serialized).not.toContain("SECRET");
    expect(serialized).not.toContain("Opponent");
    expect(serialized).not.toContain("secret-event");
  });

  it("includes authorized relevant team events once", async () => {
    vi.mocked(prisma.trainingSession.findMany).mockResolvedValueOnce([{
      id: "sess-1", teamSeasonId: "ts-f2", trainingSeriesId: "series-1",
      teamSeason: { teamId: "team-f2", team: { orgUnitId: null } },
      trainingSeries: { teamSeasonId: "ts-f2" },
    }] as never);
    vi.mocked(listTrainingSessions).mockResolvedValue([
      {
        id: "sess-1",
        tenantId: "tenant-a",
        trainingSeriesId: "series-1",
        trainingSeriesTitle: "Training Abend",
        teamSeasonId: "ts-f2",
        teamName: "F2",
        date: "2026-10-01",
        weekday: "THURSDAY",
        startAt: "2026-10-01T18:00:00.000Z",
        endAt: "2026-10-01T19:30:00.000Z",
        timezone: "Europe/Zurich",
        status: "SCHEDULED",
        originalDate: "2026-10-01",
        originalStartAt: "2026-10-01T18:00:00.000Z",
        originalEndAt: "2026-10-01T19:30:00.000Z",
        isRescheduled: false,
        dressingRoomOccupancyMode: "DEFAULT",
        dressingRoomBeforeMinutes: null,
        dressingRoomAfterMinutes: null,
        participationResponseDueAt: null,
        participationReminder1At: null,
        participationReminder2At: null,
        participationReminder1PresetKey: null,
        participationReminder2PresetKey: null,
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ]);

    const items = await loadPersonalCalendarEntryProjections({
      tenantId: "tenant-a",
      userId: "user-a",
      personalContext: buildContext(),
      actor: {
        ...actor,
        permissionKeys: [PERMISSIONS.TRAININGS_VIEW],
      },
      timeZone: "Europe/Zurich",
      rangeStart: new Date("2026-10-01T00:00:00.000Z"),
      rangeEnd: new Date("2026-10-31T23:59:59.999Z"),
    });

    expect(items).toHaveLength(1);
    // Canonical calendar uses the team identity, not the old series title.
    expect(items[0].title).toBe("F2");
    expect(items[0].id).toBe("training-session:sess-1");
    expect(items[0].typeLabel).toBe("Training");
    expect(items[0].contextLabel).toBe("F2 · Trainer");
    expect(items[0].sourceType).toBe("TRAINING");
    expect(prisma.trainingSession.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        tenantId: "tenant-a", id: { in: ["sess-1"] },
        teamSeasonId: { in: ["ts-f2"] },
        trainingSeries: expect.objectContaining({ tenantId: "tenant-a" }),
      }),
    }));
  });

  it("returns no team events when user has no personal team relationship", async () => {
    vi.mocked(prisma.event.findMany).mockResolvedValue([
      {
        id: "evt-club",
        tenantId: "tenant-a",
        teamId: "team-other",
        type: "MATCH",
        status: "SCHEDULED",
        reviewStage: "APPROVED",
        title: "Other team match",
        startAt: new Date("2026-10-02T10:00:00.000Z"),
        endAt: null,
        allDay: false,
        opponentName: "Guest",
        homeAway: null,
        location: null,
        pitchCode: null,
        team: { name: "U16" },
      },
    ] as never);

    const items = await loadPersonalCalendarEntryProjections({
      tenantId: "tenant-a",
      userId: "user-admin",
      personalContext: buildContext({ userId: "user-admin", teams: [], hasLinkedPerson: false, personId: null }),
      actor: { ...actor, userId: "user-admin" },
      timeZone: "Europe/Zurich",
      rangeStart: new Date("2026-10-01T00:00:00.000Z"),
      rangeEnd: new Date("2026-10-31T23:59:59.999Z"),
    });

    expect(items).toEqual([]);
    expect(prisma.event.findMany).not.toHaveBeenCalled();
  });
});
