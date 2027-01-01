import { beforeEach, describe, expect, it, vi } from "vitest";
const m=vi.hoisted(()=>({tenant:vi.fn(),authorize:vi.fn(),deps:vi.fn(),read:vi.fn()}));
vi.mock("@/lib/tenants/active-tenant",()=>({getActiveTenantId:m.tenant}));
vi.mock("../campaign-review-access",()=>({campaignConsentDependencies:m.deps}));
vi.mock("../campaign-review-directory",async(importOriginal)=>{
  const original=await importOriginal<typeof import("../campaign-review-directory")>();
  return {...original,readCampaignReviewDirectory:m.read};
});
vi.mock("@/lib/db/prisma",()=>({prisma:{}}));
import { readConsentReviewDirectory } from "@/app/(admin)/dashboard/persons/consent-review-directory-actions";
const actor={tenantId:"club-a",actorPersonId:"person-a"};
const page={rows:[{id:"member-a",name:"Synthetic",imageUrl:null}],total:1,page:0,pages:1};
beforeEach(()=>{
  vi.resetAllMocks();
  m.tenant.mockResolvedValue("club-a");
  m.deps.mockReturnValue({authorize:m.authorize});
  m.authorize.mockResolvedValue(actor);
  m.read.mockResolvedValue(page);
});
describe("consent picker existing authoritative scope",()=>{
  it("uses the active tenant only and reauthorizes after the limited lookup",async()=>{
    expect(await readConsentReviewDirectory({query:" q ",page:0,tenantId:"club-b"})).toEqual({ok:true,...page});
    expect(m.deps).toHaveBeenCalledWith("club-a");
    expect(m.authorize.mock.calls).toEqual([["ISSUE_LINK"],["ISSUE_LINK"]]);
    expect(m.read).toHaveBeenCalledWith("club-a",{query:"q",page:0});
  });
  it("does not read domain data for invalid input or absent active tenant",async()=>{
    expect(await readConsentReviewDirectory({query:"q",page:-1})).toEqual({ok:false});
    expect(m.tenant).not.toHaveBeenCalled();
    m.tenant.mockResolvedValue(null);
    expect(await readConsentReviewDirectory({query:"",page:0})).toEqual({ok:false});
    expect(m.deps).not.toHaveBeenCalled();expect(m.read).not.toHaveBeenCalled();
  });
  it("rejects an absent or wrong-tenant grant before fetching names",async()=>{
    for(const denied of [null,{tenantId:"club-b",actorPersonId:"person-a"}]){
      m.authorize.mockResolvedValue(denied);
      expect(await readConsentReviewDirectory({query:"",page:0})).toEqual({ok:false});
    }
    expect(m.read).not.toHaveBeenCalled();
  });
  it("discards the page when authority is revoked or actor changes during its read",async()=>{
    for(const denied of [null,{tenantId:"club-a",actorPersonId:"changed"},{tenantId:"club-b",actorPersonId:"person-a"}]){
      m.authorize.mockResolvedValueOnce(actor).mockResolvedValueOnce(denied);
      expect(await readConsentReviewDirectory({query:"",page:0})).toEqual({ok:false});
    }
    expect(m.read).toHaveBeenCalledTimes(3);
  });
  it("fails closed on a database error without returning details",async()=>{
    m.read.mockRejectedValue(Error("private-db-fixture"));
    expect(await readConsentReviewDirectory({query:"",page:0})).toEqual({ok:false});
  });
});
