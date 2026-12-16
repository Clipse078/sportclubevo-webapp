import { beforeEach, expect, it, vi } from "vitest";
import { movePhaseTasks } from "../sprints/sprint-service";
const tx = vi.hoisted(()=>({
  developmentSprint:{findMany:vi.fn()},
  developmentSprintTaskMembership:{findMany:vi.fn(),updateMany:vi.fn(),createMany:vi.fn()},
  task:{count:vi.fn()},
}));
vi.mock("@/lib/db/prisma",()=>({prisma:{$transaction:(fn:(client:typeof tx)=>unknown)=>fn(tx)}}));
const rows=tx.developmentSprintTaskMembership;
beforeEach(()=>{
  vi.clearAllMocks();
  tx.developmentSprint.findMany.mockResolvedValue([{id:"a",status:"PLANNED"},{id:"b",status:"ACTIVE"}]);
  rows.updateMany.mockResolvedValue({count:2});
  tx.task.count.mockResolvedValue(2);
  rows.findMany.mockResolvedValue([]);
});
it("moves unique tasks together and revives prior assignments",async()=>{
  rows.updateMany.mockResolvedValueOnce({count:2}).mockResolvedValueOnce({count:1});
  rows.findMany.mockResolvedValue([{id:"old",taskId:"one",removedAt:new Date()}]);
  await movePhaseTasks("club","a","b",["one","two","one"]);
  expect(rows.updateMany.mock.calls[0][0].where).toEqual({tenantId:"club",sprintId:"a",removedAt:null,taskId:{in:["one","two"]}});
  expect(rows.updateMany.mock.calls[1][0].where.id.in).toEqual(["old"]);
  expect(rows.createMany.mock.calls[0][0].data).toEqual([expect.objectContaining({taskId:"two",tenantId:"club",sprintId:"b",addedAfterSprintStart:true})]);
});
it("rejects closed or inaccessible phases before any change",async()=>{
  tx.developmentSprint.findMany.mockResolvedValue([{id:"a"}]);
  await expect(movePhaseTasks("club","a","b",["one"])).rejects.toThrow();
  expect(rows.updateMany).not.toHaveBeenCalled();
});
it("aborts on stale selection",async()=>{
  rows.updateMany.mockResolvedValue({count:1});
  await expect(movePhaseTasks("club","a","b",["one","two"])).rejects.toThrow();
  expect(rows.createMany).not.toHaveBeenCalled();
});
it("rejects terminal tasks",async()=>{
  tx.task.count.mockResolvedValue(1);
  await expect(movePhaseTasks("club","a","b",["one","two"])).rejects.toThrow();
  expect(rows.createMany).not.toHaveBeenCalled();
});
