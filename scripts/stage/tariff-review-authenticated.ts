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
  await page.evaluate(()=>window.scrollTo(0,0));
  await page.screenshot({path:out+"/"+name+".png",fullPage:true});
  // Only guarded synthetic fixture screenshots; never use hosted or customer data.
  if(process.env.SCE_FIRST_SIX_ENABLED==="true" && /^(legacy-detail-(320|390|1440|3440)|catalog-(390|1440)|tariff-(390|1440)|family-preview-(320|390|1440|3440)|team-create-(390|1440)|roster-review-(390|1440))$/.test(name)){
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
    assert.equal(await page.getByRole("button",{name:"Familienrechnung",exact:true}).count(),0,"No family payer access without contact permission");
    const anon=await browser.newPage();
    await anon.goto(route);
    assert.equal(await anon.getByText("Mitgliedschaftstypen und Tarife prüfen",{exact:true}).count(),0);
    // Actual family contribution preview with an independently authorized payer reviewer.
    // Keep original reader fixture intact for the comparable tariff benchmark.
    const familyUser="membership-qa-family", familyEmail=familyUser+"@example.test";
    const familyRole=await db.role.create({data:{key:familyUser,name:"Synthetic Family Reviewer",scope:"TENANT",tenantId}});
    for(const key of ["workspace.view","people.view","people.contact.view","org.view","finance.view","finance.admin"]){
      const permission=await db.permission.findUniqueOrThrow({where:{key}});
      await db.rolePermission.create({data:{roleId:familyRole.id,permissionId:permission.id}});
    }
    await db.user.create({data:{id:familyUser,tenantId,email:familyEmail,firstName:"Synthetic",lastName:"Family Reviewer",passwordHash:await hashPassword(password!)}});
    await db.tenantMembership.create({data:{tenantId,userId:familyUser,isActive:true}});
    await db.userRole.create({data:{tenantId,userId:familyUser,roleId:familyRole.id}});
    const familyIds=["tariff-family-adult","tariff-family-child-a","tariff-family-child-b"];
    for(const [index,id] of familyIds.entries()){
      await db.person.create({data:{id,tenantId,firstName:"Synthetic Family",lastName:["Adult","Child A","Child B"][index],
        isActive:true,dateOfBirth:new Date(index===0?"1980-01-01":"2015-01-01"),street:"Fixtureweg",houseNumber:"1",postalCode:"4000",city:"Basel",country:"CH"}});
      await db.personMembership.create({data:{tenantId,personId:id,categoryId:ids[index===0?0:1],status:"ACTIVE",membershipType:"ACTIVE_MEMBER",startsAt:new Date("2026-07-01")}});
      if(index>0) await db.guardianRelationship.create({data:{tenantId,childPersonId:id,guardianPersonId:familyIds[0],isPrimary:true}});
    }
    // The first child holds a second membership of the same legacy class.
    await db.personMembership.create({data:{tenantId,personId:familyIds[1],categoryId:ids[0],status:"ACTIVE",membershipType:"ACTIVE_MEMBER",startsAt:new Date("2026-07-01")}});
    const familyPage=await browser.newPage({locale:"de-CH",viewport:{width:1440,height:900}});
    await familyPage.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
    await login(familyPage,familyEmail);
    await familyPage.goto(route);
    const feeSearch=familyPage.getByRole("searchbox",{name:"Name oder Beitrag"});
    await feeSearch.waitFor();
    assert.equal(await familyPage.locator("[data-fee-member]").count(),0,"Closed fee groups must not mount hidden member rows");
    await feeSearch.fill("Synthetic Family Adult");
    const feeGroup=familyPage.locator("details[data-fee-group]").first();
    const feeGroupSummary=feeGroup.locator("summary");
    await feeGroupSummary.focus();
    await feeGroupSummary.press("Enter");
    await feeGroup.getByText("Synthetic Family Adult",{exact:true}).waitFor();
    assert.equal(await feeGroup.locator("[data-fee-member]").count(),1,"Search must include members before pagination");
    await feeGroupSummary.focus();
    await feeGroupSummary.press("Enter");
    await familyPage.waitForFunction(()=>document.querySelectorAll("[data-fee-member]").length===0);
    await feeSearch.fill("");
    const familySummary=familyPage.locator("details > summary").filter({hasText:/^Mitgliedschaftstypen und Tarife prüfen$/});
    await familySummary.click();
    const familyPanel=familySummary.locator("..");
    await familyPanel.getByLabel("Stichtag",{exact:true}).fill("2026-12-30");
    await familyPanel.getByRole("combobox").nth(0).selectOption(ids[0]);
    await familyPanel.getByRole("combobox").nth(1).selectOption(tariffs[0].name);
    await familyPanel.getByRole("button",{name:"Zuordnung hinzufügen"}).click();
    await familyPanel.getByRole("combobox").nth(2).selectOption(ids[1]);
    await familyPanel.getByRole("combobox").nth(3).selectOption(tariffs[1].name);
    await familyPanel.getByRole("switch",{name:"Familienbeziehungen prüfen"}).click();
    await familyPanel.getByRole("button",{name:"Vorschau berechnen"}).click();
    const aggregate=familyPanel.getByRole("region",{name:"Tarifvorschau"});
    await aggregate.getByText("4 Personen in der Auswahl",{exact:true}).waitFor();
    const linked=aggregate.locator('[aria-label="Familienprüfung"]');
    await linked.getByText("Familienbeziehungen",{exact:true}).waitFor();
    assert((await linked.innerText()).includes("Gemeinsame Bezugspersonen"));
    assert(!(await aggregate.innerText()).includes("Synthetic Family"),"Aggregate review must not disclose family names");
    await familyPage.getByRole("button",{name:"Familienrechnung",exact:true}).click();
    const family=familyPage.getByRole("region",{name:"Familienbeitragsvorschau"});
    const familyHeading=family.getByRole("heading",{name:"Familie · 2026/27",exact:true});
    await familyHeading.waitFor();
    await familyPage.waitForFunction(()=>document.activeElement?.textContent==="Familie · 2026/27");
    assert.equal(await familyPanel.evaluate(el=>el instanceof HTMLDetailsElement?el.open:null),false,"Entering named family workflow collapses aggregate review");
    await familySummary.click();
    await aggregate.getByText("4 Personen in der Auswahl",{exact:true}).waitFor();
    assert.equal(await familyPanel.getByRole("switch",{name:"Familienbeziehungen prüfen"}).getAttribute("aria-checked"),"true","Reopening aggregate keeps the selected family review");
    await familySummary.click();
    assert.equal(await familyPanel.evaluate(el=>el instanceof HTMLDetailsElement?el.open:null),false);
    for(const name of ["Adult","Child A","Child B"]){
      await family.getByLabel("Mitglieder suchen").fill("Synthetic Family "+name);
      await family.getByRole("button",{name:new RegExp("Synthetic Family "+name)}).click();
    }
    assert.equal(await family.getByRole("combobox",{name:/^Beitragsklasse für Synthetic Family /}).count(),3);
    for(const [i,name] of ["Adult","Child A","Child B"].entries()){
      await family.getByRole("combobox",{name:"Beitragsklasse für Synthetic Family "+name,exact:true}).selectOption(i===0?"Beitrag A":"Beitrag B");
      await family.getByRole("combobox",{name:"Familienrabatt für Synthetic Family "+name,exact:true}).selectOption(i===0?"count":"discount");
    }
    await family.getByRole("button",{name:"Bezugspersonen prüfen"}).click();
    await family.getByLabel("Familie verknüpft über").selectOption(familyIds[0]);
    await family.getByText(/^Beitragsregeln ·/).click();
    await family.getByLabel("Fixbetrag (CHF)").fill("5");
    const before=await db.clubInvoice.count({where:{tenantId}});
    await family.getByRole("button",{name:"Vorschau prüfen"}).click();
    await family.getByRole("heading",{name:"Vorschau · 2026/27",exact:true}).waitFor();
    await family.getByRole("button",{name:/Geprüft · 1 QR-Rechnung/}).waitFor();
    await family.getByText("Vorschau: Noch keine Rechnung erstellt oder versendet.",{exact:true}).waitFor();
    const sums=family.locator('dl[aria-label="Beitragsübersicht"]');
    assert.match(await sums.locator("dd").nth(0).innerText(),/60[.,]00/);
    assert.match(await sums.locator("dd").nth(1).innerText(),/10[.,]00/);
    assert.match(await sums.locator("dd").nth(2).innerText(),/50[.,]00/);
    assert.equal(await family.getByText(/Synthetic Family Child A · Beitrag B/).count(),1);
    assert.equal(await family.getByRole("checkbox").count(),0);
    for(const width of [320,390,1440,3440]){
      await familyPage.setViewportSize({width,height:900});
      await familyPage.evaluate(()=>window.scrollTo(0,0));
      await shot(familyPage,"family-preview-"+width);
    }
    assert.equal(await db.clubInvoice.count({where:{tenantId}}),before);
    await familyPage.close();
    // Keep the existing 1001-distinct-person comparative lab population exact.
    // Remove only this extra named synthetic fixture after its completed QA.
    await db.guardianRelationship.deleteMany({where:{tenantId,guardianPersonId:familyIds[0],childPersonId:{in:familyIds.slice(1)}}});
    await db.personMembership.deleteMany({where:{tenantId,personId:{in:familyIds}}});
    await db.person.deleteMany({where:{tenantId,id:{in:familyIds}}});
    // A genuine Finance client translation consumer must still hydrate correctly
    // inside its route-scoped catalogue. Open and cancel a real dialog without mutation.
    const translationErrors:string[]=[];
    page.on("pageerror",error=>{if(/MISSING_MESSAGE|IntlError/.test(error.message))translationErrors.push(error.message)});
    page.on("console",message=>{if(/MISSING_MESSAGE|IntlError/.test(message.text()))translationErrors.push(message.text())});
    const financeYearsBefore=await db.financeYear.count({where:{tenantId}});
    await page.goto(base+"/dashboard/finance/settings");
    await page.getByRole("heading",{name:"Finanzjahre",exact:true}).waitFor();
    await page.getByRole("heading",{name:"Basiswährung",exact:true}).waitFor();
    await page.getByText("Kontodaten prüfen",{exact:true}).click();
    await page.getByRole("alert").filter({hasText:"Gespeicherte IBAN ungültig."}).waitFor();
    const createYear=page.getByRole("button",{name:"Finanzjahr hinzufügen",exact:true});
    await createYear.click();
    const createDialog=page.getByRole("dialog",{name:"Finanzjahr hinzufügen"});
    await createDialog.getByRole("button",{name:"Finanzjahr erstellen",exact:true}).waitFor();
    await createDialog.getByRole("button",{name:"Abbrechen",exact:true}).click();
    await createDialog.waitFor({state:"hidden"});
    assert.deepEqual(translationErrors,[],"Unexpected Finance catalogue errors");
    assert.equal(await db.financeYear.count({where:{tenantId}}),financeYearsBefore,"Translation QA must not create an accounting year");
    console.log("Signed-in tariff conflicts, keyboard return, deduplication and contact restrictions, independent family preview and Finance client catalogue passed");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end()});
