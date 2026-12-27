import { beforeEach,describe,expect,it,vi } from "vitest";
import { NextRequest } from "next/server";
const mocks=vi.hoisted(()=>({permission:vi.fn(),tenant:vi.fn(),create:vi.fn(),update:vi.fn(),archive:vi.fn(),duplicate:vi.fn()}));
vi.mock("@/lib/permissions/require-api-permission",()=>({requireApiPermission:mocks.permission}));
vi.mock("@/lib/tenants/queries",()=>({getTenantFromSession:mocks.tenant}));
vi.mock("@/lib/permissions/services/effective-permission-resolver",()=>({readFreshRecordSources:vi.fn()}));
vi.mock("@/lib/communication/zielgruppen/management-service",()=>({
  createZielgruppe:mocks.create,updateZielgruppe:mocks.update,archiveZielgruppe:mocks.archive,duplicateZielgruppe:mocks.duplicate,
  ZielgruppeManagementError:class extends Error {},
}));
import {POST as create} from "../../route";
import {PATCH,DELETE} from "../route";
import {POST as duplicate} from "../duplicate/route";
const route={params:Promise.resolve({id:"fixture"})};
const req=(method:string,body:unknown)=>new NextRequest("http://localhost/api/target-groups/fixture",{method,body:JSON.stringify(body),headers:{"Content-Type":"application/json"}});
describe("target group mutation routes",()=>{
  beforeEach(()=>{
    vi.clearAllMocks();
    mocks.tenant.mockResolvedValue({id:"fiction",key:"fiction"});
    mocks.permission.mockResolvedValue({ok:true,session:{user:{id:"actor",activeTenantId:"fiction"}}});
    const result={id:"fixture",key:"fixture",name:"Synthetic",status:"ACTIVE",updatedAt:new Date()};
    mocks.create.mockResolvedValue(result);mocks.update.mockResolvedValue(result);mocks.duplicate.mockResolvedValue(result);
  });
  it("denies impersonated create, patch, archive and duplication",async()=>{
    mocks.permission.mockResolvedValue({ok:true,session:{user:{id:"actor",activeTenantId:"fiction",effectiveUserId:"other",isImpersonating:true}}});
    expect((await create(req("POST",{}))).status).toBe(403);
    expect((await PATCH(req("PATCH",{}),route)).status).toBe(403);
    expect((await DELETE(req("DELETE",{}),route)).status).toBe(403);
    expect((await duplicate(req("POST",{}),route)).status).toBe(403);
    for(const method of [mocks.create,mocks.update,mocks.archive,mocks.duplicate]) expect(method).not.toHaveBeenCalled();
  });
  it("ignores forged actor, tenant and target IDs in request body, and preserves version",async()=>{
    const expectedUpdatedAt=new Date().toISOString();
    const response=await PATCH(req("PATCH",{tenantId:"other",actor:{userId:"other"},targetGroupId:"other",name:"Synthetic",expectedUpdatedAt}),route);
    expect(response.status).toBe(200);
    expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({tenantId:"fiction",actor:{tenantKey:"fiction",userId:"actor"},targetGroupId:"fixture",expectedUpdatedAt}));
  });
  it("rejects malformed JSON shape and status without writing",async()=>{
    for(const body of [null,[],{}, {status:"invalid"},{name:"Synthetic",expectedUpdatedAt:[]}]){
      expect((await PATCH(req("PATCH",body),route)).status).toBe(400);
    }
    expect(mocks.update).not.toHaveBeenCalled();
  });
});
