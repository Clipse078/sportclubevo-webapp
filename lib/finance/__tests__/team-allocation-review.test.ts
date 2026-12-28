import { expect, it } from "vitest";
import { reviewTeamAllocations } from "../budget/team-allocation-review";

const active = [{ id: "active", name: "Aktiv" }, { id: "new", name: "Neu" }];
const inactive = [{ id: "old", name: "Ehemalig" }];
const rows = [{ name: "Sport", amountMinor: 300, teams: [
  { id: "active", name: "Bisher", amountMinor: 0 },
  { id: "old", name: "Ehemalig vorher", amountMinor: 100 },
  { id: "unresolved", name: "Unknown saved label", amountMinor: 200 },
] }];

it("distinguishes explicit zero, missing active, confirmed inactive and unresolved references without inventing spendable funds", () => {
  const result = reviewTeamAllocations(rows, active, inactive);
  expect(result).toEqual({
    kind: "ready", activeAllocated: 1, unallocated: [active[1]],
    inactive: [{ ...inactive[0], department: "Sport", amountMinor: 100 }],
    unresolvedCount: 1, unresolvedMinor: 200,
  });
  expect(JSON.stringify(result)).not.toContain("Unknown saved label");
  expect(rows[0].teams[1].amountMinor).toBe(100);
});

it("treats reactivated teams as active but does not confer any further budget", () => {
  expect(reviewTeamAllocations(rows, [...active, ...inactive], [])).toMatchObject({
    kind: "ready", activeAllocated: 2, inactive: [], unresolvedCount: 1,
  });
  expect(reviewTeamAllocations([], active, inactive)).toMatchObject({
    kind: "ready", activeAllocated: 0, unallocated: active, inactive: [],
  });
});

it("fails closed on duplicates, malformed amounts or inconsistent team identity", () => {
  expect(reviewTeamAllocations([...rows, { ...rows[0], name: "Second" }], active, inactive)).toEqual({ kind: "unavailable", reason: "integrity" });
  expect(reviewTeamAllocations([{ ...rows[0], amountMinor: 299 }], active, inactive)).toEqual({ kind: "unavailable", reason: "integrity" });
  expect(reviewTeamAllocations([{ ...rows[0], amountMinor: 0.5 }], active, inactive)).toEqual({ kind: "unavailable", reason: "integrity" });
  expect(reviewTeamAllocations(rows, active, [...inactive, active[0]])).toEqual({ kind: "unavailable", reason: "integrity" });
  expect(reviewTeamAllocations(rows, [...active, active[0]], inactive)).toEqual({ kind: "unavailable", reason: "integrity" });
});

it("reports limits instead of a partial lifecycle tally", () => {
  const teams = Array.from({ length: 1001 }, (_, i) => ({ id: String(i), name: String(i) }));
  expect(reviewTeamAllocations(rows, teams, inactive)).toEqual({ kind: "unavailable", reason: "limit" });
  expect(reviewTeamAllocations(rows, active, null)).toEqual({ kind: "unavailable", reason: "limit" });
  expect(reviewTeamAllocations([], teams.slice(0, 1000), [])).toMatchObject({ kind: "ready", unallocated: teams.slice(0, 1000) });
});
