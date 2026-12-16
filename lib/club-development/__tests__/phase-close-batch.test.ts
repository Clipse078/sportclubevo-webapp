import { beforeEach, expect, it, vi } from "vitest";
import { closeDevelopmentSprint } from "../sprints/sprint-close-service";

const tx = vi.hoisted(() => ({
  developmentSprint: { findFirst: vi.fn(), findMany: vi.fn(), update: vi.fn() },
  developmentSprintTaskMembership: { findMany: vi.fn(), updateMany: vi.fn(), createMany: vi.fn() },
  task: { findMany: vi.fn() },
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { $transaction: async (fn: (client: typeof tx) => unknown) => fn(tx) },
}));
const links = tx.developmentSprintTaskMembership;
const phases = tx.developmentSprint;
const tasks = Array.from({ length: 100 }, (_, i) => ({ id: String(i), title: "Planung", status: "OPEN" }));
const input = {
  goalResult: "PARTLY_ACHIEVED",
  defaultUnfinishedDisposition: "BACKLOG",
  taskDestinations: tasks.map(({ id }) => ({ taskId: id, disposition: "FUTURE_SPRINT" as const, moveToSprintId: "b" })),
} as const;

beforeEach(() => {
  vi.resetAllMocks();
  phases.findFirst.mockResolvedValue({ id: "a", status: "ACTIVE" });
  phases.findMany.mockResolvedValue([{ id: "b", status: "PLANNED" }]);
  tx.task.findMany.mockResolvedValue(tasks);
  links.findMany.mockResolvedValueOnce(tasks.map(({ id }) => ({ taskId: id }))).mockResolvedValue([]);
  links.updateMany.mockResolvedValue({ count: 100 });
});

it("moves 100 tasks together and reads the destination only once", async () => {
  const result = await closeDevelopmentSprint("club", "a", input);
  expect(result.unfinishedCount).toBe(100);
  expect(phases.findMany).toHaveBeenCalledTimes(1);
  expect(phases.findMany.mock.calls[0][0].where).toEqual({ tenantId: "club", id: { in: ["b"] } });
  expect(links.updateMany).toHaveBeenCalledTimes(1);
  expect(links.findMany).toHaveBeenCalledTimes(2);
  expect(links.createMany).toHaveBeenCalledTimes(1);
  expect(links.createMany.mock.calls[0][0].data).toHaveLength(100);
  expect(links.createMany.mock.calls[0][0].data[0]).toMatchObject({
    tenantId: "club", sprintId: "b", addedAfterSprintStart: false,
  });
});

it("keeps backlog, retained and carried tasks separate", async () => {
  links.updateMany.mockResolvedValue({ count: 99 });
  await closeDevelopmentSprint("club", "a", { ...input, taskDestinations: [
    input.taskDestinations[0], { taskId: "2", disposition: "RETAIN_HISTORICAL" },
  ] });
  expect(links.updateMany.mock.calls[0][0].where.taskId.in).not.toContain("2");
  expect(links.createMany.mock.calls[0][0].data).toHaveLength(1);
});

it.each([[], [{ id: "b", status: "COMPLETED" }]].map((rows) => ({ rows })))(
  "rejects unavailable destinations before writes", async ({ rows }) => {
    phases.findMany.mockResolvedValue(rows);
    await expect(closeDevelopmentSprint("club", "a", input)).rejects.toThrow();
    expect(links.updateMany).not.toHaveBeenCalled();
    expect(phases.update).not.toHaveBeenCalled();
  },
);

it("stops if source assignments changed", async () => {
  links.updateMany.mockResolvedValue({ count: 99 });
  await expect(closeDevelopmentSprint("club", "a", input)).rejects.toThrow(/Zuordnung/);
  expect(phases.update).not.toHaveBeenCalled();
});

it("returns a retryable message on concurrent writes", async () => {
  phases.update.mockRejectedValue({ code: "P2034" });
  await expect(closeDevelopmentSprint("club", "a", input)).rejects.toThrow(/gleichzeitig/);
  expect(links.createMany).not.toHaveBeenCalled();
});

it("retains cancelled tasks in history while transferring waiting tasks", async () => {
  tx.task.findMany.mockResolvedValue([{ ...tasks[0], status: "CANCELLED" }, { ...tasks[1], status: "WAITING" }, ...tasks.slice(2)]);
  links.updateMany.mockResolvedValue({ count: 99 });
  const result = await closeDevelopmentSprint("club", "a", input);
  expect(result.snapshot.unfinishedTasks[0]).toMatchObject({ disposition: "RETAIN_HISTORICAL", moveToSprintId: null });
  expect(links.createMany.mock.calls[0][0].data).toHaveLength(99);
  expect(links.createMany.mock.calls[0][0].data[0].taskId).toBe("1");
});
