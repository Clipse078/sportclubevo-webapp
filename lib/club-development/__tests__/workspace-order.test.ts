import { expect, it, vi, beforeEach } from "vitest";
import { validMove, writeWorkspaceOrder } from "../workspace-order";
import type { ActorContext } from "@/lib/visibility/actor-context";
const db = vi.hoisted(()=>({ lock: vi.fn(), read: vi.fn(), write: vi.fn() }));
vi.mock("server-only",()=>({}));
vi.mock("@/lib/db/prisma",()=>({prisma:{$transaction:(fn:(tx:unknown)=>unknown)=>fn({
  $queryRaw:db.lock,$executeRaw:db.write,target:{findMany:db.read},developmentSprint:{findMany:db.read},
})}}));
const actor={tenantId:"qa",userId:"user",permissionKeys:["targets.manage","initiatives.manage"]} as ActorContext;
const ids=["a","b","c"];
beforeEach(()=>{
  vi.clearAllMocks();
  db.lock.mockResolvedValue([{ok:true}]);
  db.read.mockResolvedValue(ids.map(id=>({id,status:"PLANNED",visibilityScope:"ORGANISATION",startsAt:null})));
});
it("requires an exact permutation",()=>{
  expect(validMove(ids,["c","a","b"])).toBe(true);
  for (const after of [null,["a","a","b"],["a","b"],["a","b","foreign"]]) expect(validMove(ids,after)).toBe(false);
});
for(const kind of ["goals","phases"] as const) {
  it(kind+" checks permission, scope, concurrency and complete order",async()=>{
    const save=(before=ids)=>writeWorkspaceOrder(actor,kind,before,[...before].reverse());
    expect((await writeWorkspaceOrder({...actor,permissionKeys:[]},kind,ids,ids)).status).toBe(403);
    expect(db.read).not.toHaveBeenCalled();
    db.lock.mockResolvedValueOnce([{ok:false}]);
    expect((await save()).status).toBe(409);
    expect((await save(["b","a","c"])).status).toBe(409);
    expect((await save(["a","b","foreign"])).status).toBe(409);
    expect(db.write).not.toHaveBeenCalled();
    expect((await save()).status).toBe(200);
    expect(db.write).toHaveBeenCalledTimes(1);
    expect(db.read.mock.calls[0][0].where.tenantId).toBe("qa");
    if(kind==="phases")expect(db.read.mock.calls[0][0].where.status).toBe("PLANNED");
  });
}