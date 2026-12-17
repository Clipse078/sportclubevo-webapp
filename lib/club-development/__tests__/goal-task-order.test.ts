import {expect,it,vi} from "vitest";
vi.mock("server-only",()=>({}));
vi.mock("@/lib/db/prisma",()=>({prisma:{}}));
vi.mock("../vereinsentwicklung-workspace-progress",()=>({}));
import { orderedVisibleTasks, mergeTaskOrder } from "../goal-task-order";

it("keeps hidden tasks in their slots without exposing them",()=>{
  expect(orderedVisibleTasks(["c","b","a"],["a","private","b"])).toEqual(["a","b","c"]);
  expect(mergeTaskOrder(["a","private","b"],["c","b","a"])).toEqual(["c","private","b","a"]);
});
it("keeps independent orders for tasks shared between two goals",()=>{
  const tasks=["b","a","c"];
  expect(orderedVisibleTasks(tasks,["c","a"])).toEqual(["c","a","b"]);
  expect(orderedVisibleTasks(tasks,["b","c"])).toEqual(["b","c","a"]);
});
