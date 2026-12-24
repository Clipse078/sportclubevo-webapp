// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";
import { PATCH } from "@/app/api/sponsoring/organisations/[id]/route";
import { updateSponsorOrganisation } from "@/lib/sponsoring/sponsor-organisation-service";

const db = vi.hoisted(() => ({
  findFirst: vi.fn(), update: vi.fn(), manage: vi.fn(), transaction: vi.fn(),
}));
vi.mock("@/lib/db/prisma", () => ({
  prisma: {sponsorOrganisation: db, $transaction: db.transaction},
}));
vi.mock("@/lib/sponsoring/sponsor-api-access", () => ({
  requireSponsorApiManage: db.manage, requireSponsorApiView: vi.fn(),
}));
vi.mock("@/lib/sponsoring/sponsor-lifecycle", () => ({
  SponsorLifecycleError: class extends Error {},
  permanentlyDeleteSponsor: vi.fn(), setSponsorArchiveStatus: vi.fn(), setSponsorChannelVisibility: vi.fn(),
}));

const updatedAt = new Date("2026-12-23T14:20:11.343Z");
const revision = updatedAt.toISOString();
function patch(extra: Record<string,unknown>) {
  return PATCH(new Request("https://fixture.invalid/api/sponsoring/organisations/a", {
    method:"PATCH",body:JSON.stringify({name:"Renamed",...extra}),
  }) as NextRequest,{params:Promise.resolve({id:"a"})});
}
describe("Sponsor profile revision",()=>{
  beforeEach(()=>{
    vi.resetAllMocks();
    db.manage.mockResolvedValue({ok:true,ctx:{tenantId:"club",session:{user:{id:"editor"}}}});
    db.findFirst.mockResolvedValue({id:"a",updatedAt,invoiceAddressSameAsCompany:false});
    db.update.mockResolvedValue({id:"a"});
  });
  it("uses authenticated tenant and rendered revision on the actual partial write",async()=>{
    const res=await patch({tenantId:"other",organisationId:"b",expectedRevision:revision});
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({id:"a"});
    expect(db.findFirst.mock.calls[0][0].where).toEqual({tenantId:"club",id:"a"});
    expect(db.update.mock.calls[0][0]).toMatchObject({where:{tenantId:"club",id:"a",updatedAt},data:{name:"Renamed"}});
    expect(Object.keys(db.update.mock.calls[0][0].data)).toEqual(["name"]);
  });
  it.each([null, false, "", "2026-12-23T14:20:11.342Z", {equals:revision}])("blocks a mismatched revision %j before updating colours",async expectedRevision=>{
    const res=await patch({expectedRevision,labelColorChanges:[]});
    expect(res.status).toBe(400);
    expect(db.transaction).not.toHaveBeenCalled();
    expect(db.update).not.toHaveBeenCalled();
  });
  it("detects a second writer after the read",async()=>{
    db.update.mockRejectedValue({code:"P2025"});
    const res=await patch({expectedRevision:revision});
    expect(res.status).toBe(400);
    expect((await res.json()).error).toMatch(/zwischenzeitlich geändert/);
    expect(db.update).toHaveBeenCalledTimes(1);
  });
  it("guards a label colour transaction at the same write boundary",async()=>{
    db.transaction.mockImplementation(fn=>fn({sponsorOrganisation:db}));
    db.update.mockRejectedValue({code:"P2025"});
    expect((await patch({expectedRevision:revision,labelColorChanges:[]})).status).toBe(400);
    expect(db.update.mock.calls[0][0].where).toEqual({id:"a",tenantId:"club",updatedAt});
  });
  it("keeps manager denial before data access",async()=>{
    db.manage.mockResolvedValue({ok:false,response:new Response(null,{status:403})});
    expect((await patch({expectedRevision:revision})).status).toBe(403);
    expect(db.findFirst).not.toHaveBeenCalled();
  });
  it("does not reveal a revision for another club",async()=>{
    db.findFirst.mockResolvedValue(null);
    expect((await patch({expectedRevision:"old"})).status).toBe(404);
    expect(db.update).not.toHaveBeenCalled();
  });
  it("leaves earlier non-address clients compatible",async()=>{
    await updateSponsorOrganisation({tenantId:"club",organisationId:"a",notes:"note"});
    expect(db.update.mock.calls[0][0].where).toEqual({id:"a",tenantId:"club"});
  });
});
