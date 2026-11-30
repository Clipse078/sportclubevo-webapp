import { describe, expect, it } from "vitest";
import {
  buildSfvSpieldetailsFullMockPayload,
  buildSfvSpieldetailsPartialMockPayload,
} from "../__fixtures__/sfv-spieldetails-mock-payloads";
import {
  classifyBenchRoleBucket,
  classifyPlayerRosterBucket,
  groupSpieldetailsRosterForSide,
  isConfirmedStarterPlayer,
  isVerifiedSubstitutePlayer,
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
    const awayLineup = payload.rosterAway.find((group) => group.bucket === "lineup");
    expect(awayLineup?.rows.some((row) => row.roleLabel === "Captain")).toBe(true);
    expect(awayLineup?.rows.some((row) => row.displayName.includes("Ohne Rolle"))).toBe(true);
    const homeSubstitutes = payload.rosterHome.find((group) => group.bucket === "substitutes");
    expect(homeSubstitutes?.rows.some((row) => row.jerseyNumber === 22)).toBe(true);
    const awayNoPlay = payload.rosterAway.find((group) => group.bucket === "no_participation");
    expect(awayNoPlay?.rows.length).toBeGreaterThan(0);
    expect(payload.rosterAway.find((group) => group.bucket === "trainers")?.rows.length).toBe(1);
  });

  it("does not treat captain or unlabeled positive playFromMinute as verified substitutes", () => {
    expect(
      isVerifiedSubstitutePlayer({
        playFromMinute: 46,
        totalPlayTime: 44,
        assignmentRoleName: "Captain",
        positionName: null,
      } as never),
    ).toBe(false);
    expect(
      isVerifiedSubstitutePlayer({
        playFromMinute: 55,
        totalPlayTime: 35,
        assignmentRoleName: null,
        positionName: null,
      } as never),
    ).toBe(false);
    expect(
      classifyPlayerRosterBucket({
        playFromMinute: 46,
        totalPlayTime: 44,
        assignmentRoleName: "Captain",
        positionName: null,
      } as never),
    ).toBe("lineup");
  });

  it("keeps uncertain roles in Aufstellung and verified subs in Ersatz", () => {
    const groups = groupSpieldetailsRosterForSide({
      starters: [],
      bench: [],
      rawPlayers: [
        {
          isHomeTeam: true,
          playFromMinute: null,
          totalPlayTime: null,
          jerseyNumber: 8,
          name: "Unklar",
          firstname: null,
          secondName: null,
          assignmentRoleName: null,
          positionName: null,
        } as never,
        {
          isHomeTeam: true,
          playFromMinute: 46,
          totalPlayTime: 44,
          jerseyNumber: 12,
          name: "Ersatz Verifiziert",
          firstname: null,
          secondName: null,
          assignmentRoleName: null,
          positionName: "Mittelfeld",
        } as never,
      ],
      rawBench: [
        {
          isHomeTeam: true,
          personName: "Ersatz Verifiziert",
          roleCategoryName: "Ersatzspieler",
          eventTypeName: null,
        } as never,
      ],
      side: "HOME",
    });
    expect(groups.find((g) => g.bucket === "substitutes")?.rows).toHaveLength(1);
    expect(groups.find((g) => g.bucket === "lineup")?.rows).toHaveLength(1);
    expect(groups.filter((g) => g.bucket === "substitutes")).toHaveLength(1);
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