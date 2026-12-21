import { describe, expect, it } from "vitest";
import { matchesAssignment, matchesText } from "./review";

describe("admin review", () => {
  const user = { roles: [{id: "board"}], scopedRoles: [
    { id: "coach", orgUnitName: "U14 Blau" }, { id: "manager", orgUnitName: "U18" },
  ] };
  it("requires role and scope on the same assignment", () => {
    expect(matchesAssignment(user, "coach", "U18")).toBe(false);
    expect(matchesAssignment(user, "board", "U14")).toBe(false);
    expect(matchesAssignment(user, "coach", "blau u14")).toBe(true);
    expect(matchesAssignment(user, "board", "Verein")).toBe(true);
  });
  it("separates accounts without roles", () => {
    expect(matchesAssignment({ roles: [] }, "none", "")).toBe(true);
    expect(matchesAssignment(user, "none", "")).toBe(false);
    expect(matchesAssignment({roles: [], scopedRoles: user.scopedRoles}, "none", "")).toBe(false);
  });
  it("matches multi-word and accented terms", () => {
    expect(matchesText("Garderobe Süd · G_14", "g_14 sud")).toBe(true);
    expect(matchesText("Halle Nord", "Halle Süd")).toBe(false);
  });
});
