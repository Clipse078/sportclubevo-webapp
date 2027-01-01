import { expect, it } from "vitest";
import { withoutFields } from "../without-fields";

it("omits the identified fields without altering the source or retaining inherited fields", () => {
  const input = Object.freeze({ id: "synthetic", _storageKey: "internal", owner: null, amount: 0 });
  const result = withoutFields(input, "_storageKey", "owner");
  expect(result).toStrictEqual({ id: "synthetic", amount: 0 });
  expect(Object.hasOwn(result, "_storageKey")).toBe(false);
  expect(input._storageKey).toBe("internal");
  expect(Object.hasOwn(input, "owner")).toBe(true);
  class Row { id = 1; get derived() { return 2; } }
  expect(withoutFields(new Row(), "id")).toStrictEqual({});
});
