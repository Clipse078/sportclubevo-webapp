import { it, expect, vi } from "vitest";
import type { ActorContext } from "@/lib/visibility/actor-context";
import { readGoalWork, readTargetDelivery } from "../vereinsentwicklung-workspace-progress";

const [targets, links] = vi.hoisted(() => [vi.fn(), vi.fn()]);
const query = vi.hoisted(() => vi.fn());
vi.mock("@/lib/db/prisma", () => ({ prisma: { target:{findMany:targets}, initiativeTargetLink:{findMany:links}, task: { findMany: query } } }));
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

it("shares one authorized task read across 100 goals and retains subtasks and late rows", async()=>{
  query.mockClear();
  const ids=Array.from({length:100},(_,i)=>"g"+i);
  targets.mockResolvedValueOnce(ids.map(id=>({id})));
  links.mockResolvedValueOnce(ids.map(targetId=>({targetId,initiativeId:"shared"})));
  const common={contextType:"INITIATIVE",contextId:"shared",primaryInitiativeId:null,parentTaskId:null,status:"OPEN"};
  query.mockResolvedValueOnce([
    {...common,id:"parent"}, {...common,id:"child",parentTaskId:"parent",status:"DONE"},
    ...Array.from({length:2001},(_,i)=>({...common,id:"task"+i,contextType:"TARGET",contextId:"g0"})),
  ]);
  const progress=await readTargetDelivery({tenantId:"club",userId:"reader"} as ActorContext,ids);
  expect(progress(ids)).toMatchObject({completedCount:1,totalCount:2002});
  expect(progress(["g99"]).contributingTaskIds).toEqual(["child"]);
  expect(query).toHaveBeenCalledTimes(1);
  expect(query.mock.calls[0][0].take).toBeUndefined();
  expect(links.mock.calls[0][0].where).toEqual({tenantId:"club",targetId:{in:ids},initiative:{tenantId:"club"}});
  expect(targets.mock.calls[0][0].where).toEqual({tenantId:"club",id:{in:ids}});
});

it("does not query tasks if a target falls outside the authorized tenant",async()=>{
  query.mockClear();
  targets.mockResolvedValueOnce([]);
  links.mockResolvedValueOnce([]);
  await expect(readTargetDelivery({tenantId:"club",userId:"reader"} as ActorContext,["missing"])).rejects.toThrow("Target not found");
  expect(query).not.toHaveBeenCalled();
});

it("skips task reads when a strategy is used only for goal filtering", async () => {
  query.mockClear();
  const progress = await readGoalWork({tenantId:"club",userId:"reader"} as ActorContext, [], new Map());
  expect(progress(["g1"]).totalCount).toBe(0);
  expect(query).not.toHaveBeenCalled();
});

it("keeps direct goal reads scoped and counts only visible leaves without initiative fields", async () => {
  query.mockClear();
  query.mockResolvedValueOnce([
    {id:"p", contextId:"a", status:"OPEN", parentTaskId:null},
    {id:"c", contextId:"a", status:"DONE", parentTaskId:"p"},
    {id:"b1", contextId:"b", status:"OPEN", parentTaskId:null},
  ]);
  const progress = await readGoalWork({tenantId:"club",userId:"reader"} as ActorContext, ["a","b"], new Map());
  expect(query.mock.calls[0][0]).toEqual({
    where:{tenantId:"club",AND:[{createdByUserId:"reader"}],contextType:"TARGET",contextId:{in:["a","b"]}},
    select:{id:true,status:true,parentTaskId:true,contextId:true},
  });
  expect(progress(["a"]).contributingTaskIds).toEqual(["c"]);
  expect(progress(["a","b"])).toMatchObject({completedCount:1,totalCount:2,percent:50});
});
