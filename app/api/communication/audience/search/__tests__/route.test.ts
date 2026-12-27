import { beforeEach, describe, expect, it, vi } from "vitest";
const m=vi.hoisted(()=>({auth:vi.fn(),tenant:vi.fn(),caps:vi.fn(),search:vi.fn()}));
vi.mock("@/auth",()=>({auth:m.auth}));
vi.mock("@/lib/tenants/active-tenant",()=>({getActiveTenant:m.tenant}));
vi.mock("@/lib/communication/audience/communication-audience-capabilities",async(importOriginal)=>({
  ...await importOriginal<typeof import("@/lib/communication/audience/communication-audience-capabilities")>(),
  resolveCommunicationAudienceCapabilities:m.caps,
}));
vi.mock("@/lib/communication/audience/communication-audience-search-service",()=>({searchCommunicationAudienceTargets:m.search}));
import { GET } from "../route";
import { GET as capabilitiesGET } from "../../capabilities/route";
const limited={wholeOrganisation:false,orgUnits:true,teams:true,roles:true,targetGroups:false,persons:true,externalContacts:false};
const request=(kind:string,context="DIRECT")=>new Request(`https://example.invalid?kind=${kind}&context=${context}&q=test`);
beforeEach(()=>{
  vi.resetAllMocks();
  m.auth.mockResolvedValue({user:{id:"platform",effectiveUserId:"scoped"}});
  m.tenant.mockResolvedValue({id:"club",key:"club"});
  m.caps.mockResolvedValue(limited);
  m.search.mockResolvedValue([{id:"fictional",label:"Fiktives Team"}]);
});
describe("shared audience legacy search and capability parity",()=>{
  it("does not let a restricted direct composer bypass an unavailable target-group source",async()=>{
    const response=await GET(request("targetGroup"));
    expect(response.status).toBe(403);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(m.search).not.toHaveBeenCalled();
  });
  it("only searches authorized sources with the effective actor and rechecks before return",async()=>{
    const result=await GET(request("team"));
    expect(result.status).toBe(200);
    expect(result.headers.get("cache-control")).toBe("private, no-store");
    expect(m.search).toHaveBeenCalledWith(expect.objectContaining({tenantId:"club",senderUserId:"scoped",discoverContext:"DIRECT",kind:"team"}));
    expect(m.caps).toHaveBeenCalledTimes(2);
  });
  it("withholds private search data when permissions shrink during a query",async()=>{
    m.caps.mockResolvedValueOnce(limited).mockResolvedValueOnce({...limited,teams:false});
    const result=await GET(request("team"));
    expect(result.status).toBe(403);
    expect(await result.json()).toEqual({error:"Kein Zugriff."});
  });
  it("does not normalize a forged context to organization",async()=>{
    expect((await GET(request("team","BOGUS"))).status).toBe(400);
    expect(m.search).not.toHaveBeenCalled();
  });
  it("capabilities preserves target group management context and effective actor, without caching",async()=>{
    const response=await capabilitiesGET(request("team","TARGET_GROUP_MANAGEMENT"));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(m.caps).toHaveBeenCalledWith(expect.objectContaining({tenantId:"club",userId:"scoped",discoverContext:"TARGET_GROUP_MANAGEMENT"}));
  });
});
