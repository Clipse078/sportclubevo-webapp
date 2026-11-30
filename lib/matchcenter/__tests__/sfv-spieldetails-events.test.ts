import { describe, expect, it } from "vitest";
import {
  classifyMatchDayEvent,
  formatMatchEventMinute,
  isGoalFeedCompleteForFinalScore,
  withVerifiedRunningScores,
} from "../sfv-spieldetails-events";
import {
  buildSfvSpieldetailsFullMockPayload,
  buildSfvSpieldetailsPartialMockPayload,
  SFV_SPIELDETAILS_FULL_MOCK_FINAL_SCORE,
} from "../__fixtures__/sfv-spieldetails-mock-payloads";

describe("sfv-spieldetails-events", () => {
  it("formats stoppage time with football minute prime", () => {
    expect(
      formatMatchEventMinute({
        minute: 45,
        additionalMinute: 2,
        seconds: 0,
      } as never),
    ).toBe("45+2′");
  });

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
    expect(full.timeline[0]?.minuteLabel).toBe("12′");
    expect(full.timeline[full.timeline.length - 1]?.minuteLabel).toBe("88′");
    const keys = full.timeline.map((row) => row.sortKey);
    expect([...keys].sort((a, b) => a - b)).toEqual(keys);
  });

  it("labels verified substitutions Rein/Raus on the raw timeline", () => {
    const full = buildSfvSpieldetailsFullMockPayload();
    const sub = full.timeline.find((row) => row.kind === "substitution");
    expect(sub?.primaryText).toContain("(Rein)");
    expect(sub?.primaryText).toContain("(Raus)");
  });

  it("full mock goal feed reconciles with the 2:1 final score constant", () => {
    const full = buildSfvSpieldetailsFullMockPayload();
    expect(
      isGoalFeedCompleteForFinalScore(
        full.goals,
        SFV_SPIELDETAILS_FULL_MOCK_FINAL_SCORE.home,
        SFV_SPIELDETAILS_FULL_MOCK_FINAL_SCORE.away,
      ),
    ).toBe(true);
    expect(full.goals.filter((g) => g.side === "HOME")).toHaveLength(2);
    expect(full.goals.filter((g) => g.side === "AWAY")).toHaveLength(1);
  });

  it("withVerifiedRunningScores attaches labels only when the feed matches the final result", () => {
    const full = buildSfvSpieldetailsFullMockPayload();
    const verified = withVerifiedRunningScores(full.timeline, full.goals, 2, 1);
    const firstGoal = verified.find((row) => row.kind === "goal");
    expect(firstGoal?.scoreAfterLabel).toBe("1:0");

    const misleading = withVerifiedRunningScores(full.timeline, full.goals, 3, 1);
    expect(misleading.every((row) => row.scoreAfterLabel == null)).toBe(true);
  });

  it("withVerifiedRunningScores omits labels when the feed is incomplete vs the final score", () => {
    const full = buildSfvSpieldetailsFullMockPayload();
    const incompleteGoals = full.goals.filter((_, index) => index < 1);
    const rows = withVerifiedRunningScores(full.timeline, incompleteGoals, 2, 1);
    expect(
      rows.filter((row) => row.kind === "goal").every((row) => row.scoreAfterLabel == null),
    ).toBe(true);
  });

  it("maps goals for both sides in the full mock payload", () => {
    const full = buildSfvSpieldetailsFullMockPayload();
    const sides = new Set(full.goals.map((goal) => goal.side));
    expect(sides.has("HOME")).toBe(true);
    expect(sides.has("AWAY")).toBe(true);
  });

  it("partial payload keeps lineups while events are unavailable", () => {
    const partial = buildSfvSpieldetailsPartialMockPayload();
    expect(partial.sectionStatus.bench).toBe("available");
    expect(partial.sectionStatus.timeline).toBe("unavailable");
    expect(partial.sectionStatus.starters).toBe("available");
    expect(partial.rosterHome.length).toBeGreaterThan(0);
    expect(partial.rosterAway.length).toBeGreaterThan(0);
    expect(partial.loadState).toBe("partial");
  });
});