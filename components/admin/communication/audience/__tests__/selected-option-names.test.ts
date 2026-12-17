import { expect, it } from "vitest";
import { selectedOptionNames } from "../selected-option-names";

it("preserves draft order and skips missing or empty names without changing the selection", () => {
  const ids = Object.freeze(["b", "missing", "a", "empty", "b"]);
  const options = [{ id: "a", name: "Alpha" }, { id: "b", name: "Beta" },
    { id: "b", name: "Duplicate" }, { id: "empty", name: "" }];
  expect(selectedOptionNames(ids, options)).toEqual(["Beta", "Alpha", "Beta"]);
  expect(selectedOptionNames([], options)).toEqual([]);
  expect(selectedOptionNames(ids, [])).toEqual([]);
});
