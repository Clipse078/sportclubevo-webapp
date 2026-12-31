import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { hashPassword } from "@/lib/auth/password";
import { chromium, type Page } from "playwright";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId, SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email } from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const base="http://127.0.0.1:3000", out=".tmp/tariff-review-auth";
const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV==="local" && process.env.CI==="true");
assertVerificationMutationAuthorized();
const url=assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL,url);assert.equal(process.env.DIRECT_URL,url);
const pool=new Pool({connectionString:url});
const db=new PrismaClient({adapter:new PrismaPg(pool)});
async function login(page:Page,loginEmail=email){
  const csrf=await page.request.get(base+"/api/auth/csrf");assert(csrf.ok());
  assert((await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:(await csrf.json()).csrfToken,email:loginEmail,password:password!,json:"true"}})).ok());
  const session=(await(await page.request.get(base+"/api/auth/session")).json()).user;
  assert.equal(session.email,loginEmail);assert.equal(session.activeTenantId,tenantId);
}
async function shot(page:Page,name:string){
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Overflow "+name);
  await page.screenshot({path:out+"/"+name+".png",fullPage:true});
  // Only guarded synthetic fixture screenshots; never use hosted or customer data.
  if(process.env.SCE_FIRST_SIX_ENABLED==="true" && /^(legacy-detail-(320|390|1440|3440)|catalog-(390|1440)|tariff-(390|1440)|team-create-(390|1440)|roster-review-(390|1440))$/.test(name)){
    const encoded=(await page.screenshot({type:"jpeg",quality:50,fullPage:true,scale:"css"})).toString("base64");
    const chunks=encoded.match(/.{1,8000}/g)??[];
    chunks.forEach((chunk,index)=>console.log("SCE_VISUAL_EVIDENCE "+name+" "+(index+1)+"/"+chunks.length+" "+chunk));
  }
}
async function main(){
  const year=await db.financeYear.create({data:{tenantId,name:"2026/27",status:"ACTIVE",startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30")}});
  await db.financeConfiguration.upsert({where:{tenantId},create:{tenantId,currentFinanceYearId:year.id},update:{currentFinanceYearId:year.id}});
  const tariffs=["Beitrag A","Beitrag B","Zusatz C"].map((name,i)=>({name,kind:i===2?"Zusatz":"Grundbeitrag",amountMinor:1000,discount:0,category:"",min:null,max:null,team:""}));
  const issuer={name:"Synthetic",street:"Test",houseNumber:"1",postalCode:"4000",city:"Basel",countryCode:"CH",iban:"",vatId:""};
  await db.clubInvoiceProfile.upsert({where:{tenantId},create:{tenantId,issuer,tariffs,updatedBy:"fixture"},update:{issuer,tariffs}});
  const person=await db.person.create({data:{tenantId,firstName:"Synthetic",lastName:"Example",isActive:true}});
  const ids:string[]=[];
  for(const name of ["Typ A","Typ B","Typ C"]){
    const cat=await db.membershipCategory.create({data:{tenantId,name,normalizedName:name.toLowerCase(),legacyType:"ACTIVE_MEMBER",colorHex:"#335588"}});
    ids.push(cat.id);
    await db.personMembership.create({data:{tenantId,personId:person.id,categoryId:cat.id,status:"ACTIVE",membershipType:"ACTIVE_MEMBER",startsAt:new Date("2026-07-01")}});
  }
  const reader="membership-qa-reader", readerEmail=reader+"@example.test";
  const role=await db.role.create({data:{key:reader,name:"Synthetic Membership Reader",scope:"TENANT",tenantId}});
  for(const key of ["workspace.view","people.view","org.view","finance.view","finance.admin"]){
    const permission=await db.permission.findUniqueOrThrow({where:{key}});
    await db.rolePermission.create({data:{roleId:role.id,permissionId:permission.id}});
  }
  await db.user.create({data:{id:reader,tenantId,email:readerEmail,firstName:"Synthetic",lastName:"Reader",passwordHash:await hashPassword(password!)}});
  await db.tenantMembership.create({data:{tenantId,userId:reader,isActive:true}});
  await db.userRole.create({data:{tenantId,userId:reader,roleId:role.id}});
  mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({headless:true});
  try{
    const route=base+"/dashboard/finance?work=fees";
    const page=await browser.newPage({locale:"de-CH",viewport:{width:1440,height:900}});
    await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
    await login(page,readerEmail);
    await page.goto(route);
    const summary=page.locator("details > summary").filter({hasText:/^Mitgliedschaftstypen und Tarife prüfen$/});
    const panel=summary.locator("..");
    try {
      await summary.waitFor({state:"visible"});
      assert.equal(await summary.count(),1,"Exactly one tariff disclosure summary must be present");
      await summary.scrollIntoViewIfNeeded();
      await summary.focus();
      assert(await summary.evaluate(el=>el===document.activeElement),"Exact tariff disclosure must receive keyboard focus");
      assert.equal(await panel.evaluate(el=>(el as HTMLDetailsElement).open),false,"Tariff disclosure should begin closed");
      await summary.press("Enter");
      // Check the native disclosure itself, then wait for its authorised asynchronous form.
      // Neither a programmatic attribute toggle nor a click fallback is permitted here.
      await page.locator("details[open] > summary").filter({hasText:/^Mitgliedschaftstypen und Tarife prüfen$/}).waitFor({state:"visible"});
      assert(await panel.evaluate(el=>(el as HTMLDetailsElement).open),"Tariff disclosure did not open");
      await panel.getByLabel("Stichtag",{exact:true}).fill("2026-12-30");
    } catch (error) {
      await page.screenshot({path:out+"/tariff-options-failure.png",fullPage:true}).catch(()=>{});
      console.error("Tariff disclosure state:",await panel.innerText().catch(()=>"unavailable"),"Focused element:",await page.evaluate(()=>document.activeElement?.tagName));
      throw error;
    }
    for(let i=0;i<3;i++){
      if(i)await panel.getByRole("button",{name:"Zuordnung hinzufügen"}).click();
      await panel.getByRole("combobox").nth(i*2).selectOption(ids[i]);
      await panel.getByRole("combobox").nth(i*2+1).selectOption(tariffs[i].name);
    }
    await panel.getByRole("button",{name:"Vorschau berechnen"}).press("Enter");
    const preview=panel.getByRole("region",{name:"Tarifvorschau"});
    await preview.getByText("1 Person in der Auswahl",{exact:true}).waitFor();
    assert.equal(await panel.getByRole("switch",{name:"Familienbeziehungen prüfen"}).count(),0);
    const filter=preview.getByRole("button",{name:"Nur Tarife mit Überschneidungen"});
    await filter.press("Space");
    assert.equal(await preview.getByText("Zusatz C",{exact:true}).count(),0);
    await preview.getByText("Zuordnungen für Beitrag B prüfen").press("Enter");
    for(const width of [360,390,430,1280,1440,1920]){
      await page.setViewportSize({width,height:900});
      await shot(page,"tariff-"+width);
    }
    await preview.getByRole("button",{name:/Typ B · Zuordnung 2 ansehen/}).press("Enter");
    assert(await panel.getByLabel("Tarif 2",{exact:true}).evaluate(el=>el===document.activeElement));
    await filter.click();
    await preview.getByText("Zusatz C",{exact:true}).waitFor();
    await panel.getByLabel("Tarif 2",{exact:true}).selectOption("Beitrag A");
    assert.equal(await preview.count(),0);
    await panel.getByRole("button",{name:"Vorschau berechnen"}).click();
    await preview.getByText(/mehrfach passendem Tarif/).waitFor();
    assert.equal(await filter.count(),0);
    const anon=await browser.newPage();
    await anon.goto(route);
    assert.equal(await anon.getByText("Mitgliedschaftstypen und Tarife prüfen",{exact:true}).count(),0);
    console.log("Signed-in tariff conflicts, keyboard return, deduplication and contact restrictions passed");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end()});
