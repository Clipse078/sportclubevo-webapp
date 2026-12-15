import { expect, it } from "vitest";
import { pendenzReference } from "../pendenz-reference";

it("keeps references stable across ordering, closures and source types", () => {
  const ids = Array.from({length: 1000}, (_, index) => "meeting-action-" + index);
  const refs = ids.map(id => pendenzReference("MASSNAHME", id));
  expect(new Set(refs).size).toBe(ids.length);
  expect(refs[42]).toMatch(/^PM-\d{4}-\d{4}-\d{4}$/);
  expect(pendenzReference("AUFGABE", ids[42])).not.toEqual(refs[42]);
  expect(ids.slice(42).reverse().map(id => pendenzReference("MASSNAHME", id))).toEqual(refs.slice(42).reverse());
});
