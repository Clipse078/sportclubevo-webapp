// @vitest-environment node
import { beforeEach, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST, PATCH } from "../route";
import { GET as GET_RECORDS, PATCH as PATCH_RECORD } from "../review/legacy/route";
const mocks = vi.hoisted(() => ({ any:vi.fn(), auth:vi.fn(), tenant:vi.fn(), list:vi.fn(), mutate:vi.fn(), initialize:vi.fn(), suggest:vi.fn(), review:vi.fn(), records:vi.fn(), assign:vi.fn() }));
vi.mock("@/lib/permissions/require-api-any-permission", () => ({ requireApiAnyPermission:mocks.any }));
vi.mock("@/lib/permissions/require-api-permission", () => ({ requireApiPermission:mocks.auth }));
vi.mock("@/lib/tenants/active-tenant", () => ({ requireApiActiveTenantId:mocks.tenant }));
vi.mock("@/lib/people/membership-category-service", () => ({ listMembershipCategories:mocks.list,mutateMembershipCategory:mocks.mutate,initializeMembershipCategories:mocks.initialize }));
vi.mock("@/lib/people/membership-category-suggestion", () => ({ suggestMembershipCategory: mocks.suggest }));
vi.mock("@/lib/people/membership-category-review", () => ({ readMembershipCategoryReview: mocks.review, readMembershipLegacyRecords: mocks.records }));
vi.mock("@/lib/people/membership-service", () => ({ updateCategorizedMembership: mocks.assign, MembershipCategoryAssignmentError: class extends Error {} }));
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


const reviewRequest = (query = "review=legacy") =>
  new NextRequest("http://fixture.local/api/membership-categories?" + query);

it("returns only the own club's aggregate legacy review through a private response", async () => {
  const review = { day: "2026-12-27", rows: [{ legacyType: "ACTIVE_MEMBER", current: 3, unclassified: 2, archived: 1 }] };
  mocks.review.mockResolvedValueOnce(review);
  const response = await GET(reviewRequest());
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(mocks.auth).toHaveBeenCalledExactlyOnceWith("users.manage_memberships");
  expect(mocks.review).toHaveBeenCalledExactlyOnceWith("tenant-a", "admin");
  expect(await response.json()).toEqual({ review });
  expect(mocks.list).not.toHaveBeenCalled();
  expect(mocks.suggest).not.toHaveBeenCalled();
});

it.each(["review=other", "review=legacy&tenantId=tenant-b", "review=legacy&suggestFor=p", "review=legacy&review=legacy"])(
  "rejects out-of-scope legacy review query %s",
  async query => {
    expect((await GET(reviewRequest(query))).status).toBe(400);
    expect(mocks.review).not.toHaveBeenCalled();
  },
);

it.each([{ isImpersonating: true }, { effectiveUserId: "other" }, { actorUserId: "other" }])(
  "declines substituted identities in the legacy review", async claims => {
    mocks.auth.mockResolvedValueOnce({ ok: true, session: { user: { ...actor, ...claims } } });
    expect((await GET(reviewRequest())).status).toBe(403);
    expect(mocks.review).not.toHaveBeenCalled();
  },
);

it("checks session tenant mismatch and fresh permission loss before showing counts", async () => {
  mocks.tenant.mockResolvedValueOnce({ ok: true, tenantId: "tenant-b" });
  expect((await GET(reviewRequest())).status).toBe(403);
  expect(mocks.review).not.toHaveBeenCalled();
  mocks.review.mockResolvedValueOnce(null);
  const response = await GET(reviewRequest());
  expect(response.status).toBe(403);
  expect(response.headers.get("cache-control")).toBe("private, no-store");
});

it("does not turn unavailable legacy data into a zero count or expose storage errors", async () => {
  mocks.review.mockRejectedValueOnce(new Error("protected local fixture"));
  const response = await GET(reviewRequest());
  expect(response.status).toBe(503);
  expect(await response.json()).toEqual({ error: "Der Bestand konnte nicht geprüft werden." });
});

it("initialises an empty catalogue only through explicit tenant-bound input", async () => {
  mocks.initialize.mockResolvedValueOnce({ ok: true, categories: [{ id: "c1", ...body }] });
  const payload = { action: "initialize", categories: [body] };
  const response = await POST(req("POST", payload));
  expect(response.status).toBe(201);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(mocks.initialize).toHaveBeenCalledExactlyOnceWith("tenant-a", actor, [body]);
  expect(mocks.mutate).not.toHaveBeenCalled();
  expect((await POST(req("POST", { ...payload, tenantId: "tenant-b" }))).status).toBe(400);
  expect(mocks.initialize).toHaveBeenCalledTimes(1);
});

it("does not publish partial starter results or internal error details", async () => {
  mocks.initialize.mockRejectedValueOnce(new Error("Protected synthetic storage error"));
  const payload = { action: "initialize", categories: [body] };
  const failed = await POST(req("POST", payload));
  expect(failed.status).toBe(503);
  expect(await failed.json()).toEqual({ error: "Die Einrichtung konnte nicht gespeichert werden." });
  mocks.initialize.mockResolvedValueOnce({ ok: false, status: 409, error: "Changed" });
  expect((await POST(req("POST", payload))).status).toBe(409);
});

it("validates date-scoped suggestion refresh and rejects foreign/ambiguous input", async () => {
  const get=(query:string)=>GET(new NextRequest("http://fixture.local/api/membership-categories?"+query));
  mocks.suggest.mockResolvedValue({categoryId:"category-a",orgUnitName:"Junioren",source:"team"});
  expect((await get("suggestFor=person-fixture&onDate=2027-06-30")).status).toBe(200);
  expect(mocks.suggest).toHaveBeenCalledExactlyOnceWith("tenant-a","person-fixture","2027-06-30");
  expect((await get("suggestFor=person-fixture&onDate=2027-02-30")).status).toBe(400);
  expect((await get("suggestFor=person-fixture&onDate=2027-06-30&tenantId=tenant-b")).status).toBe(400);
  expect(mocks.suggest).toHaveBeenCalledTimes(1);
});

const recordUrl = "http://fixture.local/api/membership-categories/review/legacy";
const recordBody = {personId:"person-a",membershipId:"membership-a",categoryId:"category-a",expectedUpdatedAt:"2026-12-26T11:22:33.000Z"};
const recordPatch = (payload:unknown) => new NextRequest(recordUrl,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload)});
it("loads a private bounded record page from the active tenant only and rejects extra parameters", async () => {
  mocks.records.mockResolvedValueOnce({day:"2026-12-27",records:[],next:null});
  const response = await GET_RECORDS(new NextRequest(recordUrl+"?filter=unclassified&after=member-a"));
  expect(response.status).toBe(200);
  expect(response.headers.get("Cache-Control")).toBe("private, no-store");
  expect(mocks.records).toHaveBeenCalledExactlyOnceWith("tenant-a","admin","unclassified","member-a");
  expect((await GET_RECORDS(new NextRequest(recordUrl+"?filter=all&filter=archived"))).status).toBe(400);
  expect((await GET_RECORDS(new NextRequest(recordUrl+"?tenantId=foreign"))).status).toBe(400);
});
it("accepts only one explicit versioned assignment and rejects unrelated changes", async () => {
  mocks.assign.mockResolvedValueOnce({id:"membership-a"});
  expect((await PATCH_RECORD(recordPatch(recordBody))).status).toBe(200);
  expect(mocks.assign).toHaveBeenCalledExactlyOnceWith("tenant-a","person-a","membership-a","category-a",{},actor,{expectedUpdatedAt:recordBody.expectedUpdatedAt});
  expect((await PATCH_RECORD(recordPatch({...recordBody,tenantId:"foreign"}))).status).toBe(400);
  expect((await PATCH_RECORD(recordPatch({...recordBody,expectedUpdatedAt:"2026-02-30T00:00:00.000Z"}))).status).toBe(400);
  expect(mocks.assign).toHaveBeenCalledTimes(1);
});
it("denies named records and writes on impersonation or foreign tenant", async () => {
  mocks.auth.mockResolvedValueOnce({ok:true,session:{user:{...actor,isImpersonating:true}}});
  expect((await GET_RECORDS(new NextRequest(recordUrl))).status).toBe(403);
  mocks.tenant.mockResolvedValueOnce({ok:true,tenantId:"foreign"});
  expect((await PATCH_RECORD(recordPatch(recordBody))).status).toBe(403);
  expect(mocks.records).not.toHaveBeenCalled();
  expect(mocks.assign).not.toHaveBeenCalled();
});
