import { describe, expect, it, vi, beforeEach } from "vitest";
import { Prisma, TaskStatus, type Task } from "@prisma/client";
import { PERMISSIONS } from "@/lib/permissions/permissions";

vi.mock("@/lib/db/prisma", () => ({
  prisma: {
    $transaction: vi.fn(async (fn) => fn(prisma)),
    $queryRaw: vi.fn(),
    task: {
      count: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

vi.mock("../visibility", () => ({
  loadAuthorizedParentTaskRefs: vi.fn().mockResolvedValue(new Map()),
}));

import { prisma } from "@/lib/db/prisma";
import {
  DASHBOARD_OPEN_TASK_CANDIDATE_CAP,
  listMyOpenTasksForPersonalActions,
  loadMyOpenTaskSnapshot,
} from "../my-open-tasks-personal-actions";

const ctx = {
  tenantId: "tenant-a",
  userId: "user-a",
  permissionKeys: [PERMISSIONS.TASKS_VIEW],
};

// Prisma delegates are typed as complete rows in a mock even when a
// select returns the deliberately minimal projection exercised here.
function mockSelectedTasks(rows: Pick<Task, "id" | "title" | "status" | "priority" | "dueAt" | "createdAt" | "parentTaskId">[]) {
  vi.mocked(prisma.task.findMany).mockResolvedValue(rows as Task[]);
}

beforeEach(() => {
  vi.clearAllMocks();
});

describe("SCE-HOTFIX-LOGIN-01 R6 — listMyOpenTasksForPersonalActions", () => {
  it("uses minimal findMany (no TASK_AUTH_INCLUDE) and applies take limit", async () => {
    vi.mocked(prisma.task.count).mockResolvedValue(2);
    mockSelectedTasks([
      {
        id: "t1",
        title: "A",
        status: TaskStatus.OPEN,
        priority: "NORMAL",
        dueAt: new Date("2026-09-20T00:00:00.000Z"),
        createdAt: new Date("2026-09-01T00:00:00.000Z"),
        parentTaskId: null,
      },
      {
        id: "t2",
        title: "B",
        status: TaskStatus.IN_PROGRESS,
        priority: "HIGH",
        dueAt: new Date("2026-09-25T00:00:00.000Z"),
        createdAt: new Date("2026-09-02T00:00:00.000Z"),
        parentTaskId: null,
      },
    ]);

    const rows = await listMyOpenTasksForPersonalActions(ctx, {
      limit: 5,
      now: new Date("2026-09-24T12:00:00.000Z"),
    });

    expect(rows).toHaveLength(2);
    expect(rows[0].assignees).toEqual([]);
    expect(prisma.task.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        select: expect.objectContaining({
          id: true,
          title: true,
          dueAt: true,
          createdAt: true,
          parentTaskId: true,
        }),
      }),
    );
    expect(prisma.task.findMany).not.toHaveBeenCalledWith(
      expect.objectContaining({ include: expect.anything() }),
    );
  });

  it("bounds candidate load when open task count exceeds cap", async () => {
    vi.mocked(prisma.task.count).mockResolvedValue(DASHBOARD_OPEN_TASK_CANDIDATE_CAP + 50);
    vi.mocked(prisma.task.findMany).mockResolvedValue([]);

    await listMyOpenTasksForPersonalActions(ctx, {
      limit: 5,
      now: new Date("2026-09-24T12:00:00.000Z"),
    });

    expect(prisma.task.findMany).toHaveBeenCalledTimes(4);
    for (const call of vi.mocked(prisma.task.findMany).mock.calls) {
      expect(call[0]?.take).toBeDefined();
    }
  });
});

describe("CR083 current task snapshot", () => {
  it("uses the same tenant/assignee/status predicate and one consistent snapshot", async () => {
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ count: 251, overdueCount: 12, dueTodayCount: 6 }]);
    mockSelectedTasks([{
      id: "urgent", title: "Urgent", status: TaskStatus.IN_PROGRESS,
      priority: "HIGH", dueAt: new Date("2026-12-01"), createdAt: new Date("2026-11-01"),
      parentTaskId: "restricted-parent",
    }]);
    const todayStart = new Date("2026-12-28T23:00:00Z");
    const tomorrowStart = new Date("2026-12-29T23:00:00Z");
    const snapshot = await loadMyOpenTaskSnapshot(ctx, 5, { todayStart, tomorrowStart });
    const where = {
      tenantId: "tenant-a", assignees: { some: { userId: "user-a", tenantId: "tenant-a" } },
      status: { in: [TaskStatus.OPEN, TaskStatus.IN_PROGRESS] },
    };
    expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    });
    expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(prisma.$queryRaw).toHaveBeenCalledWith(
      expect.arrayContaining([expect.stringContaining('COUNT(*) FILTER')]),
      todayStart, todayStart, tomorrowStart, ctx.tenantId, TaskStatus.OPEN, TaskStatus.IN_PROGRESS, ctx.tenantId, ctx.userId,
    );
    expect(prisma.task.count).not.toHaveBeenCalled();
    expect(prisma.task.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.task.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where, take: 5, orderBy: [
        { dueAt: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }, { id: "asc" },
      ],
    }));
    expect(snapshot).toMatchObject({ count: 251, overdueCount: 12, dueTodayCount: 6 });
    expect(snapshot.tasks[0]).toMatchObject({
      id: "urgent", status: TaskStatus.IN_PROGRESS, parentTask: null,
    });
  });
});
