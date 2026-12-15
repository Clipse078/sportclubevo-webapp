import { expect, it } from "vitest";
import { taskPortraits } from "../task-portraits";

it("preserves assignment order and excludes another club's portrait", () => {
  const user = { isActive: true, firstName: "Alex", lastName: "Test" };
  const person = { isActive: true, tenantId: "A", imageUrl: "/a.png" };
  expect(taskPortraits([{ user: { ...user, person: { ...person, isActive: false } } }], "A")).toEqual([null]);
  expect(taskPortraits([{ user }, { user: { ...user, person } }, { user: { ...user, person: { ...person, tenantId: "B" } } }], "A"))
    .toEqual([null, "/a.png", null]);
});
