// @vitest-environment node
import {beforeEach,expect,it,vi} from "vitest";
import type {NextRequest} from "next/server";
import {GET} from "@/app/api/website-pages/route";
import WebsitePagesAdminPage from "@/app/(admin)/dashboard/website/pages/page";
import {PERMISSIONS as P} from "@/lib/permissions/permissions";

const f=vi.hoisted(()=>({
  auth:vi.fn(),tenant:vi.fn(),active:vi.fn(),member:vi.fn(),rights:vi.fn(),deletion:vi.fn(),
  list:vi.fn(),count:vi.fn(),live:vi.fn(),
}));
vi.mock("@/auth",()=>({auth:f.auth}));
vi.mock("next/navigation",()=>({redirect:(url:string)=>{throw Error(url)},notFound:()=>{throw Error("notFound")}}));
vi.mock("@/lib/db/prisma",()=>({prisma:{
  user:{findUnique:f.active},tenantMembership:{findFirst:f.member},websitePage:{findMany:f.list,count:f.count},
}}));
vi.mock("@/lib/permissions/services/effective-permission-resolver",()=>({createEffectivePermissionResolver:()=>({
  getEffectivePermissions:f.rights,hasTenantDeletionAuthority:f.deletion,
})}));
vi.mock("@/lib/auth/get-request-auth-session",()=>({getRequestAuthSession:f.auth}));
vi.mock("@/lib/permissions/request-effective-permissions",()=>({getRequestEffectivePermissions:f.live}));
vi.mock("@/lib/tenants/active-tenant",()=>({requireTenantContext:f.tenant}));
vi.mock("@/components/admin/cms/WebsiteWorkspaceTabs",()=>({WebsiteWorkspaceTabs:()=>null}));
vi.mock("@/components/admin/pages/WebsitePageCreateTrigger",()=>({default:()=>null}));
vi.mock("@/components/admin/pages/WebsitePageList",()=>({default:()=>null}));
vi.mock("@/components/ui/page",()=>({PageShell:()=>null}));
vi.mock("@/components/ui/patterns/ListPagePattern",()=>({ListPagePattern:()=>null}));

function current(...tenant:string[]) {
  f.rights.mockResolvedValue({platform:[],tenant});
  f.live.mockResolvedValue({platform:[],tenant});
}
beforeEach(()=>{
  vi.resetAllMocks();
  f.auth.mockResolvedValue({user:{id:"user",activeTenantId:"club",permissionKeys:[P.WEBSITE_MANAGE]}});
  f.tenant.mockResolvedValue({id:"club",approvedDataOnly:true});
  f.active.mockResolvedValue({isActive:true});
  f.member.mockResolvedValue({id:"membership"});
  f.list.mockResolvedValue([]);
  f.count.mockResolvedValue(0);
  f.deletion.mockResolvedValue(false);
  current(P.WEBSITE_MANAGE);
});
const read=(query:string)=>GET(new Request("https://pages.invalid/api/website-pages?"+query) as NextRequest);

it.each(["missing","inactive","membership","rights","tenant"])("rejects %s before listing website pages",async reason=>{
  if(reason==="missing") f.auth.mockResolvedValue(null);
  if(reason==="inactive") f.active.mockResolvedValue({isActive:false});
  if(reason==="membership") f.member.mockResolvedValue(null);
  if(reason==="rights") current(P.WEBSITE_VIEW,P.NEWS_MANAGE);
  if(reason==="tenant") f.auth.mockResolvedValue({user:{id:"user",activeTenantId:null}});
  expect([401,403]).toContain((await read("directory=publish")).status);
  expect(f.list).not.toHaveBeenCalled();
  expect(f.count).not.toHaveBeenCalled();
});
it("binds rows and count to the current actor and tenant without returning notes",async()=>{
  f.auth.mockResolvedValue({user:{id:"admin",effectiveUserId:"user",activeTenantId:"club"}});
  f.count.mockResolvedValue(127);
  const response=await read("directory=publish&limit=25&offset=100&tenantId=other&status=DRAFT");
  expect(response.headers.get("cache-control")).toContain("no-store");
  expect(f.rights).toHaveBeenCalledWith({userId:"user",tenantId:"club"});
  expect(f.member).toHaveBeenCalledWith(expect.objectContaining({where:{userId:"user",tenantId:"club",isActive:true,tenant:{status:"ACTIVE"}}}));
  expect(f.list).toHaveBeenCalledWith({
    where:{tenantId:"club",status:"DRAFT"},skip:100,take:25,
    orderBy:[{updatedAt:"desc"},{id:"desc"}],
    select:{id:true,title:true,slug:true,status:true,publishedAt:true,updatedAt:true},
  });
  expect(f.count).toHaveBeenCalledWith({where:{tenantId:"club",status:"DRAFT"}});
  expect((await response.json()).meta).toEqual({offset:100,total:127,limit:25});
});
it("retains the original manager response shape without invalid pagination",async()=>{
  await read("limit=-3&offset=NaN");
  expect(f.list.mock.calls[0]![0]).toMatchObject({where:{tenantId:"club"},take:50,skip:0,select:{seoTitle:true}});
});
it("does not borrow operator deletion authority",async()=>{
  f.auth.mockResolvedValue({user:{id:"admin",effectiveUserId:"user",activeTenantId:"club"}});
  f.deletion.mockResolvedValue(true);
  const page=await WebsitePagesAdminPage();
  expect(page.props.children.props.children.props.canDelete).toBe(false);
  expect(f.deletion).not.toHaveBeenCalled();
});
it("checks permanent deletion separately",async()=>{
  f.deletion.mockResolvedValue(true);
  const page=await WebsitePagesAdminPage();
  expect(page.props.children.props.children.props.canDelete).toBe(true);
  expect(f.deletion).toHaveBeenCalledWith({userId:"user",tenantId:"club",permission:P.WEBSITE_DELETE});
});
it("rejects a page with a conflicting tenant context",async()=>{
  f.tenant.mockResolvedValue({id:"other"});
  await expect(WebsitePagesAdminPage()).rejects.toThrow("notFound");
  expect(f.deletion).not.toHaveBeenCalled();
});
