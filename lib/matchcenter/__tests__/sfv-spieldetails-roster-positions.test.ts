import { describe, expect, it } from "vitest";
import {
  groupStarterRowsByMatchPosition,
  mapMatchPositionToLine,
  pitchViewSupported,
} from "../sfv-spieldetails-roster-positions";

describe("sfv-spieldetails-roster-positions", () => {
  it("maps match position labels to lines", () => {
    expect(mapMatchPositionToLine("Torwart", null)).toBe("tor");
    expect(mapMatchPositionToLine("Abwehr", null)).toBe("abwehr");
    expect(mapMatchPositionToLine("Mittelfeld", null)).toBe("mittelfeld");
    expect(mapMatchPositionToLine("Sturm", null)).toBe("angriff");
  });

  it("groups starters separately from season roster labels without positions", () => {
    const groups = groupStarterRowsByMatchPosition([
      { jerseyNumber: 1, displayName: "GK", roleLabel: "Torwart", side: "HOME" },
      { jerseyNumber: 4, displayName: "Def", roleLabel: "Abwehr", side: "HOME" },
      { jerseyNumber: 8, displayName: "Mid", roleLabel: "Mittelfeld", side: "HOME" },
      { jerseyNumber: 9, displayName: "St", roleLabel: "Sturm", side: "HOME" },
    ]);
    expect(groups?.map((group) => group.line)).toEqual(["tor", "abwehr", "mittelfeld", "angriff"]);
    expect(pitchViewSupported(groups)).toBe(true);
  });
});