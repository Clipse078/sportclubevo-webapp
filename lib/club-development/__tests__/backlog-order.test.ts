import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { PATCH } from "@/app/api/club-development/initiatives/backlog/route";
import { isRankOrder, planRanks, RankConflict } from "../backlog-order";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const mocks = vi.hoisted(() => ({ lock: vi.fn(), read: vi.fn(), update: vi.fn(), access: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: { $transaction: (run: (tx:unknown) => unknown) => run({
    $queryRaw:mocks.lock, initiative:{findMany:mocks.read}, $executeRaw:mocks.update,
  }) },
}));
vi.mock("@/lib/permissions/require-strategic-api-context", () => ({requireStrategicApiContext:mocks.access}));

const updatedAt = new Date("2026-09-10T10:00:00Z");
const rows = ["a","b","c"].map(id=>({id, updatedAt, backlogPriority:0, visibilityScope:"ORGANISATION"}));
const order = ["b","c","a"].map(id=>({id,updatedAt:updatedAt.toISOString()}));
function send(sequence:unknown) {
  return PATCH(new NextRequest("https://local.invalid/api/club-development/initiatives/backlog",{
    method:"PATCH",body:JSON.stringify({order:sequence}),
  }));
}
beforeEach(()=>{
  vi.clearAllMocks();
  mocks.access.mockResolvedValue({ok:true,context:{tenantId:"club", actor:{
    tenantId:"club",userId:"user",permissionKeys:[PERMISSIONS.INITIATIVES_MANAGE],
  }}});
  mocks.lock.mockResolvedValue([{acquired:true}]);
  mocks.read.mockResolvedValue(rows);
  mocks.update.mockResolvedValue(2);
});

it("rejects duplicates, missing or invisible IDs, and stale revisions", async () => {
  expect(isRankOrder([order[0],order[0]])).toBe(false);
  expect((await send([order[0],order[0]])).status).toBe(400);
  expect((await send(order.slice(1))).status).toBe(409);
  expect((await send([{...order[0],id:"secret"}, ...order.slice(1)])).status).toBe(409);
  expect((await send([{...order[0],updatedAt:"2025-01-01"}, ...order.slice(1)])).status).toBe(409);
  expect(mocks.update).not.toHaveBeenCalled();
});

it("preserves distinct score slots and separates ties within signed integer bounds", () => {
  for (const values of [[90,30,10],[2147483647,2147483647,-2147483648],[0,0,0]]) {
    const current=rows.map((row,i)=>({...row,backlogPriority:values[i]}));
    const changes = planRanks(current,order);
    const scores = order.map(({id})=>changes.find(row=>row.id===id)?.priority ?? current.find(row=>row.id===id)!.backlogPriority);
    expect(scores[0]).toBeGreaterThan(scores[1]);
    expect(scores[1]).toBeGreaterThan(scores[2]);
    expect(scores[0]).toBeLessThanOrEqual(2147483647);
    expect(scores[2]).toBeGreaterThanOrEqual(-2147483648);
    if(values[0]===90) expect(scores).toEqual(values);
  }
  expect(()=>planRanks(rows,[])).toThrow(RankConflict);
});

it("denies a viewer before reads",async()=>{
  mocks.access.mockResolvedValue({ok:true,context:{tenantId:"club",actor:{tenantId:"club",permissionKeys:[PERMISSIONS.INITIATIVES_VIEW]}}});
  expect((await send(order)).status).toBe(403);
  expect(mocks.read).not.toHaveBeenCalled();
});

it("writes only changed visible IDs in one tenant-scoped batch",async()=>{
  mocks.read.mockResolvedValue([...rows,{...rows[0],id:"hidden", visibilityScope:"PRIVATE",createdByUserId:"other"}]);
  const response=await send(order);
  expect(response.status).toBe(200);
  expect(mocks.read.mock.calls[0][0].where.tenantId).toBe("club");
  expect(mocks.update).toHaveBeenCalledTimes(1);
  expect(JSON.parse(mocks.update.mock.calls[0][1])).toEqual([{id:"b",priority:2},{id:"c",priority:1}]);
  expect(mocks.update.mock.calls[0][2]).toBe("club");
});

it("rejects partial updates and serialization conflicts",async()=>{
  mocks.update.mockResolvedValueOnce(1).mockRejectedValueOnce({code:"P2034"});
  expect((await send(order)).status).toBe(409);
  expect((await send(order)).status).toBe(409);
});

it("reports a busy club before reading or writing", async () => {
  mocks.lock.mockResolvedValueOnce([{acquired:false}]);
  expect((await send(order)).status).toBe(409);
  expect(mocks.read).not.toHaveBeenCalled();
  expect(mocks.update).not.toHaveBeenCalled();
});

it("distinguishes serialization conflicts from unrelated database errors", async () => {
  for (const code of ["40001", "40P01", "22003"]) {
    mocks.update.mockRejectedValueOnce({code:"P2010",meta:{code}});
    expect((await send(order)).status).toBe(code === "22003" ? 500 : 409);
  }
});
