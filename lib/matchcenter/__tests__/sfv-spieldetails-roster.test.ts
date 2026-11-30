import { describe, expect, it } from "vitest";
import { buildSfvSpieldetailsFullMockPayload } from "../__fixtures__/sfv-spieldetails-mock-payloads";
import { classifyBenchRoleBucket, isConfirmedStarterPlayer } from "../sfv-spieldetails-roster";

describe("sfv-spieldetails-roster", () => {
  it("classifies trainer bench roles", () => {
    expect(classifyBenchRoleBucket("Cheftrainer", null)).toBe("trainers");
    expect(classifyBenchRoleBucket("Ersatzspieler", "Bank")).toBe("substitutes");
  });

  it("groups full mock payload into home and away roster sections", () => {
    const payload = buildSfvSpieldetailsFullMockPayload();
    expect(payload.rosterHome.some((group) => group.bucket === "starters")).toBe(true);
    expect(payload.rosterAway.some((group) => group.bucket === "starters")).toBe(true);
  });

  it("treats play-from-kickoff players as confirmed starters", () => {
    expect(
      isConfirmedStarterPlayer({
        playFromMinute: 0,
        totalPlayTime: 90,
      } as never),
    ).toBe(true);
  });
});