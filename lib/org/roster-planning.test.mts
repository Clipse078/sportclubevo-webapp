import { expect, test } from "vitest";
import { placementStatus, planningSeasons, projectRoster, proposalConflict, type PlanningRow } from "./roster-planning";

const team = { id: "blue", name: "Blau", ageGroup: "E" };
const green = { id: "green", name: "Grün", ageGroup: "D7" };
const row = (id: string, upcoming: string[] = [], blockedGroups: string[] = []): PlanningRow =>
  ({ id, name: "Test " + id, imageUrl: null, current: ["old"], upcoming, blockedGroups });

test("uses the active starting season and the nearest later one, with a distinct authorised selection", () => {
  const seasons = [
    { id: "now", name: "Jetzt", active: true, start: 2, end: 3 },
    { id: "late", name: "Später", active: false, start: 6, end: 7 },
    { id: "next", name: "Danach", active: false, start: 4, end: 5 },
    { id: "old", name: "Früher", active: false, start: 0, end: 1 },
  ];
  expect(planningSeasons(seasons, "foreign", "old")).toMatchObject({ current: { id: "now" }, upcoming: { id: "next" } });
  expect(planningSeasons(seasons, "old", "late").upcoming?.id).toBe("late");
  expect(planningSeasons(seasons, "late", "late").upcoming).toBeUndefined();
});

test("counts a private draft only once and does not replace any existing destination", () => {
  const rows = [row("a"), row("b", ["blue", "blue"]), row("c", ["green"]), row("d", [], ["E"])];
  const draft = new Map([["a", "blue"], ["b", "green"], ["c", "blue"], ["d", "blue"], ["foreign", "blue"]]);
  const before = structuredClone(rows);

  expect(proposalConflict(rows[1], team)).toBe("Bereits im Zielteam");
  expect(proposalConflict(rows[2], team)).toBe("Bereits einem anderen Zielteam zugeordnet");
  expect(proposalConflict(rows[3], team)).toBe("Jahrgang für dieses Team prüfen");
  expect(projectRoster(rows, [team, green], draft)).toEqual(new Map([
    ["blue", { current: 1, proposed: 1 }], ["green", { current: 1, proposed: 0 }],
  ]));
  expect(rows).toEqual(before);
  expect(projectRoster(rows, [team, green], new Map()).get("blue")).toEqual({ current: 1, proposed: 0 });
  draft.set("a", "green");
  expect(projectRoster(rows, [team, green], draft).get("blue")).toEqual({ current: 1, proposed: 0 });
});

test("multiple legitimate teams with an explicit primary are not conflicts", () => {
  expect(placementStatus(["a", "b", "b"], "a")).toEqual({
    primary: "a", additional: ["b"], needsReview: false, known: true,
  });
  expect(placementStatus(["a", "b"], undefined)).toEqual({
    primary: null, additional: [], needsReview: true, known: false,
  });
  expect(placementStatus(["a", "b"], "other")).toMatchObject({ primary: null, needsReview: true });
  expect(placementStatus(["a"], null)).toMatchObject({ primary: null, needsReview: false, known: true });
});

test("a proposal cannot introduce a person without an outgoing-season membership", () => {
  expect(proposalConflict({ ...row("a"), current: [] }, team)).toBe("Keine Zuordnung in der Ausgangssaison");
  expect(projectRoster([{ ...row("a"), current: [] }], [team], new Map([["a", "blue"]])).get("blue"))
    .toEqual({ current: 0, proposed: 0 });
});

test("counts an explicit eligible second team but never a duplicated or ineligible one",()=>{
  const rows=[row("a"),row("b",[],["D7"]),row("c")];
  const primary=new Map(rows.map(person=>[person.id,"blue"]));
  const additional=new Map([["a","green"],["b","green"],["c","blue"]]);
  expect(projectRoster(rows,[team,green],primary,additional)).toEqual(new Map([
    ["blue",{current:0,proposed:3}],["green",{current:0,proposed:1}],
  ]));
});
