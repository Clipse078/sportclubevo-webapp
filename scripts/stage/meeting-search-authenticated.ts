import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { hashPassword } from "@/lib/auth/password";
import { chromium, type Page } from "playwright";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId } from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const base = "http://127.0.0.1:3000", out = ".tmp/meeting-search-auth";
const password = process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV === "local" && process.env.CI === "true");
assertVerificationMutationAuthorized();
const url = assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL, url);
assert.equal(process.env.DIRECT_URL, url);
const pool = new Pool({connectionString:url});
const db = new PrismaClient({adapter:new PrismaPg(pool)});
const board = "meeting-search-board", denied = "meeting-search-denied";
const account = (id:string) => id+"@example.test";
const publicSlug="meeting-search-public", privateSlug="meeting-search-private";
async function login(page:Page,id:string) {
  const csrf = await page.request.get(base+"/api/auth/csrf");
  assert(csrf.ok());
  const response=await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:(await csrf.json()).csrfToken,email:account(id),password:password!,json:"true"}});
  assert(response.ok());
  const user=(await(await page.request.get(base+"/api/auth/session")).json()).user;
  assert.equal(user.email,account(id));
  assert.equal(user.activeTenantId,tenantId);
}
async function search(page:Page,query:string) {
  const response=await page.request.post(base+"/api/sce/search",{data:{query}});
  assert.equal(response.status(),200);
  assert(response.headers()["cache-control"].includes("no-store"));
  return (await response.json()).results;
}
async function main() {
  const permissions=await db.permission.findMany({where:{key:{in:["workspace.view","meetings.view"]}}});
  assert.equal(permissions.length,2);
  for(const id of [board,denied]){
    const role=await db.role.create({data:{key:id,name:"Synthetic meeting search reader",scope:"TENANT",tenantId,canAccessVereinsleitung:id===board}});
    await db.rolePermission.createMany({data:permissions.map(p=>({roleId:role.id,permissionId:p.id}))});
    await db.user.create({data:{id,tenantId,email:account(id),firstName:"Synthetic",lastName:"Reader",passwordHash:await hashPassword(password!)}});
    await db.tenantMembership.create({data:{tenantId,userId:id,isActive:true}});
    await db.userRole.create({data:{tenantId,userId:id,roleId:role.id}});
    await db.person.create({data:{id:id+"-person",tenantId,userId:id,firstName:"Synthetic",lastName:"Reader"}});
  }
  const meetingDate=new Date("2027-01-02T12:00:00Z");
  await db.meeting.createMany({data:[
    {tenantId,slug:publicSlug,title:"Synthetic Board Review",meetingDate,description:"PRIVATE CONTENT NOT FOR SEARCH"},
    {tenantId,slug:privateSlug,title:"Synthetic Board Review Private",meetingDate,visibilityScope:"PRIVATE",visibleUserRefs:[board]},
    ...Array.from({length:24},(_,i)=>({tenantId,slug:"meeting-search-hidden-"+i,title:"A Synthetic Board Review Hidden "+i,meetingDate,visibilityScope:"RESTRICTED" as const,visibleRoleRefs:["unmatched-role"]})),
  ]});
  mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({headless:true});
  try{
    for(const width of [1440,390]){
      const page=await browser.newPage({viewport:{width,height:900},locale:"de-CH",timezoneId:"Europe/Zurich"});
      page.setDefaultTimeout(30000);
      await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
      await login(page,board);
      await page.goto(base+"/dashboard/workspace");
      const rows=await search(page,"Sitzung Synthetic Board Review");
      assert.deepEqual(rows,[
        {kind:"meetings",title:"Synthetic Board Review",href:"/vereinsleitung/meetings/"+publicSlug,reference:null,status:"Geplant"},
        {kind:"meetings",title:"Synthetic Board Review Private",href:"/vereinsleitung/meetings/"+privateSlug,reference:null,status:"Geplant"},
      ]);
      assert.deepEqual(await search(page,"Sitzung PRIVATE CONTENT"),[]);
      // Club desktop search is an inline combobox; mobile retains the native modal.
      const input=width===1440
        ? page.locator(".sce-header-search").getByRole("combobox",{name:"Verein durchsuchen",exact:true})
        : page.getByRole("dialog",{name:"Verein durchsuchen",exact:true}).getByRole("combobox",{name:"Verein durchsuchen",exact:true});
      if(width===390) await page.getByRole("button",{name:"Verein durchsuchen",exact:true}).click();
      await input.fill("Sitzung Synthetic Board Review");
      if(width===1440) {
        await page.getByRole("listbox",{name:"Suchergebnisse",exact:true}).waitFor();
        assert.equal(await page.getByRole("dialog",{name:"Verein durchsuchen",exact:true}).count(),0);
      } else await page.getByRole("dialog",{name:"Verein durchsuchen",exact:true}).waitFor();
      const option=page.getByRole("option",{name:/^Synthetic Board Review Sitzung Geplant/});
      await option.waitFor();
      assert.equal(await page.getByRole("option",{name:/Hidden/}).count(),0);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
      await page.screenshot({path:out+"/search-"+width+".png",fullPage:true});
      if(width===1440) await input.press("Enter"); else await option.click();
      await page.waitForURL(u=>u.pathname==="/vereinsleitung/meetings/"+publicSlug || u.pathname.startsWith("/vereinsleitung/meetings/"+publicSlug+"/"));
      await page.getByRole("heading",{name:"Synthetic Board Review",exact:true}).waitFor();
      await db.meeting.update({where:{tenantId_slug:{tenantId,slug:privateSlug}},data:{visibleUserRefs:[]}});
      try{assert.equal((await search(page,"Sitzung Synthetic Board Review")).length,1);}
      finally{await db.meeting.update({where:{tenantId_slug:{tenantId,slug:privateSlug}},data:{visibleUserRefs:[board]}});}
      await page.close();
    }
    const page=await browser.newPage({viewport:{width:390,height:900},locale:"de-CH"});
    await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
    await login(page,denied);
    await page.goto(base+"/dashboard/workspace");
    assert.deepEqual(await search(page,"Sitzung Synthetic Board Review"),[]);
    await page.getByRole("button",{name:"Verein durchsuchen",exact:true}).click();
    await Promise.all([
      page.waitForResponse(r=>r.url().endsWith("/api/sce/search")&&r.request().method()==="POST"),
      page.getByRole("dialog",{name:"Verein durchsuchen",exact:true}).getByRole("combobox",{name:"Verein durchsuchen",exact:true}).fill("Sitzung Synthetic Board Review"),
    ]);
    assert.equal(await page.getByRole("option",{name:/Synthetic Board Review/}).count(),0);
    await page.screenshot({path:out+"/denied-390.png",fullPage:true});
    console.log("PASS signed-in meeting title search: exact first, hidden crowd excluded, canonical destination, current private revocation, board workspace denial, desktop/mobile");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end();});
