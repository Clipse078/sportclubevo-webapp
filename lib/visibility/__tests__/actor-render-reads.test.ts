import { expect, it, vi } from "vitest";
import { getRenderUnitIds } from "@/lib/org/render-unit-ids";
import { getActorContext } from "../get-actor-context";

const reads = vi.hoisted(() => ({
  render: 1,
  active: vi.fn(async (id: string) => id === "blocked" ? null : {id}),
  units: vi.fn(async (id: string, tenant: string) => [tenant + "-" + id]),
  groups: vi.fn(async (id: string) => [id]),
  roles: vi.fn(async () => [{role:{key:"member"}}]),
}));

// Simulate separate React server renders with a stable request key.
vi.mock("react", async original => ({
  ...(await original<typeof import("react")>()),
  cache: (fn: (...args: unknown[]) => unknown) => {
    const map = new Map<string, unknown>();
    return (...args: unknown[]) => {
      const key = JSON.stringify([reads.render, ...args]);
      if (!map.has(key)) map.set(key, fn(...args));
      return map.get(key);
    };
  },
}));
vi.mock("@/lib/db/prisma", () => ({prisma:{userRole:{findMany:reads.roles}}}));
vi.mock("@/lib/permissions/active-render-membership", () => ({
  getActiveRenderMembership: (_db: unknown, id: string) => reads.active(id),
}));
vi.mock("@/lib/permissions/request-effective-permissions", () => ({
  getRequestEffectivePermissions: async () => ({tenant:[], platform:[]}),
}));
vi.mock("@/lib/org/queries", () => ({loadOrgUnitIds:reads.units, loadTargetGroupIds:reads.groups}));

it("shares concurrent reads only for the same active actor, tenant and render", async () => {
  const load = (id: string, tenant: string) => getActorContext({id, roleKeys:[], permissionKeys:[]}, tenant);
  const actors = await Promise.all(Array.from({length: 10}, () => load("u", "a")));
  const counts = (n: number) => {
    for (const read of [reads.roles, reads.units, reads.groups]) expect(read).toHaveBeenCalledTimes(n);
  };
  counts(1);
  actors[0].orgUnitIds.push("unrelated");
  actors[0].targetGroupIds.push("unrelated");
  actors[0].roleKeys.push("unrelated");
  expect(actors[1]).toMatchObject({orgUnitIds:["a-u"], targetGroupIds:["u"], roleKeys:["member"]});
  expect((await load("blocked","a")).roleKeys).toEqual([]);
  counts(1);
  expect((await load("u","b")).orgUnitIds).toEqual(["b-u"]);
  expect((await load("v","a")).orgUnitIds).toEqual(["a-v"]);
  counts(3);
  reads.render++;
  reads.roles.mockResolvedValueOnce([]);
  expect((await load("u","a")).roleKeys).toEqual([]);
  counts(4);
});

it("shares only matching actor and task membership reads within a render", async () => {
  reads.render++;
  reads.units.mockClear();
  const load = (id: string, tenant: string) => getActorContext({id, roleKeys:[], permissionKeys:[]}, tenant);
  const [, task] = await Promise.all([load("u", "a"), getRenderUnitIds("u", "a")]);
  task.push("other");
  expect(await getRenderUnitIds("u", "a")).toEqual(["a-u"]);
  expect(reads.units).toHaveBeenCalledTimes(1);
  expect(await getRenderUnitIds("v", "a")).toEqual(["a-v"]);
  expect(await getRenderUnitIds("u", "b")).toEqual(["b-u"]);
  reads.render++;
  await getRenderUnitIds("u", "a");
  expect(reads.units).toHaveBeenCalledTimes(4);
});
