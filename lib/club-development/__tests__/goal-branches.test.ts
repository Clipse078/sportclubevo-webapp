import { expect, it } from "vitest";
import { goalBranches } from "../goal-branches";

it("keeps shared goals once per visible strategy and retains goals without a visible strategy", () => {
  const shared = { id: "shared", linkedClubStrategyId: "a" };
  const direct = { id: "direct", linkedClubStrategyId: "b" };
  const hidden = { id: "standalone", linkedClubStrategyId: "private" };
  const result = goalBranches([
    { id: "a", title: "A", focusTargetIds: ["shared", "invisible"] },
    { id: "b", title: "B", focusTargetIds: ["shared"] },
  ], [direct, shared, hidden]);
  expect(result.branches.map(b => b.goals)).toEqual([[shared], [direct, shared]]);
  expect(result.independent).toEqual([hidden]);
  expect(goalBranches([], [direct]).independent).toEqual([direct]);
});
