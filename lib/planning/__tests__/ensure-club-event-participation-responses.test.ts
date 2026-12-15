import { beforeEach, describe, expect, it, vi } from "vitest";
import { ensureClubEventParticipationResponses, loadClubEventPlanningParticipants } from "@/lib/planning/load-club-event-planning-participants";

const mocks = vi.hoisted(() => ({
  event: { findFirst: vi.fn() },
  person: { findMany: vi.fn() },
  participationResponse: { findMany: vi.fn(), createMany: vi.fn() },
  resolveClubEventInviteePersonIds: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    event: mocks.event,
    person: mocks.person,
    participationResponse: mocks.participationResponse,
  },
}));

vi.mock("@/lib/events/club-event-participation-audience-service", () => ({
  resolveClubEventInviteePersonIds: (...args: unknown[]) =>
    mocks.resolveClubEventInviteePersonIds(...args),
}));

describe("ensureClubEventParticipationResponses — live population reconciliation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.participationResponse.createMany.mockResolvedValue({ count: 0 });
  });

  it("reuses one audience and response read for 1,000 invitees and retains prior answers", async () => {
    const ids = Array.from({ length: 1000 }, (_, index) => "p" + index);
    mocks.event.findFirst.mockResolvedValue({ id: "evt-1" });
    mocks.resolveClubEventInviteePersonIds.mockResolvedValue(ids);
    mocks.person.findMany.mockResolvedValue(ids.map(id => ({ id, firstName: "QA", lastName: id })));
    mocks.participationResponse.findMany.mockResolvedValue(
      ids.slice(0, -1).map(personId => ({ personId, status: "YES" })),
    );
    const result = await loadClubEventPlanningParticipants("tenant-a", "evt-1", { reconcile: true });
    expect(mocks.resolveClubEventInviteePersonIds).toHaveBeenCalledTimes(1);
    expect(mocks.participationResponse.findMany).toHaveBeenCalledTimes(1);
    expect(result.people).toHaveLength(1000);
    expect(result.people[0].participationStatus).toBe("YES");
    expect(result.people[999].participationStatus).toBe("OPEN");
    expect(mocks.participationResponse.createMany).toHaveBeenCalledWith({
      data: [{ tenantId: "tenant-a", eventId: "evt-1", personId: "p999",
        status: "OPEN", eventKind: "CLUB_EVENT", teamSeasonId: null }],
      skipDuplicates: true,
    });
  });

  it("does not load or reconcile another tenant's event", async () => {
    mocks.event.findFirst.mockResolvedValue(null);
    await loadClubEventPlanningParticipants("tenant-b", "evt-1", { reconcile: true });
    expect(mocks.event.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { tenantId: "tenant-b", id: "evt-1", type: "OTHER" },
    }));
    expect(mocks.resolveClubEventInviteePersonIds).not.toHaveBeenCalled();
    expect(mocks.participationResponse.createMany).not.toHaveBeenCalled();
  });

  it("creates OPEN rows for newly resolved structural invitees after publish", async () => {
    mocks.resolveClubEventInviteePersonIds.mockResolvedValue(["p1", "p2", "p3", "p4"]);
    mocks.participationResponse.findMany.mockResolvedValue([
      { personId: "p1" },
      { personId: "p2" },
      { personId: "p3" },
    ]);

    await ensureClubEventParticipationResponses("tenant-a", "evt-1");

    expect(mocks.participationResponse.createMany).toHaveBeenCalledWith({
      data: [
        {
          tenantId: "tenant-a",
          personId: "p4",
          eventKind: "CLUB_EVENT",
          eventId: "evt-1",
          teamSeasonId: null,
          status: "OPEN",
        },
      ],
      skipDuplicates: true,
    });
  });

  it("does not create rows for persons no longer in live invitee population", async () => {
    mocks.resolveClubEventInviteePersonIds.mockResolvedValue(["p1", "p3"]);
    mocks.participationResponse.findMany.mockResolvedValue([
      { personId: "p1" },
      { personId: "p2" },
      { personId: "p3" },
    ]);

    await ensureClubEventParticipationResponses("tenant-a", "evt-1");

    expect(mocks.participationResponse.createMany).not.toHaveBeenCalled();
  });
});
