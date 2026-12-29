import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { PATCH } from "@/app/api/club-development/targets/[id]/owner/route";

const f = vi.hoisted(() => ({
  access: vi.fn(), guard: vi.fn(), person: vi.fn(), update: vi.fn(), find: vi.fn(), audit: vi.fn(), notify: vi.fn(), actorBind: vi.fn(),
}));
vi.mock("@/lib/permissions/require-strategic-api-context", () => ({ requireStrategicApiContext: f.access }));
vi.mock("@/lib/visibility/visibility-guards", () => ({ requireTargetAccess: f.guard }));
vi.mock("@/lib/notifications/target-producer", () => ({ notifyTargetOwner: f.notify, prepareAssignmentRecipient: async () => null }));
vi.mock("@/lib/db/prisma", () => ({ prisma: { $transaction: (run: (tx:unknown)=>unknown)=>run({target:{updateMany:f.update,findFirst:f.find}, person:{findFirst:f.person}, auditLog:{create:f.audit}, $queryRaw:f.actorBind}), person: { findFirst: f.person }, target: { updateMany: f.update } } }));

const request = (data: unknown) => PATCH(new NextRequest("https://test.invalid/api/club-development/targets/g/owner", {
  method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data),
}), { params: Promise.resolve({id:"g"}) });
const change = { personId:"person", previousId:null };
describe("goal owner", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    f.access.mockResolvedValue({ok:true,context:{tenantId:"club",actor:{userId:"sender",permissionKeys:["people.view","targets.manage"]}}});
    f.guard.mockResolvedValue({ok:true});
    f.person.mockResolvedValue({id:"person"});
    f.update.mockResolvedValue({count:1});
    f.audit.mockResolvedValue({id:"change"});
    f.find.mockResolvedValue({id:"g"});
  });
  it("checks both people and target permissions before looking up a person", async () => {
    f.access.mockResolvedValueOnce({ok:true,context:{tenantId:"club",actor:{userId:"sender",permissionKeys:["targets.manage"]}}});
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
    expect(f.update).toHaveBeenCalledWith({where:{id:"g",tenantId:"club",responsiblePersonId:null,status:{not:"COMPLETED"}},data:{responsiblePersonId:"person"}});
    f.update.mockResolvedValueOnce({count:0});
    expect((await request({personId:null,previousId:"person"})).status).toBe(409);
    expect(f.notify).toHaveBeenCalledExactlyOnceWith(expect.anything(),{tenantId:"club",targetId:"g",actorUserId:"sender",previousPersonId:null,personId:"person",eventId:"change"},null);
    expect(f.update).toHaveBeenLastCalledWith({where:{id:"g",tenantId:"club",responsiblePersonId:"person",status:{not:"COMPLETED"}},data:{responsiblePersonId:null}});
  });
  it("records no change or notification for an unchanged assignment", async () => {
    expect((await request({personId:"person",previousId:"person"})).status).toBe(200);
    expect(f.update).not.toHaveBeenCalled();
    expect(f.audit).not.toHaveBeenCalled();
    expect(f.notify).not.toHaveBeenCalled();
    f.find.mockResolvedValueOnce(null);
    expect((await request({personId:"person",previousId:"person"})).status).toBe(409);
  });
});
