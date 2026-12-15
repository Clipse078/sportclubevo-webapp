import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { PATCH } from "@/app/api/club-development/targets/[id]/owner/route";

const f = vi.hoisted(() => ({
  access: vi.fn(), guard: vi.fn(), person: vi.fn(), update: vi.fn(),
}));
vi.mock("@/lib/permissions/require-strategic-api-context", () => ({ requireStrategicApiContext: f.access }));
vi.mock("@/lib/visibility/visibility-guards", () => ({ requireTargetAccess: f.guard }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: (run: (tx:unknown)=>unknown)=>run({target:{updateMany:f.update}, auditLog:{create:vi.fn()}}), person: { findFirst: f.person }, target: { updateMany: f.update } } }));

const request = (data: unknown) => PATCH(new NextRequest("https://test.invalid/api/club-development/targets/g/owner", {
  method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
}), { params: Promise.resolve({id:"g"}) });
const change = { personId:"person", previousId:null };
describe("goal owner", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    f.access.mockResolvedValue({ok:true,context:{tenantId:"club",actor:{permissionKeys:["people.view","targets.manage"]}}});
    f.guard.mockResolvedValue({ok:true});
    f.person.mockResolvedValue({id:"person"});
    f.update.mockResolvedValue({count:1});
  });
  it("checks both people and target permissions before looking up a person", async () => {
    f.access.mockResolvedValueOnce({ok:true,context:{tenantId:"club",actor:{permissionKeys:["targets.manage"]}}});
    expect((await request(change)).status).toBe(403);
    expect(f.access).toHaveBeenCalledWith(["targets.manage"]);
    f.guard.mockResolvedValueOnce({ok:false});
    expect((await request(change)).status).toBe(403);
    expect(f.guard).toHaveBeenCalledWith(expect.objectContaining({access:"write",id:"g"}));
    expect(f.person).not.toHaveBeenCalled();
    expect(f.update).not.toHaveBeenCalled();
  });
  it("rejects missing previous owner and inactive or foreign people", async () => {
    expect((await request({personId:"person"})).status).toBe(400);
    f.person.mockResolvedValueOnce(null);
    expect((await request(change)).status).toBe(404);
    expect(f.person).toHaveBeenCalledWith(expect.objectContaining({where:{id:"person",tenantId:"club",isActive:true}}));
    expect(f.update).not.toHaveBeenCalled();
  });
  it("guards assignment and removal against lost updates", async () => {
    expect((await request(change)).status).toBe(200);
    expect(f.update).toHaveBeenCalledWith({where:{id:"g",tenantId:"club",responsiblePersonId:null},data:{responsiblePersonId:"person"}});
    f.update.mockResolvedValueOnce({count:0});
    expect((await request({personId:null,previousId:"person"})).status).toBe(409);
    expect(f.update).toHaveBeenLastCalledWith({where:{id:"g",tenantId:"club",responsiblePersonId:"person"},data:{responsiblePersonId:null}});
  });
});
