import { describe, expect, it, vi, beforeEach } from "vitest";
import { TaskContextType, TaskStatus } from "@prisma/client";

const mocks = vi.hoisted(() => ({
  taskFindMany: vi.fn(),
  meetingAgendaItemFindMany: vi.fn(),
  meetingDecisionFindMany: vi.fn(),
  initiativeUpdateMany: vi.fn(),
}));

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    task: { findMany: mocks.taskFindMany },
    meetingAgendaItem: { findMany: mocks.meetingAgendaItemFindMany },
    meetingDecision: { findMany: mocks.meetingDecisionFindMany },
    initiative: { updateMany: mocks.initiativeUpdateMany },
  },
}));

import { computeInitiativeProgressSnapshot, computeInitiativeProgressSnapshots } from "../initiative-progress";

describe("SCE-TASK-01 initiative progress", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.meetingAgendaItemFindMany.mockResolvedValue([]);
    mocks.meetingDecisionFindMany.mockResolvedValue([]);
  });

  it("batches 1000 initiatives with shared tasks and tenant-scoped decisions in three reads", async () => {
    mocks.meetingAgendaItemFindMany.mockResolvedValue([{ id: "a", initiativeId: "i1" }]);
    mocks.meetingDecisionFindMany.mockResolvedValue([{ id: "d", sourceAgendaItemId: "a" }]);
    mocks.taskFindMany.mockResolvedValue([
      { id: "shared", contextType: "MEETING_DECISION", contextId: "d", primaryInitiativeId: "i2", status: TaskStatus.DONE },
      { id: "once", contextType: "INITIATIVE", contextId: "i2", primaryInitiativeId: "i2", status: TaskStatus.OPEN },
    ]);
    const result = await computeInitiativeProgressSnapshots("club", Array.from({ length: 1000 }, (_, i) => "i" + i));
    expect(result.size).toBe(1000);
    expect(result.get("i1")?.progress).toBe(100);
    expect(result.get("i2")?.progress).toBe(50);
    expect(result.get("i3")?.eligibleCount).toBe(0);
    for (const read of [mocks.meetingAgendaItemFindMany, mocks.meetingDecisionFindMany]) {
      expect(read).toHaveBeenCalledTimes(1);
      expect(read.mock.calls[0][0].where.meeting.tenantId).toBe("club");
    }
    expect(mocks.taskFindMany).toHaveBeenCalledTimes(1);
    expect(mocks.taskFindMany.mock.calls[0][0].where).toMatchObject({ tenantId: "club", status: { not: TaskStatus.CANCELLED } });
  });

  it("counts subtasks instead of parent for initiative-linked work", async () => {
    mocks.taskFindMany.mockResolvedValue([
      {
        id: "parent",
        status: TaskStatus.OPEN,
        parentTaskId: null,
      },
      {
        id: "child-a",
        status: TaskStatus.DONE,
        parentTaskId: "parent",
      },
      {
        id: "child-b",
        status: TaskStatus.OPEN,
        parentTaskId: "parent",
      },
    ]);

    const snap = await computeInitiativeProgressSnapshot("tenant-1", "init-1");
    expect(snap.eligibleCount).toBe(2);
    expect(snap.completedCount).toBe(1);
    expect(snap.progress).toBe(50);
    expect(snap.taskIds.sort()).toEqual(["child-a", "child-b"].sort());
  });

  it("preserves CD-03 zero progress when no eligible tasks", async () => {
    mocks.taskFindMany.mockResolvedValue([]);
    const snap = await computeInitiativeProgressSnapshot("tenant-1", "init-1");
    expect(snap.progress).toBe(0);
    expect(snap.eligibleCount).toBe(0);
  });

  it("deduplicates meeting-decision and initiative contexts by task id", async () => {
    mocks.meetingAgendaItemFindMany.mockResolvedValue([{ id: "agenda-1" }]);
    mocks.meetingDecisionFindMany.mockResolvedValue([{ id: "dec-1" }]);
    mocks.taskFindMany.mockResolvedValue([
      {
        id: "solo",
        status: TaskStatus.DONE,
        parentTaskId: null,
        contextType: TaskContextType.INITIATIVE,
      },
    ]);

    const snap = await computeInitiativeProgressSnapshot("tenant-1", "init-1");
    expect(snap.eligibleCount).toBe(1);
    expect(snap.progress).toBe(100);
  });
});
