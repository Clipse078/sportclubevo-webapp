import { beforeEach, describe, expect, it, vi } from "vitest";
import { notifyPersonalDashboardForClubEventAudience } from "@/lib/dashboard/read-model/invalidate-audience";

const mocks = vi.hoisted(() => ({
  entries: vi.fn(), people: vi.fn(), membership: vi.fn(), invalidate: vi.fn(async () => {}),
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    eventParticipationAudienceEntry: { findMany: mocks.entries },
    person: { findMany: mocks.people },
    tenantMembership: { findMany: mocks.membership },
  },
}));
vi.mock("@/lib/dashboard/read-model/invalidate", () => ({
  notifyPersonalDashboardDomainMutation: mocks.invalidate,
}));

describe("club-event audience cache refresh", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.entries.mockResolvedValue([]);
    mocks.people.mockImplementation(async ({ where }: { where: { id: { in: string[] } } }) =>
      where.id.in.filter(id => id !== "foreign").map(id => ({ userId: "u-" + id })));
    mocks.membership.mockImplementation(async ({ where }: { where: { userId: { in: string[] } } }) =>
      where.userId.in.map(userId => ({ userId })));
  });
  it("refreshes a removed participant even when the current audience is empty", async () => {
    await notifyPersonalDashboardForClubEventAudience("club","event", [
      {kind:"PERSON",personId:"removed",teamId:null,orgUnitId:null,roleId:null},
    ]);
    expect(mocks.entries.mock.calls[0]?.[0].where).toMatchObject({
      tenantId:"club",eventId:{in:["event"]},event:{tenantId:"club",type:"OTHER",tenant:{status:"ACTIVE"}},
    });
    // Archived cases must still refresh their former participants.
    expect(mocks.entries.mock.calls[0]?.[0].where.event).not.toHaveProperty("status");
    expect(mocks.people.mock.calls[0]?.[0].where).toMatchObject({tenantId:"club",id:{in:["removed"]}});
    expect(mocks.invalidate).toHaveBeenCalledWith({tenantId:"club",userId:"u-removed"});
  });
  it("deduplicates current and previous targets and rechecks live tenant membership", async () => {
    const entry = {kind:"PERSON",personId:"current",teamId:null,orgUnitId:null,roleId:null};
    mocks.entries.mockResolvedValue([entry]);
    await notifyPersonalDashboardForClubEventAudience("club","event", [entry,{...entry,personId:"foreign"}]);
    expect(mocks.membership.mock.calls[0]?.[0].where).toMatchObject({
      tenantId:"club",isActive:true,user:{isActive:true},tenant:{status:"ACTIVE"},
    });
    expect(mocks.invalidate).toHaveBeenCalledTimes(1);
    expect(mocks.invalidate).toHaveBeenCalledWith({tenantId:"club",userId:"u-current"});
  });
});
