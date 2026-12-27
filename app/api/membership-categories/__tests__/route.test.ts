// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST, PATCH } from "../route";
const mocks = vi.hoisted(() => ({ any:vi.fn(), auth:vi.fn(), tenant:vi.fn(), list:vi.fn(), mutate:vi.fn() }));
vi.mock("@/lib/permissions/require-api-any-permission", () => ({ requireApiAnyPermission:mocks.any }));
vi.mock("@/lib/permissions/require-api-permission", () => ({ requireApiPermission:mocks.auth }));
vi.mock("@/lib/tenants/active-tenant", () => ({ requireApiActiveTenantId:mocks.tenant }));
vi.mock("@/lib/people/membership-category-service", () => ({ listMembershipCategories:mocks.list,mutateMembershipCategory:mocks.mutate }));
const actor={id:"admin",activeTenantId:"tenant-a"};
const body={name:"Kinderfussball",colorHex:"#165C36",legacyType:"ACTIVE_MEMBER"};
const req=(method:string, payload:unknown)=>new NextRequest("http://fixture.local/api/membership-categories",{method,body:JSON.stringify(payload),headers:{"Content-Type":"application/json"}});
beforeEach(()=>{vi.clearAllMocks(); const access={ok:true,session:{user:actor}};mocks.any.mockResolvedValue(access);mocks.auth.mockResolvedValue(access);mocks.tenant.mockResolvedValue({ok:true,tenantId:"tenant-a"});mocks.list.mockResolvedValue([]);mocks.mutate.mockResolvedValue({ok:true,category:{id:"c1",...body}});});
it("cannot select a foreign tenant from an input body",async()=>{
  const r=await POST(req("POST",{...body,tenantId:"tenant-b"}));expect(r.status).toBe(201);
  expect(mocks.mutate).toHaveBeenCalledWith("tenant-a",actor,{type:"create",values:{name:"Kinderfussball",normalizedName:"kinderfussball",colorHex:"#165C36"},legacyType:"ACTIVE_MEMBER"});
});
it("denies an unauthorised caller or mismatched active tenant",async()=>{
  mocks.auth.mockResolvedValueOnce({ok:false,status:403,error:"Forbidden"});
  expect((await POST(req("POST",body))).status).toBe(403);
  mocks.tenant.mockResolvedValue({ok:true,tenantId:"tenant-b"});
  expect((await GET()).status).toBe(403);
  expect((await POST(req("POST",body))).status).toBe(403);
  expect(mocks.mutate).not.toHaveBeenCalled();expect(mocks.list).not.toHaveBeenCalled();
});
it("rejects unsafe colours and legacy class rewrites",async()=>{
  expect((await POST(req("POST",{...body,colorHex:"url(x)"}))).status).toBe(400);
  expect((await PATCH(req("PATCH",{...body,id:"c1",version:"v1",action:"edit"}))).status).toBe(400);
  expect(mocks.mutate).not.toHaveBeenCalled();
});
it("propagates stale-version conflict without hiding it",async()=>{
  mocks.mutate.mockResolvedValue({ok:false,status:409,error:"Changed"});
  expect((await PATCH(req("PATCH",{id:"c1",version:"v1",action:"archive"}))).status).toBe(409);
});
