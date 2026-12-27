// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST, PATCH } from "../route";
const mocks = vi.hoisted(() => ({ any:vi.fn(), auth:vi.fn(), tenant:vi.fn(), list:vi.fn(), mutate:vi.fn(), suggest:vi.fn() }));
vi.mock("@/lib/permissions/require-api-any-permission", () => ({ requireApiAnyPermission:mocks.any }));
vi.mock("@/lib/permissions/require-api-permission", () => ({ requireApiPermission:mocks.auth }));
vi.mock("@/lib/tenants/active-tenant", () => ({ requireApiActiveTenantId:mocks.tenant }));
vi.mock("@/lib/people/membership-category-service", () => ({ listMembershipCategories:mocks.list,mutateMembershipCategory:mocks.mutate }));
vi.mock("@/lib/people/membership-category-suggestion", () => ({ suggestMembershipCategory: mocks.suggest }));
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
  expect((await GET(new NextRequest("http://fixture.local/api/membership-categories"))).status).toBe(403);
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

function suggestRequest(personId = "person-fixture") {
  return new NextRequest(`http://fixture.local/api/membership-categories?suggestFor=${encodeURIComponent(personId)}`);
}

it("requires people.manage and returns only the active-tenant suggestion with private cache policy", async () => {
  mocks.suggest.mockResolvedValueOnce({ categoryId: "category-a", orgUnitName: "Junioren" });

  const response = await GET(suggestRequest());

  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(mocks.auth).toHaveBeenCalledExactlyOnceWith("people.manage");
  expect(mocks.suggest).toHaveBeenCalledExactlyOnceWith("tenant-a", "person-fixture");
  expect(await response.json()).toMatchObject({ suggestion: { categoryId: "category-a", orgUnitName: "Junioren" } });
});

it("denies a catalogue viewer and impersonation before looking up the person", async () => {
  mocks.auth.mockResolvedValueOnce({ ok: false, status: 403, error: "Forbidden" });
  expect((await GET(suggestRequest())).status).toBe(403);
  mocks.auth.mockResolvedValueOnce({ ok: true, session: { user: { ...actor, isImpersonating: true } } });
  expect((await GET(suggestRequest())).status).toBe(403);
  expect(mocks.suggest).not.toHaveBeenCalled();
});

it("allows manual category selection when a suggestion is unavailable", async () => {
  mocks.list.mockResolvedValueOnce([{ id: "category-a" }]);
  mocks.suggest.mockRejectedValueOnce(new Error("Unavailable"));

  const response = await GET(suggestRequest());

  expect(await response.json()).toEqual({
    categories: [{ id: "category-a" }],
    suggestion: null,
    suggestionUnavailable: true,
  });
});
