import { beforeEach, expect, it, vi } from "vitest";
import { TeamCommunicationForbiddenError } from "@/lib/communication/team/team-communication-errors";
import { GET, PATCH, DELETE } from "@/app/api/communication/templates/[templateId]/route";
const mocks=vi.hoisted(()=>({auth:vi.fn(),tenant:vi.fn(),manage:vi.fn(),view:vi.fn(),get:vi.fn(),update:vi.fn(),archive:vi.fn()}));
vi.mock("@/auth",()=>({auth:mocks.auth}));
vi.mock("@/lib/tenants/active-tenant",()=>({getActiveTenant:mocks.tenant}));
vi.mock("@/lib/communication/templates/platform-template-authorization",()=>({requirePlatformTemplateManage:mocks.manage,requirePlatformTemplateView:mocks.view}));
vi.mock("@/lib/communication/templates/platform-template-service",()=>({getPlatformCommunicationTemplate:mocks.get,updatePlatformCommunicationTemplate:mocks.update,archivePlatformCommunicationTemplate:mocks.archive}));
const context={params:Promise.resolve({templateId:"real-template"})};
const request=(body:unknown)=>new Request("https://example.invalid/template",{method:"PATCH",body:JSON.stringify(body)});
beforeEach(()=>{
 vi.resetAllMocks();mocks.auth.mockResolvedValue({user:{id:"actor"}});
 mocks.tenant.mockResolvedValue({id:"tenant",key:"fictional"});
 mocks.update.mockResolvedValue({id:"real-template"});mocks.get.mockResolvedValue({id:"real-template"});
});
it("does not accept caller-overridden tenant, actor or template identifiers",async()=>{
 const response=await PATCH(request({name:"Fiktiv",tenantId:"foreign",actorUserId:"other",templateId:"other-template"}),context);
 expect(response.status).toBe(200);
 expect(mocks.update).toHaveBeenCalledWith(expect.objectContaining({tenantId:"tenant",actorUserId:"actor",templateId:"real-template",name:"Fiktiv"}));
});
it("denies mutation when impersonating or using an alternate subject",async()=>{
 for (const user of [{id:"actor",isImpersonating:true},{id:"actor",effectiveUserId:"another"}]) {
   mocks.auth.mockResolvedValue({user});
   expect((await PATCH(request({name:"Fiktiv"}),context)).status).toBe(403);
   expect((await DELETE(request({}),context)).status).toBe(403);
 }
 expect(mocks.update).not.toHaveBeenCalled();expect(mocks.archive).not.toHaveBeenCalled();
});
it("maps the independent sponsor scope denial without revealing template data",async()=>{
 mocks.get.mockRejectedValue(new TeamCommunicationForbiddenError("SPONSOR_CAMPAIGN_ACCESS_DENIED"));
 mocks.update.mockRejectedValue(new TeamCommunicationForbiddenError("SPONSOR_CAMPAIGN_ACCESS_DENIED"));
 expect((await GET(request({}),context)).status).toBe(403);
 expect((await PATCH(request({name:"Fiktiv"}),context)).status).toBe(403);
});
it("passes the server viewer into the detail read and prevents shared caching",async()=>{
 const response=await GET(request({}),context);
 expect(response.headers.get("cache-control")).toBe("private, no-store");
 expect(mocks.get).toHaveBeenCalledWith({tenantId:"tenant",templateId:"real-template",viewerUserId:"actor"});
});
