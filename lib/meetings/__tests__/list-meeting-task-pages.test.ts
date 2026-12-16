import { TaskContextType } from "@prisma/client";
import { describe, expect, it, vi, beforeEach } from "vitest";
import { TaskForbiddenError } from "@/lib/tasks/errors";
import type { TaskServiceContext } from "@/lib/tasks/types";
import { listMeetingTaskPages } from "../list-meeting-task-pages";

const read = vi.hoisted(() => vi.fn());
vi.mock("@/lib/tasks/list-tasks-for-context", () => ({ listTasksForContext: read }));
const ctx = { tenantId: "qa", userId: "qa-user" } as TaskServiceContext;
beforeEach(() => { read.mockReset(); });

describe("meeting task pages", () => {
  it.each([TaskContextType.MEETING, TaskContextType.MEETING_DECISION] as const)(
    "preserves visibility context and order beyond 100 tasks for %s", async type => {
      const tasks = Array.from({length: 101}, (_, i) => ({ id: String(i) }));
      read.mockResolvedValueOnce({ tasks: tasks.slice(0, 50), hasMore: true, nextCursor: "a" })
        .mockResolvedValueOnce({ tasks: tasks.slice(50, 100), hasMore: true, nextCursor: "b" })
        .mockResolvedValueOnce({ tasks: tasks.slice(100), hasMore: false, nextCursor: null });
      expect(await listMeetingTaskPages(ctx, type, "one")).toEqual(tasks);
      expect(read.mock.calls).toEqual([{}, {cursor:"a"}, {cursor:"b"}].map(extra =>
        [ctx, type, "one", {limit:50, rootsOnly:false, ...extra}]));
    },
  );
  it("does not return a partial snapshot after access is revoked", async () => {
    read.mockResolvedValueOnce({tasks:[{id:"a"}], hasMore:true, nextCursor:"next"})
      .mockRejectedValueOnce(new TaskForbiddenError());
    await expect(listMeetingTaskPages(ctx, "MEETING", "one")).rejects.toThrow(TaskForbiddenError);
  });
  it("rejects a stuck cursor", async () => {
    read.mockResolvedValue({tasks:[], hasMore:true, nextCursor:"same"});
    await expect(listMeetingTaskPages(ctx, "MEETING", "one")).rejects.toThrow(/advance/);
    expect(read).toHaveBeenCalledTimes(2);
  });
});
