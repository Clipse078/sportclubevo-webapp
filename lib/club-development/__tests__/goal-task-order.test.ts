import {expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
import type { ActorContext } from "@/lib/visibility/actor-context";
const db=vi.hoisted(()=>({query:vi.fn(),write:vi.fn(),audit:vi.fn()}));
vi.mock("@/lib/db/prisma",()=>({prisma:{$transaction:(fn:(tx:unknown)=>unknown)=>fn({
  $queryRaw:(sql:TemplateStringsArray,...args:unknown[])=>{
    if(sql[0].includes("set_config")) {
      expect(sql[0]).toContain("sce.actor");
      expect(args).toEqual(["editor"]);
      return [];
    }
    return db.query(sql,...args);
  },$executeRaw:db.write,auditLog:{createMany:db.audit}
})}}));
vi.mock("../vereinsentwicklung-workspace-progress",()=>({
  readTargetDelivery:async()=>()=>({contributingTaskIds:["a","b","c"]})
}));
import { saveGoalTaskOrder, orderedVisibleTasks, mergeTaskOrder } from "../goal-task-order";

it("keeps hidden tasks in their slots without exposing them",()=>{
  expect(orderedVisibleTasks(["c","b","a"],["a","private","b"])).toEqual(["a","b","c"]);
  expect(mergeTaskOrder(["a","private","b"],["c","b","a"])).toEqual(["c","private","b","a"]);
});
it("keeps independent orders for tasks shared between two goals",()=>{
  const tasks=["b","a","c"];
  expect(orderedVisibleTasks(tasks,["c","a"])).toEqual(["c","a","b"]);
  expect(orderedVisibleTasks(tasks,["b","c"])).toEqual(["b","c","a"]);
});

it("rejects unauthorised, stale, partial or foreign task orders before writing",async()=>{
 const actor={tenantId:"qa",userId:"editor",permissionKeys:["targets.view","tasks.manage"]} as ActorContext;
 const before=["a","b","c"];
 const save=(input=before)=>saveGoalTaskOrder(actor,"goal",input,[...input].reverse());
 expect((await saveGoalTaskOrder({...actor,permissionKeys:["targets.view"]},"goal",before,before)).status).toBe(403);
 expect((await save(["a","a"])).status).toBe(400);
 expect(db.query).not.toHaveBeenCalled();
 db.query.mockResolvedValueOnce([{ok:false}]);
 expect((await save()).status).toBe(409);
 for(const invalid of [["a","b"],["a","b","outside"],["c","a","b"]]){
   db.query.mockResolvedValueOnce([{ok:true}]).mockResolvedValueOnce([]);
   expect((await save(invalid)).status).toBe(409);
 }
 expect(db.write).not.toHaveBeenCalled();
 expect(db.audit).not.toHaveBeenCalled();
 db.query.mockResolvedValueOnce([{ok:true}]).mockResolvedValueOnce([{taskId:"a"},{taskId:"private"}]);
 expect((await save()).status).toBe(200);
 expect(db.write.mock.calls[0].slice(1)).toEqual(["qa","goal",JSON.stringify(["c","private","b","a"]),"qa"]);
 expect(db.write.mock.calls[0][0].join("?")).toContain("t.status <> 'DONE'");
 expect(db.audit).toHaveBeenCalledWith({data:[
   {tenantId:"qa",actorUserId:"editor",moduleKey:"tasks",entityType:"Task",entityId:"c",action:"ORDER_CHANGED",beforeJson:{position:3},afterJson:{position:1},metadataJson:{targetId:"goal"}},
   {tenantId:"qa",actorUserId:"editor",moduleKey:"tasks",entityType:"Task",entityId:"a",action:"ORDER_CHANGED",beforeJson:{position:1},afterJson:{position:3},metadataJson:{targetId:"goal"}},
 ]});
});
