import { it, expect, vi } from "vitest";
import type { ActorContext } from "@/lib/visibility/actor-context";
import { readGoalWork } from "../vereinsentwicklung-workspace-progress";

const query = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/prisma", () => ({ prisma: { task: { findMany: query } } }));
vi.mock("@/lib/tasks/server-context", () => ({ buildTaskServiceContextForActor: async () => ({tenantId:"club"}) }));
vi.mock("@/lib/tasks/visibility", () => ({ buildTaskReadWhere: () => ({ createdByUserId: "reader" }) }));

it("deduplicates overlapping goals and excludes cancelled work and non-leaf parents", async () => {
  const base = {contextType:"TARGET", contextId:"g1", primaryInitiativeId:null, parentTaskId:null, status:"OPEN"};
  query.mockResolvedValueOnce([
    {...base,id:"p",primaryInitiativeId:"i"}, {...base,id:"c",parentTaskId:"p",status:"DONE",primaryInitiativeId:"i"},
    {...base,id:"orphan",contextId:"g2",parentTaskId:"hidden"},
    {...base,id:"x",status:"CANCELLED"}, {...base,id:"unrelated",contextId:"g3"},
    {...base,id:"via",contextType:"INITIATIVE",contextId:"i"},
  ]);
  const progress = await readGoalWork({tenantId:"club",userId:"reader"} as ActorContext,
    ["g1","g2"],new Map([["g1",new Set(["i"])],["g2",new Set(["i"])]]));
  expect(progress(["g1","g2"])).toMatchObject({ totalCount:2,completedCount:1,percent:50 });
  expect(progress(["g2"]).totalCount).toBe(2);
  expect(progress(["g3"]).totalCount).toBe(0);
  expect(query).toHaveBeenCalledTimes(1);
  expect(query.mock.calls[0][0].where).toMatchObject({tenantId:"club",AND:[{createdByUserId:"reader"}]});
});

it("does not read tasks outside a tenant", async () => {
  query.mockClear();
  const progress = await readGoalWork({} as ActorContext, ["g1"], new Map());
  expect(progress(["g1"]).totalCount).toBe(0);
  expect(query).not.toHaveBeenCalled();
});
