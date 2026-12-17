import { expect, it } from "vitest";
import { goalListPayload, readGoalList } from "../goal-list-payload";

it("preserves goal order and every detail across a JSON round trip", () => {
  const goals = Array.from({ length: 1000 }, (_, i) => ({
    id: String(i), createdAt: "2026-12-17", title: "Ziel " + i, status: "ACTIVE",
    publicReference: null, responsibleLabel: i ? null : "Test Person", orgUnitLabel: null,
    outcomeProgressPercent: i ? null : 0, linkedInitiativeCount: i ? 0 : 2,
    deliveryProgressPercent: null, deliveryProgressCaption: "Noch keine Aufgaben",
    linkedClubStrategyId: null, linkedClubStrategyTitle: null, metrics: [],
    outcomeProgressUnknownReason: null, deliveryProgressUnknownReason: i ? null : "Offen",
  }));
  const small = goals.slice(0, 20);
  expect(goalListPayload(small)).toBe(small);
  const packed = JSON.stringify(goalListPayload(goals));
  expect(readGoalList(JSON.parse(packed))).toStrictEqual(goals);
  expect(packed.length).toBeLessThan(JSON.stringify(goals).length * 0.5);
});
