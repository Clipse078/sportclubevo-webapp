import { beforeEach, expect, it, vi } from "vitest";
import { flattenBoardCards } from "../sprints/board-columns-client";
import { patchDevelopmentSprintMetadata } from "../sprints/sprint-lifecycle";
import type { SprintBoardCard } from "../sprints/sprint-board";

const phase = vi.hoisted(() => ({ findFirst: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { developmentSprint: phase } }));

beforeEach(() => {
  vi.clearAllMocks();
  phase.findFirst.mockResolvedValue({
    id: "qa", status: "PLANNED", startsAt: new Date("2027-04-03"), endsAt: new Date("2027-04-09"),
  });
});

it("shows all five board states in workflow order, including waiting and cancelled", () => {
  const row = (status: string) => [{ status } as SprintBoardCard];
  const tasks = flattenBoardCards({ columns: {
    CANCELLED: row("CANCELLED"), DONE: row("DONE"), WAITING: row("WAITING"),
    OPEN: row("OPEN"), IN_PROGRESS: row("IN_PROGRESS"),
  } });
  expect(tasks?.map((t) => t.status)).toEqual(["OPEN", "IN_PROGRESS", "WAITING", "DONE", "CANCELLED"]);
  expect(flattenBoardCards({ columns: {} })).toBeNull();
});

it.each([
  { title: "  " },
  { endsAt: new Date("2027-04-02") },
  { startsAt: new Date("2027-04-10") },
  { startsAt: new Date("invalid") },
])("rejects invalid metadata before activating or changing a phase", async (patch) => {
  await expect(patchDevelopmentSprintMetadata("club", "qa", { ...patch, status: "ACTIVE" }))
    .rejects.toThrow(/Titel|Zeitraum/);
  expect(phase.update).not.toHaveBeenCalled();
});

it("allows clearing dates and a phase lasting one day", async () => {
  await patchDevelopmentSprintMetadata("club", "qa", { startsAt: null });
  await patchDevelopmentSprintMetadata("club", "qa", { startsAt: new Date("2027-04-09") });
  expect(phase.update).toHaveBeenCalledTimes(2);
});
