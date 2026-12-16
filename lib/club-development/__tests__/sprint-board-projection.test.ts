import { expect, it, vi } from "vitest";
import { loadSprintBoard } from "../sprints/sprint-board";
import type { TaskServiceContext } from "@/lib/tasks/types";

const reads = vi.hoisted(() => ({
  memberships: vi.fn(async () => [{ taskId: "visible" }, { taskId: "hidden" }]),
  tasks: vi.fn(async () => [{ id: "visible", title: "Training", assignees: [], status: "OPEN" }]),
  scope: vi.fn(() => ({ tenantId: "qa", id: "visible" })),
  labels: vi.fn(async () => new Map([["visible", { targetTitle: "Goal" }]])),
  children: vi.fn(async () => new Map([["visible", { hasChildRollup: true, completedCount: 1, totalCount: 2 }]])),
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: {
  developmentSprintTaskMembership: { findMany: reads.memberships },
  task: { findMany: reads.tasks },
} }));
vi.mock("../sprints/sprint-task-visibility", () => ({ taskIdsPassingReadWhere: reads.scope }));
vi.mock("../sprints/sprint-task-assignee", () => ({ mapTaskAssigneeRowsToViewModels: async () => [] }));
vi.mock("../vereinsentwicklung-task-context-labels", () => ({ loadTaskContextLabelBundles: reads.labels }));
vi.mock("../task-child-rollup-progress", () => ({ loadTaskChildRollupProgressMap: reads.children }));

it("retains club and task visibility in both views and skips unused planning reads only on the board", async () => {
  const ctx = { tenantId: "qa", userId: "actor", permissionKeys: [] } as TaskServiceContext;
  const cards = await loadSprintBoard(ctx, "phase", "cards");
  expect(reads.labels).not.toHaveBeenCalled();
  expect(reads.children).not.toHaveBeenCalled();
  expect(cards.columns.OPEN).toHaveLength(1);
  expect(cards.columns.OPEN[0]).toMatchObject({ taskId: "visible", title: "Training", targetTitle: null });
  const full = await loadSprintBoard(ctx, "phase");
  expect(full.columns.OPEN[0]).toMatchObject({ targetTitle: "Goal", progressCompletedCount: 1, progressTotalCount: 2 });
  expect(reads.children).toHaveBeenCalledWith(ctx, ["visible"]);
  for (const call of [1, 2]) {
    expect(reads.memberships).toHaveBeenNthCalledWith(call, expect.objectContaining({
      where: { tenantId: "qa", sprintId: "phase", removedAt: null },
    }));
    expect(reads.scope).toHaveBeenNthCalledWith(call, ctx, { id: { in: ["visible", "hidden"] } });
    expect(reads.tasks).toHaveBeenNthCalledWith(call, expect.objectContaining({ where: { tenantId: "qa", id: "visible" } }));
  }
});
