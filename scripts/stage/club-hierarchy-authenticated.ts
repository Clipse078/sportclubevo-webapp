// Isolated signed-in integration for CR005/006/009.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { chromium, type Page } from "playwright";
import { hashPassword } from "@/lib/auth/password";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId, SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email, SCE_DS2_07G_VERIFICATION_USER_ID as userId } from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const base = "http://127.0.0.1:3000";
const password = process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV === "local" && process.env.CI === "true");
assertVerificationMutationAuthorized();
const url = assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL, url);
assert.equal(process.env.DIRECT_URL, url);
const pool = new Pool({ connectionString: url });
const db = new PrismaClient({ adapter: new PrismaPg(pool) });
const out = ".tmp/club-hierarchy-auth";
const strategy = "club-qa-strategy", goal = "club-qa-goal", task = "club-qa-task";
const tree = "/vereinsleitung/club-entwicklung";
async function login(page: Page, loginEmail = email) {
  const csrf = await page.request.get(base + "/api/auth/csrf"); assert(csrf.ok());
  assert((await page.request.post(base + "/api/auth/callback/credentials", {
    form: { csrfToken: (await csrf.json()).csrfToken, email: loginEmail, password: password!, json: "true" },
  })).ok());
  assert.equal((await (await page.request.get(base + "/api/auth/session")).json())?.user?.email, loginEmail);
}
async function screenshot(page: Page, name: string) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Horizontal overflow: " + name);
  await page.screenshot({ path: out + "/" + name + ".png", fullPage: true });
}
async function main(){
  await db.clubStrategy.create({ data: { id: strategy, tenantId, title: "Synthetic strategy QA", lifecycle: "Aktiv" } });
  await db.target.create({ data: { id: goal, tenantId, title: "Synthetic goal QA", description: "Synthetic existing description" } });
  await db.clubStrategyFocusTarget.create({ data: { tenantId, clubStrategyId: strategy, targetId: goal } });
  await db.task.create({ data: { id: task, tenantId, title: "Synthetic task QA", contextType: "TARGET", contextId: goal, status: "OPEN", createdByUserId: userId } });

 const restricted="club-qa-restricted",restrictedEmail=restricted+"@example.test";
 const role=await db.role.create({data:{key:restricted,name:"Synthetic hierarchy reader",scope:"TENANT",tenantId,canAccessVereinsleitung:true}});
 for(const key of ["workspace.view","targets.view","tasks.view"]){
   const perm=await db.permission.findUniqueOrThrow({where:{key}});
   await db.rolePermission.create({data:{roleId:role.id,permissionId:perm.id}});
 }
 await db.user.create({data:{id:restricted,tenantId,email:restrictedEmail,firstName:"Synthetic",lastName:"Reader",passwordHash:await hashPassword(password!)}});
 await db.tenantMembership.create({data:{tenantId,userId:restricted,isActive:true}});
 await db.userRole.create({data:{tenantId,userId:restricted,roleId:role.id}});
 const foreignTenant="club-qa-foreign";
 await db.tenant.create({data:{id:foreignTenant,key:foreignTenant,name:"Synthetic foreign club"}});
 await db.clubStrategy.create({data:{id:"club-qa-foreign-strategy",tenantId:foreignTenant,title:"Private foreign strategy"}});
 await db.target.create({data:{id:"club-qa-foreign-goal",tenantId:foreignTenant,title:"Private foreign goal"}});
 mkdirSync(out,{recursive:true});const browser=await chromium.launch({headless:true});
 try{
  const names=["Synthetic strategy QA","Synthetic goal QA","Synthetic task QA"];
  for(const width of [1440,390]){
   const page=await browser.newPage({viewport:{width,height:900},locale:"de-CH",timezoneId:"Europe/Zurich"});
   page.setDefaultTimeout(30000);
   await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
   await login(page);await page.goto(base+tree);
   const kinds=["strategy","goal","task"], labels=["Strategie","Ziel","Aufgabe"];
   async function expand(){
     await page.getByRole("link",{name:names[0],exact:true}).waitFor();
     for(const i of [0,1]){
      const toggle=page.getByRole("button",{name:names[i]+" ausklappen",exact:true});
      if(await toggle.isVisible())await toggle.click();
      await page.getByRole("link",{name:names[i+1],exact:true}).waitFor();
     }
   }
   await expand();await screenshot(page,"hierarchy-"+width);
   for(const i of [0,1,2]){
    const link=page.getByRole("link",{name:names[i],exact:true});
    const row=link.locator("xpath=ancestor::*[@data-level][1]");
    assert.equal(await row.locator("[data-hierarchy-kind]").getAttribute("data-hierarchy-kind"),kinds[i]);
    assert.equal((await row.locator("[data-hierarchy-kind]").innerText()).trim(),labels[i]);
    const geometry=await link.evaluate(el=>{const cs=getComputedStyle(el),r=el.getBoundingClientRect();return {whiteSpace:cs.whiteSpace,overflow:cs.overflowWrap,width:r.width,height:r.height,rowWidth:el.closest("[data-level]")?.getBoundingClientRect().width,levelColour:getComputedStyle(el.closest("[data-level]")!.querySelector("[data-hierarchy-kind]")!).color}});
    console.log("Hierarchy layout",width,kinds[i],JSON.stringify(geometry));
    if(width===1440)assert.equal(geometry.whiteSpace,"nowrap","Desktop title should remain on one line");
    const pencil=page.getByRole("button",{name:names[i]+" · Titel bearbeiten",exact:true});
    if(width===390){const box=await pencil.boundingBox();assert(box&&box.width>=43&&box.height>=43,"Mobile target too small for "+kinds[i]);}
    await pencil.click();
    const input=page.getByRole("textbox",{name:labels[i]+" · Titel bearbeiten",exact:true});
    await input.fill(names[i]+" discarded");
    await input.press("Escape");
    await link.waitFor();
    await pencil.click();const next="Synthetic "+kinds[i]+" "+width;
    await input.fill(next);await screenshot(page,"editor-"+kinds[i]+"-"+width);
    await page.locator("[data-row-title-editor]").getByRole("button",{name:"Speichern",exact:true}).click();
    await page.getByRole("link",{name:next,exact:true}).waitFor();
    const persisted=i===0?await db.clubStrategy.findUniqueOrThrow({where:{id:strategy}}):i===1?await db.target.findUniqueOrThrow({where:{id:goal}}):await db.task.findUniqueOrThrow({where:{id:task}});
    assert.equal(persisted.title,next);names[i]=next;
    await page.goto(base+tree);await expand();
    console.log("Persisted",kinds[i],width);
   }
   await page.getByRole("button",{name:names[1]+" · Titel bearbeiten",exact:true}).click();
   await page.getByRole("textbox",{name:"Ziel · Titel bearbeiten"}).fill("Stale draft "+width);
   const concurrent="Concurrent goal "+width;
   await db.target.update({where:{id:goal},data:{title:concurrent}});
   await page.locator("[data-row-title-editor]").getByRole("button",{name:"Speichern",exact:true}).click();
   await page.locator("[data-row-title-editor]").getByRole("alert").waitFor();
   assert.equal(await page.getByRole("textbox",{name:"Ziel · Titel bearbeiten"}).inputValue(),"Stale draft "+width);
   assert.equal((await db.target.findUniqueOrThrow({where:{id:goal}})).title,concurrent);
   names[1]=concurrent;
   await screenshot(page,"conflict-"+width);await page.close();
  }
  // A task reader without a team-wide task grant sees only explicitly assigned tasks.
  await db.taskAssignee.create({data:{tenantId,taskId:task,userId:restricted,assignedByUserId:userId}});
  const reader=await browser.newPage({viewport:{width:390,height:900}});
  await reader.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());await login(reader,restrictedEmail);await reader.goto(base+tree);
  await reader.getByRole("link",{name:names[0],exact:true}).waitFor();
  for(const i of [0,1]){
   const toggle=reader.getByRole("button",{name:names[i]+" ausklappen",exact:true});
   if(await toggle.isVisible())await toggle.click();
   await reader.getByRole("link",{name:names[i+1],exact:true}).waitFor();
  }
  assert.equal(await reader.getByRole("button",{name:/· Titel bearbeiten$/}).count(),0);
  console.log("Assigned task reader has all three visible rows and no title controls");
  const strategyWrite={clubStrategyId:strategy,before:names[0],title:"Forbidden"};
  const goalWrite={field:"title",before:names[1],value:"Forbidden"};
  assert.equal((await reader.request.patch(base+"/api/club-development/club-strategy",{data:strategyWrite})).status(),403);
  assert.equal((await reader.request.patch(base+"/api/targets/"+goal,{data:goalWrite})).status(),403);
  await screenshot(reader,"reader-390");await reader.close();
  const admin=await browser.newPage();await login(admin);
  assert.equal((await admin.request.patch(base+"/api/club-development/club-strategy",{data:{clubStrategyId:"club-qa-foreign-strategy",before:"Private foreign strategy",title:"Forbidden"}})).status(),404);
  const denied=await admin.request.patch(base+"/api/targets/club-qa-foreign-goal",{data:{field:"title",before:"Private foreign goal",value:"Forbidden"}});
  assert([404,409].includes(denied.status()));
  assert.equal((await db.target.findUniqueOrThrow({where:{id:"club-qa-foreign-goal"}})).title,"Private foreign goal");
  assert.equal((await db.clubStrategy.findUniqueOrThrow({where:{id:"club-qa-foreign-strategy"}})).title,"Private foreign strategy");
  await admin.close();console.log("Signed-in hierarchy persistence, stale writes, read-only and foreign tenant denial PASS");
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await db.$disconnect();await pool.end()});
