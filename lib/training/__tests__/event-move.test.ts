import { beforeEach, describe, expect, it, vi } from "vitest";
import { requestEventMove, decideMove } from "../training-move-requests";
import type { EventMoveSource } from "../event-move-source";

const { read, check, create, write, decide, find, count, notify } = vi.hoisted(() => ({
  read: vi.fn(), check: vi.fn(), create: vi.fn(), write: vi.fn(), decide: vi.fn(),
  find: vi.fn(), count: vi.fn(), notify: vi.fn(),
}));
vi.mock("../event-move-source", () => ({ eventMoveSource: read }));
vi.mock("../training-availability", () => ({ MoveError: class extends Error {}, trainingAvailability: check }));
vi.mock("@/lib/dashboard/read-model/invalidate-audience", () => ({
  notifyPersonalDashboardForSportingEvent: notify, notifyPersonalDashboardForClubEventAudience: notify,
}));
vi.mock("@/lib/db/prisma", () => {
  const tx = { trainingMoveRequest: { findFirst: find, create, count, updateMany: decide },
    event: { updateMany: write }, userRole: { findFirst: vi.fn(async () => ({ id: "role" })) }, $queryRaw: vi.fn() };
  return { prisma: { ...tx, $transaction: (fn: (db: typeof tx) => unknown) => fn(tx) } };
});

describe.each(["club","tournament"] as const)("%s approval", kind => {
  const start = new Date("2034-08-08T12:00:00Z"), end = new Date(+start+7200000);
  const next = new Date(+start+86400000), finish = new Date(+end+86400000);
  const type = kind === "club" ? "OTHER" : "TOURNAMENT";
  const s = { id:"e", kind, start, end, updatedAt:start, timezone:"Europe/Zurich",
    event:{id:"e", type, title:"Final", meetingTime:new Date(+start-1800000)} } as EventMoveSource;
  const apply = () => decideMove("tenant","coordinator","r","APPROVED");
  beforeEach(async () => {
    vi.resetAllMocks();
    check.mockResolvedValue({busy:[],resources:["P1"],after:0});
    read.mockResolvedValue(s);
    count.mockResolvedValue(0);
    write.mockResolvedValue({count:1});
    decide.mockResolvedValue({count:1});
    await requestEventMove("tenant","owner",s,next,finish);
    find.mockResolvedValue({...create.mock.calls[0][0].data,id:"r",status:"PENDING"});
  });
  it("preserves the original until approval and moves the meeting offset",async () => {
    expect(create.mock.calls[0][0].data.sessionId).toBe(kind+":e");
    expect(write).not.toHaveBeenCalled();
    await apply();
    expect(read).toHaveBeenCalledWith("tenant","e","owner",kind);
    expect(write).toHaveBeenCalledWith({where:expect.objectContaining({tenantId:"tenant",type,id:"e",updatedAt:start}),
      data:{startAt:next,endAt:finish,meetingTime:new Date(+next-1800000)}});
    expect(notify).toHaveBeenCalledWith("tenant","e");
  });
  it("refuses changed duration, self approval, stale booking and late conflicts",async () => {
    await expect(requestEventMove("tenant","owner",s,next,new Date(+finish+1))).rejects.toThrow();
    await expect(decideMove("tenant","owner","r","APPROVED")).rejects.toThrow();
    read.mockResolvedValueOnce({...s,updatedAt:end});
    await expect(apply()).rejects.toThrow();
    check.mockResolvedValueOnce({busy:[{start:+next,end:+finish,reason:"room"}],resources:["P1"],after:0});
    await expect(apply()).rejects.toThrow(/Garderobe/);
    expect(write).not.toHaveBeenCalled();
    expect(decide).not.toHaveBeenCalled();
  });
  it("leaves times untouched for rejection and withdrawal", async()=>{
    await decideMove("tenant","coordinator","r","REJECTED");
    await decideMove("tenant","owner","r","WITHDRAWN");
    expect(write).not.toHaveBeenCalled();
    expect(decide).toHaveBeenCalledTimes(2);
  });
});
