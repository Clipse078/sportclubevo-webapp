import { expect, it, vi } from "vitest";
import { loadOrgUnitIds, loadTargetGroupIds } from "../queries";

const db = vi.hoisted(() => ({
  person: { findFirst: vi.fn() },
  orgUnitMembership: { findMany: vi.fn().mockResolvedValue([]) },
  targetGroup: { findMany: vi.fn().mockResolvedValue([]) },
  personAssignment: { findMany: vi.fn().mockResolvedValue([]) },
}));
vi.mock("@/lib/db/prisma", () => ({ prisma: db }));

// Simulate one server render. Outside React's server dispatcher cache is a no-op.
vi.mock("react", async (original) => ({
  ...(await original<typeof import("react")>()),
  cache: (read: (...args: unknown[]) => unknown) => {
    const values = new Map<string, unknown>();
    return (...args: unknown[]) => {
      const key = JSON.stringify(args);
      if (!values.has(key)) values.set(key, read(...args));
      return values.get(key);
    };
  },
}));

it("starts independent reads before person resolution and shares only the same tenant and user", async () => {
  let resolvePerson!: (value: { id: string }) => void;
  db.person.findFirst.mockReturnValueOnce(new Promise((resolve) => { resolvePerson = resolve; }))
    .mockResolvedValue(null);
  const pending = Promise.all([loadOrgUnitIds("u", "a"), loadTargetGroupIds("u", "a")]);
  expect(db.person.findFirst).toHaveBeenCalledTimes(1);
  expect(db.orgUnitMembership.findMany).toHaveBeenCalledTimes(1);
  expect(db.personAssignment.findMany).toHaveBeenCalledTimes(1);
  expect(db.targetGroup.findMany).toHaveBeenCalledTimes(1);
  resolvePerson({ id: "linked" });
  await pending;
  expect(db.orgUnitMembership.findMany).toHaveBeenCalledWith(expect.objectContaining({
    where: expect.objectContaining({ tenantId: "a", personId: "linked" }),
  }));
  await Promise.all([loadOrgUnitIds("u", "b"), loadTargetGroupIds("other", "a")]);
  expect(db.person.findFirst).toHaveBeenCalledTimes(3);
});

it("preserves explicit identity scope without matching other IDs or unknown rules", async () => {
  const person = { type: "personIds", value: ["p33", "p33"] };
  const user = { type: "userIds", value: [null, 33, "u33"] };
  const groups = [
    { id: "direct", ruleJson: user },
    { id: "nested", ruleJson: { type: "union", clauses: [null, person] } },
    { id: "both", ruleJson: { type: "intersection", clauses: [user, person] } },
    { id: "and-not-member", ruleJson: { type: "intersection", clauses: [user, { type: "personIds", value: ["different"] }] } },
    { id: "and-unknown", ruleJson: { type: "intersection", clauses: [user, { type: "teamIds", value: ["t1"] }] } },
    { id: "and-empty", ruleJson: { type: "intersection", clauses: [] } },
    { id: "ignored", ruleJson: { type: "other", clauses: [user] } },
    { id: "invalid", ruleJson: { type: "userIds", value: "u33" } },
    { id: "wrong-kind", ruleJson: { type: "personIds", value: ["u33"] } },
  ];
  db.targetGroup.findMany.mockResolvedValueOnce(groups).mockResolvedValueOnce(groups);
  db.person.findFirst.mockResolvedValueOnce({id: "p33"}).mockResolvedValueOnce(null);
  expect(await loadTargetGroupIds("u33", "club33")).toEqual(["direct", "nested", "both"]);
  expect(await loadTargetGroupIds("33", "other33")).toEqual([]);
  expect(db.targetGroup.findMany).toHaveBeenLastCalledWith(expect.objectContaining({
    where: { tenantId: "other33", status: "ACTIVE" },
  }));
});
