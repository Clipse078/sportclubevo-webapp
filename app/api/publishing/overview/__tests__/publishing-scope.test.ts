// @vitest-environment node
import {beforeEach,expect,it,vi} from "vitest";
import {GET} from "../route";
import type {NextRequest} from "next/server";

const m=vi.hoisted(()=>({
  auth:vi.fn(), effective:vi.fn(), membership:vi.fn(), context:vi.fn(),
  news:{findMany:vi.fn(),groupBy:vi.fn()}, pages:{findMany:vi.fn(),groupBy:vi.fn()},
}));
vi.mock("@/auth",()=>({auth:m.auth}));
vi.mock("@/lib/permissions/request-effective-permissions",()=>({getRequestEffectivePermissions:m.effective}));
vi.mock("@/lib/tenants/context",()=>({getTenantContextFromSession:m.context}));
vi.mock("@/lib/db/prisma",()=>({prisma:{tenantMembership:{findFirst:m.membership},newsArticle:m.news,websitePage:m.pages}}));

const get=(params="")=>GET(new Request("https://fixture.invalid/api/publishing/overview?"+params) as NextRequest);
function role(...keys:string[]){
  m.auth.mockResolvedValue({user:{id:"admin",effectiveUserId:"effective",activeTenantId:"club-a",permissionKeys:keys}});
  m.effective.mockResolvedValue({tenant:keys,platform:[]});
}
function source(model:typeof m.news,prefix:string){
  const rows=Array.from({length:134},(_,i)=>({
    id:prefix+String(134-i).padStart(3,"0"),slug:"test",title:"Test "+i,tenantId:i===133?"club-b":"club-a",
    updatedAt:new Date(2026,10,1,0,0,-Math.floor(i/5)),publishedAt:null,scheduledAt:null,
    authorName:"Editorial",authorPerson:{displayName:"Private"},status:i%4===0?"DRAFT":"PUBLISHED",
  }));
  type CursorCondition = {updatedAt: Date | {lt: Date}; id?: {lt: string}};
  type FixtureWhere = {tenantId: string; status?: string; OR?: CursorCondition[]};
  const filtered=(where:FixtureWhere)=>rows.filter(r=>r.tenantId===where.tenantId&&(!where.status||where.status===r.status));
  model.groupBy.mockImplementation(({where})=>{
    const matches=filtered(where);
    return [...new Set(matches.map(r=>r.status))].map(status=>({status,_count:{_all:matches.filter(r=>r.status===status).length}}));
  });
  model.findMany.mockImplementation(({where,take,skip=0})=>{
    const hits=filtered(where).filter(r=>!where.OR||where.OR.some((c:CursorCondition)=>{
      if(!(c.updatedAt instanceof Date))return r.updatedAt<c.updatedAt.lt;
      return +r.updatedAt===+c.updatedAt&&(!c.id||r.id<c.id.lt);
    }));
    return hits.slice(skip,skip+take);
  });
}
beforeEach(()=>{
  vi.resetAllMocks();
  role("website.manage");
  m.membership.mockResolvedValue({id:"active"});
  m.context.mockResolvedValue({approvedDataOnly:true});
  source(m.news,"n");
  source(m.pages,"p");
});

it.each(["news","page"])("respects %s and counts all 133 matching records past the first page",async type=>{
  const body=await (await get("type="+type+"&limit=25")).json();
  expect(body.items.every((row:{type:string})=>row.type===type)).toBe(true);
  expect(body.items).toHaveLength(25);
  expect(body.meta.total).toBe(133);
  expect((type==="news"?m.pages:m.news).findMany).not.toHaveBeenCalled();
});
it.each([["news.view","news"],["website.view","page"]])("limits %s to its own published content and totals",async(key,type)=>{
  role(key);
  const body=await (await get("status=DRAFT&tenantId=club-b")).json();
  expect(body.items.length).toBeGreaterThan(0);
  expect(body.context).toMatchObject({canManageNews:false,canManagePages:false,readOnly:true});
  expect(body.counts.all).toMatchObject({DRAFT:0,PUBLISHED:99,total:99});
  for(const row of body.items)expect(row).toMatchObject({type,status:"PUBLISHED",authorDisplay:null,editHref:""});
  const model=type==="news"?m.news:m.pages;
  expect(model.findMany).toHaveBeenCalledWith(expect.objectContaining({where:expect.objectContaining({tenantId:"club-a",status:"PUBLISHED"})}));
  const other=type==="news"?m.pages:m.news;
  expect(other.groupBy).not.toHaveBeenCalled();
  expect(other.findMany).not.toHaveBeenCalled();
});
it("rejects inactive membership and uses the effective actor and session tenant",async()=>{
  m.membership.mockResolvedValue(null);
  expect((await get("tenantId=club-b")).status).toBe(403);
  expect(m.membership).toHaveBeenCalledWith(expect.objectContaining({where:{
    userId:"effective",tenantId:"club-a",isActive:true,user:{isActive:true},tenant:{status:"ACTIVE"}}}));
  expect(m.news.findMany).not.toHaveBeenCalled();
});
it("does not accept stale session grants",async()=>{
  m.effective.mockResolvedValue({platform:[],tenant:[]});
  expect((await get()).status).toBe(403);
  expect(m.pages.findMany).not.toHaveBeenCalled();
});
it("returns 401 without a session",async()=>{
  m.auth.mockResolvedValue(null);
  expect((await get()).status).toBe(401);
  expect(m.membership).not.toHaveBeenCalled();
});
it("traverses every tied timestamp once with bounded per-source reads",async()=>{
  const seen:string[]=[];
  let after="";
  for(let i=0;i<12;i++){
    const body=await (await get("limit=25"+(after?"&after="+encodeURIComponent(after):""))).json();
    expect(body.meta.total).toBe(266);
    if (seen.length + body.items.length < body.meta.total) {
      expect(body.meta.nextCursor).toMatch(/^\d{13}\.(news|page)\.[A-Za-z0-9_-]+$/);
    } else {
      expect(body.meta.nextCursor).toBeNull();
    }
    seen.push(...body.items.map((r:{id:string})=>r.id));
    after=body.meta.nextCursor;
    if(!after)break;
  }
  expect(seen).toHaveLength(266);
  expect(new Set(seen).size).toBe(266);
  for(const model of [m.news,m.pages]){
    for(const [q] of model.findMany.mock.calls){
      expect(q.take).toBeLessThanOrEqual(26);
      expect(q.orderBy).toEqual([{updatedAt:"desc"},{id:"desc"}]);
    }
  }
});
it.each(["limit=NaN","offset=Infinity","offset=1.5","after=bad","limit=-9"])("rejects invalid paging boundary %s",async params=>{
  expect((await get(params)).status).toBe(400);
  expect(m.news.findMany).not.toHaveBeenCalled();
});

it("preserves mixed rights without exposing page drafts or editorial links",async()=>{
  role("news.manage","website.view");
  const overview: {items: {type:string;status:string;editHref:string}[];meta:{total:number};context:unknown;counts:{pages:{DRAFT:number}}}=await (await get("limit=50")).json();
  expect(overview.meta.total).toBe(232);
  expect(overview.context).toMatchObject({canManageNews:true,canManagePages:false});
  expect(overview.counts.pages.DRAFT).toBe(0);
  expect(overview.items.some(r=>r.type==="news"&&r.status==="DRAFT"&&r.editHref)).toBe(true);
  const pages=overview.items.filter(r=>r.type==="page");
  expect(pages.length).toBeGreaterThan(0);
  for(const row of pages)expect(row).toMatchObject({status:"PUBLISHED",editHref:"",authorDisplay:null});
  m.pages.findMany.mockClear();
  const drafts=await (await get("type=page&status=DRAFT")).json();
  expect(drafts.items).toEqual([]);
  expect(drafts.meta.total).toBe(0);
  expect(m.pages.findMany).not.toHaveBeenCalled();
});
it("does not expose page data to a news-only manager",async()=>{
  role("news.manage");
  const body=await (await get("type=page")).json();
  expect(body.items).toEqual([]);
  expect(body.counts.pages.total).toBe(0);
  expect(m.pages.groupBy).not.toHaveBeenCalled();
  expect(m.pages.findMany).not.toHaveBeenCalled();
});
it("preserves a single-source legacy offset without materialising the prefix",async()=>{
  const body=await (await get("type=news&offset=100&limit=25")).json();
  expect(body.items[0].id).toBe("n034");
  expect(body.meta.total).toBe(133);
  expect(m.news.findMany).toHaveBeenCalledWith(expect.objectContaining({take:26,skip:100}));
});
