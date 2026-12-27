import { beforeEach, expect, it, vi } from "vitest";
import { TeamCommunicationForbiddenError } from "@/lib/communication/team/team-communication-errors";
import { GET } from "@/app/api/communication/campaign/sponsor-audience/route";
const mocks=vi.hoisted(()=>({auth:vi.fn(),tenant:vi.fn(),send:vi.fn(),scope:vi.fn(),options:vi.fn(),categories:vi.fn()}));
vi.mock("@/auth",()=>({auth:mocks.auth}));
vi.mock("@/lib/tenants/active-tenant",()=>({getActiveTenant:mocks.tenant}));
vi.mock("@/lib/communication/campaign/campaign-authorization",()=>({requireCampaignSend:mocks.send}));
vi.mock("@/lib/sponsoring/sponsor-authorization",()=>({requireSponsorAudienceSelect:mocks.scope}));
vi.mock("@/lib/communication/campaign/campaign-sponsor-options",()=>({loadCampaignSponsorOptions:mocks.options}));
vi.mock("@/lib/db/prisma",()=>({prisma:{sponsorCategory:{findMany:mocks.categories}}}));
beforeEach(()=>{
 vi.resetAllMocks();mocks.auth.mockResolvedValue({user:{id:"fictional"}});
 mocks.tenant.mockResolvedValue({id:"fictional-tenant",key:"fictional"});
 mocks.send.mockResolvedValue(undefined);mocks.scope.mockResolvedValue(undefined);
 mocks.options.mockResolvedValue({canPlanSponsorCampaign:true,organisations:[]});
 mocks.categories.mockResolvedValue([{id:"c",name:"Fiktiv"}]);
});
it("responds without any options or categories when campaign permission is missing",async()=>{
 mocks.send.mockRejectedValue(new TeamCommunicationForbiddenError("denied"));
 expect((await GET()).status).toBe(403);
 expect(mocks.options).not.toHaveBeenCalled();expect(mocks.categories).not.toHaveBeenCalled();
});
it("does not expose category data for an actor lacking sponsor scope",async()=>{
 mocks.options.mockResolvedValue({canPlanSponsorCampaign:false,organisations:[]});
 expect((await GET()).status).toBe(403);expect(mocks.categories).not.toHaveBeenCalled();
});
it("withholds rows if the sponsor scope was revoked during category retrieval",async()=>{
 mocks.scope.mockRejectedValue(new TeamCommunicationForbiddenError("revoked"));
 const response=await GET();
 expect(response.status).toBe(403);expect(await response.json()).toEqual({error:"Forbidden"});
});
it("returns a scoped private no-store response",async()=>{
 const response=await GET();
 expect(response.status).toBe(200);expect(response.headers.get("cache-control")).toBe("private, no-store");
 expect(mocks.categories).toHaveBeenCalledWith(expect.objectContaining({where:{tenantId:"fictional-tenant",isActive:true}}));
 expect(mocks.send).toHaveBeenCalledTimes(2);
 expect(await response.json()).toEqual({organisations:[],categories:[{id:"c",name:"Fiktiv"}]});
});
