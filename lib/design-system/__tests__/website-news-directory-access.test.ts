// @vitest-environment node
import {beforeEach,expect,it,vi} from "vitest";
import type {NextRequest} from "next/server";
import {GET} from "@/app/api/news/route";
import NewsAdminPage from "@/app/(admin)/dashboard/website/news/page";
import {PERMISSIONS as P} from "@/lib/permissions/permissions";

const f=vi.hoisted(()=>({
  auth:vi.fn(),tenant:vi.fn(),active:vi.fn(),member:vi.fn(),rights:vi.fn(),deletion:vi.fn(),
  list:vi.fn(),count:vi.fn(),live:vi.fn(),
}));
vi.mock("@/auth",()=>({auth:f.auth}));
vi.mock("next/navigation",()=>({redirect:(url:string)=>{throw Error(url)},notFound:()=>{throw Error("notFound")}}));
vi.mock("@/lib/db/prisma",()=>({prisma:{
  user:{findUnique:f.active},tenantMembership:{findFirst:f.member},newsArticle:{findMany:f.list,count:f.count},
}}));
vi.mock("@/lib/permissions/services/effective-permission-resolver",()=>({createEffectivePermissionResolver:()=>({
  getEffectivePermissions:f.rights,hasTenantDeletionAuthority:f.deletion,
})}));
vi.mock("@/lib/auth/get-request-auth-session",()=>({getRequestAuthSession:f.auth}));
vi.mock("@/lib/permissions/request-effective-permissions",()=>({getRequestEffectivePermissions:f.live}));
vi.mock("@/lib/tenants/active-tenant",()=>({requireTenantContext:f.tenant}));
vi.mock("@/lib/cms/rich-text",()=>({isRichTextValue:()=>false}));
vi.mock("@/components/admin/news/NewsArticleCreateTrigger",()=>({default:()=>null}));
vi.mock("@/components/admin/news/NewsArticleList",()=>({default:()=>null}));
vi.mock("@/components/ui/page",()=>({PageShell:()=>null}));
vi.mock("@/components/ui/patterns/ListPagePattern",()=>({ListPagePattern:()=>null}));

function current(...tenant:string[]) {
  f.rights.mockResolvedValue({platform:[],tenant});
  f.live.mockResolvedValue({platform:[],tenant});
}
beforeEach(()=>{
  vi.resetAllMocks();
  f.auth.mockResolvedValue({user:{id:"user",activeTenantId:"club",permissionKeys:[P.NEWS_MANAGE]}});
  f.tenant.mockResolvedValue({id:"club",approvedDataOnly:true});
  f.active.mockResolvedValue({isActive:true});
  f.member.mockResolvedValue({id:"membership"});
  f.list.mockResolvedValue([]);
  f.count.mockResolvedValue(0);
  f.deletion.mockResolvedValue(false);
  current(P.NEWS_VIEW);
});
const read=(query:string)=>GET(new Request("https://news.invalid/api/news?"+query) as NextRequest);

it("limits an old manager session with current reader rights to published directory fields",async()=>{
  const response=await read("status=DRAFT&tenantId=other");
  expect(response.status).toBe(200);
  expect(f.list.mock.calls[0]![0].where).toEqual({tenantId:"club",status:"PUBLISHED"});
  expect(f.count).toHaveBeenCalledWith({where:{tenantId:"club",status:"PUBLISHED"}});
  expect(Object.keys(f.list.mock.calls[0]![0].select).sort()).toEqual(["id","publishedAt","slug","status","title","updatedAt"]);
  const page=await NewsAdminPage();
  expect(page.props.children.props.headerActions).toBeUndefined();
  expect(page.props.children.props.children.props).toMatchObject({readOnly:true,canPublish:false,canDelete:false});
  expect(f.deletion).not.toHaveBeenCalled();
});
it.each(["edit","publish"])("does not trust requested %s access",async directory=>{
  const result=await read("directory="+directory);
  expect(result.status).toBe(403);
  expect(f.list).not.toHaveBeenCalled();
  expect(f.count).not.toHaveBeenCalled();
});
it.each(["missing","inactive","membership","rights","tenant"])("rejects %s before article reads",async reason=>{
  if(reason==="missing") f.auth.mockResolvedValue(null);
  if(reason==="inactive") f.active.mockResolvedValue({isActive:false});
  if(reason==="membership") f.member.mockResolvedValue(null);
  if(reason==="rights") current();
  if(reason==="tenant") f.auth.mockResolvedValue({user:{id:"user",activeTenantId:null}});
  expect([401,403]).toContain((await read("directory=read")).status);
  expect(f.list).not.toHaveBeenCalled();
  expect(f.count).not.toHaveBeenCalled();
});
it("uses current actor rights and server tenant for stable pages, status and count",async()=>{
  current(P.NEWS_MANAGE);
  f.count.mockResolvedValue(127);
  f.auth.mockResolvedValue({user:{id:"user",effectiveUserId:"member",activeTenantId:"club",permissionKeys:[]}});
  const result=await read("directory=publish&status=DRAFT&limit=25&offset=100&tenantId=other");
  expect(result.status).toBe(200);
  expect(f.member).toHaveBeenCalledWith(expect.objectContaining({where:{tenantId:"club",userId:"member",isActive:true,tenant:{status:"ACTIVE"}}}));
  expect(f.rights).toHaveBeenCalledTimes(1);
  expect(f.rights).toHaveBeenCalledWith({tenantId:"club",userId:"member"});
  expect(f.live).not.toHaveBeenCalled();
  expect(f.list).toHaveBeenCalledWith({
    where:{tenantId:"club",status:"DRAFT"},orderBy:[{updatedAt:"desc"},{id:"desc"}],take:25,skip:100,
    select:{id:true,title:true,slug:true,status:true,publishedAt:true,updatedAt:true},
  });
  expect((await result.json()).meta).toMatchObject({total:127,limit:25,offset:100});
  const frame=await NewsAdminPage();
  expect(frame.props.children.props.children.props).toMatchObject({readOnly:false,canPublish:true,canDelete:false});
  expect(f.deletion).not.toHaveBeenCalled();
});
it("keeps website editing separate from publishing and permanent deletion",async()=>{
  current(P.WEBSITE_MANAGE);
  expect((await read("directory=publish")).status).toBe(403);
  expect((await read("directory=edit")).status).toBe(200);
  const page=await NewsAdminPage();
  expect(page.props.children.props.children.props).toMatchObject({readOnly:false,canPublish:false,canDelete:false});
});
it("uses separate deletion authority for the current non-impersonated user",async()=>{
  current(P.NEWS_MANAGE,P.NEWS_DELETE);
  f.deletion.mockResolvedValue(true);
  const page=await NewsAdminPage();
  expect(page.props.children.props.children.props.canDelete).toBe(true);
  expect(f.deletion).toHaveBeenCalledWith({userId:"user",tenantId:"club",permission:P.NEWS_DELETE});
});
it("rejects a page resolved into the wrong tenant",async()=>{
  f.tenant.mockResolvedValue({id:"other"});
  await expect(NewsAdminPage()).rejects.toThrow("notFound");
  expect(f.deletion).not.toHaveBeenCalled();
});
it("bounds invalid pagination and always narrows explicit read mode",async()=>{
  current(P.NEWS_MANAGE);
  await read("directory=read&offset=NaN&limit=-1&status=ARCHIVED");
  expect(f.list.mock.calls[0]![0]).toMatchObject({skip:0,take:25,where:{status:"PUBLISHED",tenantId:"club"}});
});
