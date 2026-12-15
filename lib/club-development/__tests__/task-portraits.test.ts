import { expect, it } from "vitest";
import { taskPortraits } from "../task-portraits";

it("preserves assignment order and excludes another club's portrait", () => {
  const user = { firstName: "Alex", lastName: "Test" };
  const person = { tenantId: "A", imageUrl: "/a.png" };
  expect(taskPortraits([{ user }, { user: { ...user, person } }, { user: { ...user, person: { ...person, tenantId: "B" } } }], "A"))
    .toEqual([null, "/a.png", null]);
});
