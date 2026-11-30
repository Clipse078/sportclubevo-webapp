import { describe, expect, it } from "vitest";
import { classifyMatchDayEvent } from "../sfv-spieldetails-events";
import {
  buildSfvSpieldetailsFullMockPayload,
  buildSfvSpieldetailsPartialMockPayload,
} from "../__fixtures__/sfv-spieldetails-mock-payloads";

describe("sfv-spieldetails-events", () => {
  it("classifies goals and cards from eventTypeName (OpenAPI — mock only)", () => {
    expect(
      classifyMatchDayEvent({
        eventTypeName: "Tor",
        substitutePlayerId: 0,
      } as never),
    ).toBe("goal");
    expect(
      classifyMatchDayEvent({
        eventTypeName: "Gelbe Karte",
        substitutePlayerId: 0,
      } as never),
    ).toBe("card");
  });

  it("orders timeline chronologically", () => {
    const full = buildSfvSpieldetailsFullMockPayload();
    expect(full.timeline[0]?.minuteLabel).toBe("12'");
    expect(full.timeline[full.timeline.length - 1]?.minuteLabel).toBe("70'");
    const keys = full.timeline.map((row) => row.sortKey);
    expect([...keys].sort((a, b) => a - b)).toEqual(keys);
  });

  it("derives running score on goals and labels verified substitutions Rein/Raus", () => {
    const full = buildSfvSpieldetailsFullMockPayload();
    const firstGoal = full.timeline.find((row) => row.kind === "goal");
    expect(firstGoal?.scoreAfterLabel).toBe("1:0");
    const sub = full.timeline.find((row) => row.kind === "substitution");
    expect(sub?.primaryText).toContain("(Rein)");
    expect(sub?.primaryText).toContain("(Raus)");
  });

  it("maps goals for both sides in the full mock payload", () => {
    const full = buildSfvSpieldetailsFullMockPayload();
    const sides = new Set(full.goals.map((goal) => goal.side));
    expect(sides.has("HOME")).toBe(true);
    expect(sides.has("AWAY")).toBe(true);
  });

  it("partial payload marks event sections unavailable", () => {
    const partial = buildSfvSpieldetailsPartialMockPayload();
    expect(partial.sectionStatus.bench).toBe("unavailable");
    expect(partial.sectionStatus.goals).toBe("unavailable");
    expect(partial.sectionStatus.starters).toBe("available");
    expect(partial.loadState).toBe("partial");
  });
});