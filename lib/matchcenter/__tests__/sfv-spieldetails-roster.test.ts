import { describe, expect, it } from "vitest";
import {
  buildSfvSpieldetailsFullMockPayload,
  buildSfvSpieldetailsPartialMockPayload,
} from "../__fixtures__/sfv-spieldetails-mock-payloads";
import {
  classifyBenchRoleBucket,
  classifyPlayerRosterBucket,
  isConfirmedStarterPlayer,
} from "../sfv-spieldetails-roster";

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

  it("keeps captain on starters when on pitch from kickoff", () => {
    const bucket = classifyPlayerRosterBucket({
      playFromMinute: 0,
      totalPlayTime: 90,
      assignmentRoleName: "Captain",
      positionName: null,
    } as never);
    expect(bucket).toBe("starters");
  });

  it("partial mock exposes both team rosters with events unavailable", () => {
    const payload = buildSfvSpieldetailsPartialMockPayload();
    expect(payload.rosterHome.length).toBeGreaterThan(0);
    expect(payload.rosterAway.length).toBeGreaterThan(0);
    expect(payload.sectionStatus.timeline).toBe("unavailable");
    const awayStarters = payload.rosterAway.find((group) => group.bucket === "starters");
    expect(awayStarters?.rows.some((row) => row.roleLabel === "Captain")).toBe(true);
  });

  it("does not bucket captain bench labels as Ersatz", () => {
    expect(classifyBenchRoleBucket("Captain", null)).toBe("lineup");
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