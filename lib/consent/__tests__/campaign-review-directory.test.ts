import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { accessMigratedDatabase } from "../../../scripts/stage/access-memory.mjs";
import { parseCampaignDirectoryInput, readCampaignReviewDirectory } from "../campaign-review-directory";

vi.mock("@/lib/db/prisma", () => ({ prisma: {} }));
let fixture: Awaited<ReturnType<typeof accessMigratedDatabase>>;
const a = "consent-picker-a", b = "consent-picker-b";
beforeAll(async () => {
  fixture = await accessMigratedDatabase();
  const {db}=fixture;
  await db.tenant.createMany({data:[a,b].map(id=>({id,key:id,name:id}))});
  await db.person.createMany({data:[
    ...Array.from({length:55},(_,i)=>{
      const n=String(i+1).padStart(3,"0");
      return {tenantId:a,id:"picker-"+n,firstName:n,lastName:"Fixture",displayName:"Match "+n,email:n+"@example.invalid",imageUrl:"https://example.invalid/"+n};
    }),
    {tenantId:a,id:"picker-inactive",firstName:"056",lastName:"Fixture",displayName:"Match 056",isActive:false},
    {tenantId:b,id:"picker-foreign",firstName:"057",lastName:"Fixture",displayName:"Match 057"},
    {tenantId:a,id:"picker-accent",firstName:"MÜLLER",lastName:"Änne 100%_"},
    {tenantId:a,id:"picker-tie-b",firstName:"Identical",lastName:"Name"},
    {tenantId:a,id:"picker-tie-a",firstName:"Identical",lastName:"Name"},
    {tenantId:a,id:"picker-no-match",firstName:"Other",lastName:"Person",email:"Match 058@example.invalid"},
  ]});
},120_000);
afterAll(async()=>{await fixture?.close();},120_000);

describe("tenant active-only consent picker, exact filter before bounds",()=>{
  it("pages all 55 matches without gaps, duplicates, inactive or foreign subjects",async()=>{
    const db=fixture.db;
    const pages=await Promise.all([0,1,2].map(page=>readCampaignReviewDirectory(a,{query:" match ",page},db)));
    expect(pages.map(p=>[p.total,p.page,p.pages,p.rows.length])).toEqual([[55,0,3,25],[55,1,3,25],[55,2,3,5]]);
    expect(pages.flatMap(p=>p.rows.map(r=>r.id))).toEqual(Array.from({length:55},(_,i)=>"picker-"+String(i+1).padStart(3,"0")));
    expect(JSON.stringify(pages)).not.toContain("@example.invalid");
    expect(pages[0].rows[0]).toEqual({id:"picker-001",name:"Match 001",imageUrl:"https://example.invalid/001"});
    expect((await readCampaignReviewDirectory(b,{query:"match",page:0},db)).rows.map(row=>row.id)).toEqual(["picker-foreign"]);
  });
  it("globally finds a late-page person and clamps obsolete page indexes",async()=>{
    const db=fixture.db;
    expect(await readCampaignReviewDirectory(a,{query:"Match 055",page:2},db)).toMatchObject({total:1,page:0,pages:1,rows:[{id:"picker-055"}]});
    expect(await readCampaignReviewDirectory(a,{query:"Match 057",page:99},db)).toEqual({total:0,page:0,pages:1,rows:[]});
    expect((await readCampaignReviewDirectory(a,{query:"Match",page:99},db)).page).toBe(2);
  });
  it("searches display/fallback name case-insensitively and treats percent/underscore literally",async()=>{
    const db=fixture.db;
    for(const query of ["müller änne","100%_","%_"]){
      expect((await readCampaignReviewDirectory(a,{query,page:0},db)).rows.map(row=>row.id)).toEqual(["picker-accent"]);
    }
    expect((await readCampaignReviewDirectory(a,{query:"Match 058",page:0},db)).rows).toEqual([]);
    expect((await readCampaignReviewDirectory(a,{query:"Identical Name",page:0},db)).rows.map(row=>row.id)).toEqual(["picker-tie-a","picker-tie-b"]);
  });
  it("rejects malformed or oversized input and missing tenant before any database read",async()=>{
    const raw=vi.fn(),db={$queryRaw:raw} as unknown as NonNullable<Parameters<typeof readCampaignReviewDirectory>[2]>;
    for(const input of [null,{}, {query:1,page:0},{query:"x",page:-1},{query:"x",page:1.5},{query:"x",page:Infinity},{query:"x",page:100001},{query:"x".repeat(181),page:0},{query:"a\u0000b",page:0}]){
      await expect(readCampaignReviewDirectory(a,input,db)).rejects.toThrow("Invalid campaign directory filter");
    }
    await expect(readCampaignReviewDirectory("",{query:"",page:0},db)).rejects.toThrow("Tenant required");
    expect(raw).not.toHaveBeenCalled();
    expect(parseCampaignDirectoryInput({query:" query ",page:2,tenantId:b})).toEqual({query:"query",page:2});
  });
  it("returns at most one page for a busy club and excludes unrequested raw fields",async()=>{
    const tenantId="consent-picker-scale",db=fixture.db;
    await db.tenant.create({data:{id:tenantId,key:tenantId,name:tenantId}});
    const full=Array.from({length:800},(_,i)=>({tenantId,id:"picker-scale-"+i,firstName:String(i).padStart(4,"0"),lastName:"Synthetic",displayName:"Synthetic Recipient "+i,imageUrl:"https://example.invalid/scale-"+i,email:"recipient-"+i+"@example.invalid"}));
    await db.person.createMany({data:full});
    const result=await readCampaignReviewDirectory(tenantId,{query:"Synthetic Recipient",page:0},db);
    const old=full.map(p=>({id:p.id,name:p.displayName,imageUrl:p.imageUrl}));
    expect(result.total).toBe(800);expect(result.rows).toHaveLength(25);
    expect(result.rows.every(row=>Object.keys(row).sort().join(",")==="id,imageUrl,name")).toBe(true);
    const before=Buffer.byteLength(JSON.stringify(old)),after=Buffer.byteLength(JSON.stringify(result));
    expect(after).toBeLessThan(before/20);
    console.log("SCE_CONSENT_PICKER_SCALE",JSON.stringify({people:800,rows:result.rows.length,before,after}));
  },30_000);
});
