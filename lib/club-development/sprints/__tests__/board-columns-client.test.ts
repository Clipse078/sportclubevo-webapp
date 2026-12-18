import { expect, it } from "vitest";
import { retainPhaseSelection } from "../board-columns-client";

it("keeps bulk move order and removes absent, completed and cancelled tasks", () => {
  const previous = new Set(["b", "a", "missing", "done", "cancelled"]);
  const result = retainPhaseSelection(previous, [
    { taskId: "a", status: "OPEN" },
    { taskId: "new", status: "OPEN" },
    { taskId: "done", status: "DONE" },
    { taskId: "cancelled", status: "CANCELLED" },
    { taskId: "b", status: "IN_PROGRESS" },
  ]);
  expect([...result]).toEqual(["b", "a"]);
  expect(previous.size).toBe(5);
});

it("checks 1,000 tasks once and reuses unchanged selection", () => {
  let reads = 0;
  const ids = new Set(Array.from({ length: 1000 }, (_, index) => String(index)));
  const rows = [...ids].reverse().map((taskId) => ({
    get taskId() { reads++; return taskId; },
    status: "OPEN" as const,
  }));
  expect(retainPhaseSelection(ids, rows)).toBe(ids);
  expect(reads).toBeLessThanOrEqual(2000);
  const empty = new Set<string>();
  expect(retainPhaseSelection(empty, rows)).toBe(empty);
});
