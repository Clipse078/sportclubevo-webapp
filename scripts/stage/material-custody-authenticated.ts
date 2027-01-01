// Exact-candidate, signed-in browser verification. No operational DB or credentials.
import { readFileSync, mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { chromium, type Page } from "playwright";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import type { Inventory } from "@/lib/club-operations/inventory";
import { available } from "@/lib/club-operations/workflows";
import { hashPassword } from "@/lib/auth/password";
import {
  SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId,
  SCE_DS2_07G_VERIFICATION_USER_ID as userId,
  SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email,
  SCE_DS2_07G_VERIFICATION_FIXTURE_IDS as ids,
} from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const base="http://127.0.0.1:3000";
const path="/vereinsleitung/material";
const team="custody-fixture-team";
const holder="team:"+team;
const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV==="local" && process.env.CI==="true");
assertVerificationMutationAuthorized();
const dbUrl=assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL,dbUrl);
assert.equal(process.env.DIRECT_URL,dbUrl);
const pool=new Pool({connectionString:dbUrl});
const db=new PrismaClient({adapter:new PrismaPg(pool)});

async function login(page:Page, account:string){
  const csrf=await page.request.get(base+"/api/auth/csrf");
  assert(csrf.ok());
  const token=(await csrf.json()).csrfToken;
  const response=await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:token,email:account,password:password!,json:"true"}});
  assert(response.ok());
  const session=await page.request.get(base+"/api/auth/session");
  const body=await session.json();
  assert(body?.user?.email===account,"Expected real signed-in fixture account");
}
async function fit(page:Page,width:number){
  await page.setViewportSize({width,height:900});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"Horizontal overflow at "+width);
}
async function stock(){
  return db.$queryRaw<{id:string;revision:number;body:Inventory}[]>`
    SELECT DISTINCT ON (id) id, revision, body FROM "ClubOperation" WHERE tenant=${tenantId}
      AND kind='stock' AND id IN ('custody-fixture-ball','custody-fixture-shirt') ORDER BY id, revision DESC`;
}
async function main(){
  // Fixture-only role, already seeded by the existing isolated verifier.
  await db.role.update({where:{id:ids.clubAdminRoleId},data:{canAccessVereinsleitung:true}});
  await db.team.create({data:{id:team,tenantId,slug:team,name:"Synthetic Custody Team",category:"JUNIOREN",isActive:true}});
  await db.season.createMany({data:[{id:"custody-s1",key:"custody-s1",name:"Synthetic 2026/27",startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30")},{id:"custody-s2",key:"custody-s2",name:"Synthetic 2027/28",startDate:new Date("2027-07-01"),endDate:new Date("2028-06-30")}]});
  await db.teamSeason.createMany({data:[{id:"custody-ts1",teamId:team,seasonId:"custody-s1",displayName:"Synthetic 2026/27"},{id:"custody-ts2",teamId:team,seasonId:"custody-s2",displayName:"Synthetic 2027/28"}]});
  await db.person.createMany({data:[{id:"custody-person1",tenantId,firstName:"Synthetic",lastName:"Custodian Alpha",isActive:true},{id:"custody-person2",tenantId,firstName:"Synthetic",lastName:"Custodian Beta",isActive:true}]});
  const reviewerEmail="custody-reviewer@example.test";
  const reviewerId="custody-reviewer";
  await db.user.create({data:{id:reviewerId,email:reviewerEmail,firstName:"Synthetic",lastName:"Reviewer",passwordHash:await hashPassword(password!),tenantId}});
  await db.tenantMembership.create({data:{tenantId,userId:reviewerId,isActive:true}});
  await db.userRole.create({data:{tenantId,userId:reviewerId,roleId:ids.clubAdminRoleId}});
  const restricted="custody-restricted@example.test";
  await db.user.create({data:{id:"custody-restricted",email:restricted,firstName:"Synthetic",lastName:"Restricted",passwordHash:await hashPassword(password!),tenantId}});
  await db.tenantMembership.create({data:{tenantId,userId:"custody-restricted",isActive:true}});
  const restrictedRole=await db.role.create({data:{key:"custody-fixture-restricted-role",name:"Synthetic restricted role",scope:"TENANT",tenantId}});
  const teamsView=await db.permission.findUniqueOrThrow({where:{key:"teams.view"}});
  await db.rolePermission.create({data:{roleId:restrictedRole.id,permissionId:teamsView.id}});
  await db.userRole.create({data:{tenantId,userId:"custody-restricted",roleId:restrictedRole.id}});
  for(const [id,title] of [["custody-fixture-ball","Synthetic Ball"],["custody-fixture-shirt","Synthetic Shirt"]]){
    const body={title,category:"Synthetic",location:"Synthetic storage",note:"",detail:"",minimum:1,archived:false,stock:{total:10,repair:0,loans:{}},lots:[]};
    await db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${tenantId},${id},'stock',1,${JSON.stringify(body)}::jsonb,${userId},'Fixture')`;
  }
  mkdirSync(".tmp/material-custody-auth",{recursive:true});
  const browser=await chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH"});
    page.setDefaultTimeout(30000);
    // The browser never follows a request to an operational site or provider.
    await page.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(page,email);
    // Same URL and command precedence after splitting the unrelated client graphs.
    await page.goto(base+path+"?batch=1&item=custody-fixture-ball");
    await page.getByRole("heading",{name:"Synthetic Ball",exact:true}).waitFor();
    // Assert the actual route-specific 800 italic title font (not a synthetic
    // readiness marker or an altered performance selector).
    const titleTypeface=await page.locator("h1.sce-type-page-title").evaluate(async heading=>{
      const style=getComputedStyle(heading);
      const family=style.getPropertyValue("--font-workspace-page-title").split(",")[0].trim();
      const actual=style.fontFamily.split(",")[0].trim().replace(/^["']|["']$/g,"");
      const expected=family.replace(/^["']|["']$/g,"");
      const faces=family?await document.fonts.load(`italic 800 32px ${family}`):[];
      return {same:Boolean(expected)&&actual===expected,loaded:faces.some(face=>face.status==="loaded"),
        weight:style.fontWeight,style:style.fontStyle};
    });
    assert.deepEqual(titleTypeface,{same:true,loaded:true,weight:"800",style:"italic"},
      "Material title retains the actual brand face with the route-local font preload");
    assert.equal(await page.getByRole("heading",{name:"Sammelbuchung",exact:true}).count(),0);
    await page.goto(base+path+"?batch=1&new=1");
    await page.getByRole("heading",{name:"Artikel erfassen",exact:true}).waitFor();
    assert.equal(await page.getByRole("heading",{name:"Sammelbuchung",exact:true}).count(),0);
    await page.goto(base+path+"?batch=1&batch=0");
    await page.getByRole("link",{name:"+ Artikel erfassen",exact:true}).waitFor();
    assert.equal(await page.getByRole("heading",{name:"Sammelbuchung",exact:true}).count(),0);
    await page.goto(base+path+"?batch=1&team="+team);
    await page.getByRole("heading",{name:"Sammelbuchung"}).waitFor();
    await page.getByTestId("team-custody-workspace").waitFor();
    await page.getByRole("heading",{name:"Synthetic Custody Team",exact:true}).waitFor();
    assert.equal(await page.getByRole("combobox",{name:"Team",exact:true}).inputValue(),holder);
    assert(await page.getByRole("combobox",{name:"Team",exact:true}).isDisabled());
    for(const width of [1440,390,320]){
      await fit(page,width);
      const booking=await page.locator("#booking").boundingBox();
      const overview=await page.getByRole("region",{name:"Team-Material"}).boundingBox();
      const load=await page.getByRole("button",{name:"Verfügbaren Bestand laden"}).boundingBox();
      assert(booking&&overview&&load&&load.height>=44,"Booking and exact scoped overview remain usable");
      if(width<768)assert(booking.y<overview.y&&load.y+load.height<=900,"Primary booking must be reachable before the mobile custody overview");
      else assert(booking.x>overview.x,"Desktop keeps overview left and booking right");
    }
    // The booking shell must still load the deferred real account utility on explicit intent.
    for(const width of [390,1440]){
      await fit(page,width);
      const bell=page.getByRole("button",{name:/^Benachrichtigungen/});
      await bell.waitFor();
      assert.equal(await bell.getAttribute("aria-expanded"),"false");
      await bell.click();
      await page.getByRole("heading",{name:"Benachrichtigungen",exact:true}).waitFor();
      assert.equal(await bell.getAttribute("aria-expanded"),"true");
      assert(await page.getByRole("link",{name:"Alle Benachrichtigungen"}).isVisible());
      await bell.press("Escape");
      await page.getByRole("heading",{name:"Benachrichtigungen",exact:true}).waitFor({state:"hidden"});
      assert.equal(await bell.getAttribute("aria-expanded"),"false");
    }
    await fit(page,1440);
    assert.equal(await page.getByRole("button",{name:"Ausgabe bestätigen"}).count(),0);
    await page.getByRole("button",{name:"Verfügbaren Bestand laden"}).click();
    await page.getByRole("combobox",{name:"Saison",exact:true}).selectOption("custody-ts1");
    await page.getByRole("combobox",{name:"Verantwortung ändern"}).fill("Custodian Alpha");
    await page.getByRole("option",{name:"Synthetic Custodian Alpha",exact:true}).click();
    await page.getByRole("button",{name:/Synthetic Ball.*Hinzufügen/}).click();
    await page.getByRole("button",{name:/Synthetic Shirt.*Hinzufügen/}).click();
    await page.getByRole("button",{name:/Zur Buchung/}).click();
    assert.equal(await page.getByRole("button",{name:/Artikelauswahl/}).getAttribute("aria-expanded"),"false");
    assert.equal(await page.getByRole("button",{name:/Synthetic Ball.*Entfernen/}).isVisible(),false);
    await page.getByRole("button",{name:/Artikelauswahl/}).click();
    assert(await page.getByRole("button",{name:/Synthetic Ball.*Entfernen/}).isVisible());
    await page.getByRole("button",{name:/Zur Buchung/}).click();
    await page.getByRole("spinbutton",{name:/Menge/}).first().fill("3");
    const due=new Date(Date.now()+30*86400000).toISOString().slice(0,10);
    const dateField=page.getByRole("textbox",{name:"Rückgabe bis (TT.MM.JJJJ)",exact:true});
    await dateField.fill("31.02.2027");
    assert(await page.getByRole("button",{name:"Ausgabe bestätigen"}).isDisabled());
    await dateField.fill(due.split("-").reverse().join("."));
    for(const width of [1440,390]){
      await fit(page,width);
      await page.evaluate(()=>window.scrollTo(0,0));
      await page.screenshot({path:".tmp/material-custody-auth/issue-"+width+".png",fullPage:true});
    }
    await page.getByRole("button",{name:"Ausgabe bestätigen"}).click();
    await page.getByText("Sammelbuchung vollständig gespeichert.",{exact:true}).waitFor();
    const issued=await stock();
    assert.deepEqual(issued.map(row=>row.revision),[2,2]);
    assert.equal(issued[0].body.stock.loans[holder],3);
    assert.equal(issued[1].body.stock.loans[holder],1);
    const allocated=issued[0].body.lots?.find(l=>l.custody)?.custody;assert(allocated&&allocated.teamSeasonId==="custody-ts1"&&allocated.personId==="custody-person1");
    assert(issued[0].body.batchId && issued[0].body.batchId===issued[1].body.batchId);
    assert(new URL(page.url()).searchParams.get("team")===team,"Successful booking stays in team context");
    await page.getByRole("heading",{name:"Synthetic Custody Team",exact:true}).waitFor();
    await page.getByRole("link",{name:"Rücknahme / Abgleich"}).click();
    await page.getByRole("button",{name:"Ausleihen laden"}).click();
    await page.getByRole("button",{name:/Synthetic Ball.*Hinzufügen/}).click();
    await page.getByRole("button",{name:/Zur Buchung/}).click();
    await page.getByRole("combobox",{name:"Ausleihe"}).first().selectOption("allocation:"+allocated.id);
    await page.getByRole("button",{name:"Weitere Teilrücknahme"}).click();
    await page.getByRole("textbox",{name:"Grund (Pflicht)"}).fill("Synthetic damage");
    await page.locator('dl[aria-label="Rücknahmeübersicht"]').waitFor();
    for(const width of [1440,390]){
      await fit(page,width);
      await page.evaluate(()=>window.scrollTo(0,0));
      await page.screenshot({path:".tmp/material-custody-auth/return-"+width+".png",fullPage:true});
    }
    await page.getByRole("button",{name:"Rücknahme bestätigen"}).click();
    await page.getByText("Sammelbuchung vollständig gespeichert.",{exact:true}).waitFor();
    const returned=await stock();
    assert.equal(returned[0].revision,3);
    assert.equal(returned[0].body.stock.loans[holder],1);
    assert.equal(returned[0].body.stock.repair,1);
    assert.equal(returned[1].revision,2);
    // Partial rollover of the remaining unit, preserving the total and repair balance.
    await page.getByRole("link",{name:"Übergabe / Saisonwechsel",exact:true}).click();
    await page.getByRole("button",{name:"Ausleihen laden"}).click();
    await page.getByRole("combobox",{name:"Saison",exact:true}).selectOption("custody-ts2");
    await page.getByRole("combobox",{name:"Verantwortung ändern"}).fill("Custodian Beta");
    await page.getByRole("option",{name:"Synthetic Custodian Beta",exact:true}).click();
    await page.getByRole("button",{name:/Synthetic Ball.*Hinzufügen/}).click();
    await page.getByRole("combobox",{name:"Ausleihe"}).selectOption("allocation:"+allocated.id);
    await page.getByRole("textbox",{name:"Rückgabe bis (TT.MM.JJJJ)",exact:true}).fill(due.split("-").reverse().join("."));
    await page.getByRole("textbox",{name:"Grund (Pflicht)"}).fill("Synthetic season handover");
    for(const width of [320,390,1440,3440]){await fit(page,width);await page.evaluate(()=>window.scrollTo(0,0));if(width===390||width===1440)await page.screenshot({path:".tmp/material-custody-auth/handover-"+width+".png",fullPage:true});}
    await page.getByRole("button",{name:"Übergabe bestätigen"}).click();
    await page.getByText("Sammelbuchung vollständig gespeichert.",{exact:true}).waitFor();
    const moved=await stock();assert.equal(moved[0].revision,4);assert.deepEqual(moved[0].body.stock,returned[0].body.stock);
    assert(moved[0].body.lots?.some(l=>l.custody?.teamSeasonId==="custody-ts2"&&l.custody.personId==="custody-person2"&&l.quantity===1));
    await page.getByText(/Synthetic 2027\/28 · Synthetic Custodian Beta · 1 Stk\./).waitFor();
    // Current season-scoped report: only the selected year, real download and no custodian IDs/names.
    await page.goto(base+path+"?sicht=teams");
    const filters=page.getByRole("form",{name:"Teams filtern"});
    const teamSearch=filters.getByRole("searchbox",{name:"Team suchen"});
    const materialStatus=filters.getByRole("combobox",{name:"Materialstatus"});
    await teamSearch.fill("Synthetic Custody Team");
    await materialStatus.selectOption("out");
    await filters.getByRole("button",{name:"Suchen"}).press("Enter");
    await page.waitForURL(/status=out/);
    const teamLink=page.getByRole("region",{name:"Team-Material"}).getByRole("link",{name:/Synthetic Custody Team/});
    await teamLink.waitFor();
    for(const width of [1920,1440,1280,430,390,360]){
      await fit(page,width);
      const box=await materialStatus.boundingBox();
      assert(box && box.height>=43 && box.x>=0 && box.x+box.width<=width+1);
      await page.screenshot({path:".tmp/material-custody-auth/team-filter-"+width+".png",fullPage:true});
    }
    await teamLink.click();
    await page.getByRole("link",{name:/Zur Trefferliste/}).click();
    await filters.waitFor();
    assert.equal(await materialStatus.inputValue(),"out");
    assert.equal(await teamSearch.inputValue(),"Synthetic Custody Team");
    await materialStatus.selectOption("empty");
    await filters.getByRole("button",{name:"Suchen"}).click();
    await page.waitForURL(/status=empty/);
    await page.getByText("Keine Teams in dieser Ansicht.",{exact:true}).waitFor();
    assert.equal(await teamLink.count(),0);
    await filters.getByRole("link",{name:"Zurücksetzen"}).click();
    await page.waitForURL(url=>!url.searchParams.has("status")&&!url.searchParams.has("q"));
    await page.setViewportSize({width:1440,height:900});
    await page.goto(base+path+"?sicht=teams&team="+team);
    await page.getByRole("combobox",{name:"Saison",exact:true}).selectOption("custody-ts2");
    await page.getByRole("button",{name:"Anzeigen",exact:true}).click();
    await page.waitForURL(/saison=custody-ts2/);
    await page.getByRole("heading",{name:"Synthetic Custody Team",exact:true}).waitFor();
    assert(await page.getByText("1 Artikel · 1 Stück ausgegeben",{exact:true}).isVisible());
    const selectedSeasonInventory=page.getByRole("region",{name:"Team-Material",exact:true});
    assert.equal(await selectedSeasonInventory.getByText("Synthetic Shirt",{exact:true}).count(),0);
    assert(await selectedSeasonInventory.getByText("Synthetic Ball",{exact:true}).isVisible());
    for(const width of [1440,390]){
      await fit(page,width);
      await page.screenshot({path:".tmp/material-custody-auth/season-report-"+width+".png",fullPage:true});
    }
    const [download]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"CSV exportieren"}).click()]);
    const csv=readFileSync((await download.path())!,"utf8");
    assert(csv.includes("Synthetic Ball")&&csv.includes("Synthetic 2027/28"));
    assert(!/Synthetic Shirt|Custodian Beta|custody-person|custody-ts2/.test(csv));
    await page.getByRole("link",{name:"Rücknahme / Abgleich",exact:true}).click();
    await page.waitForURL(url=>url.searchParams.get("batch")==="1"&&url.searchParams.get("saison")==="custody-ts2");
    await page.getByText("Quellsaison: Synthetic 2027/28",{exact:true}).waitFor();
    assert.equal(await page.getByRole("button",{name:"Ausgabe",exact:true}).count(),0);
    await page.getByRole("button",{name:"Ausleihen laden"}).click();
    await page.getByRole("button",{name:/Synthetic Ball.*Hinzufügen/}).waitFor();
    assert.equal(await page.getByRole("button",{name:/Synthetic Shirt.*Hinzufügen/}).count(),0);
    await page.getByRole("button",{name:/Synthetic Ball.*Hinzufügen/}).click();
    const sourceLots=page.getByRole("combobox",{name:"Ausleihe"});
    // The intent-loaded form mounts asynchronously. Wait for the real control,
    // then require the exact tenant- and source-season-scoped option count.
    await sourceLots.waitFor({state:"visible"});
    assert.equal(await sourceLots.locator("option").count(),2);
    assert((await sourceLots.locator("option").last().textContent())?.includes("Synthetic 2027/28"));
    for(const width of [1920,1440,1280,430,390,360]){
      await fit(page,width);
      await page.screenshot({path:".tmp/material-custody-auth/scoped-season-"+width+".png",fullPage:true});
    }
    await page.getByRole("link",{name:"Zur Übersicht",exact:true}).click();
    await page.waitForURL(url=>url.searchParams.get("saison")==="custody-ts2"&&!url.searchParams.has("batch"));
    await page.goto(base+path+"?sicht=teams&team="+team+"&saison=foreign-season");
    await page.getByText("Saison nicht verfügbar. Bitte Auswahl prüfen.",{exact:true}).waitFor();
    assert.equal(await page.getByRole("button",{name:"CSV exportieren"}).count(),0);
    // Real approval UI, two independent signed-in accounts, an exact stock reservation at submission.
    const forms="/dashboard/formulare-freigaben";
    await page.goto(base+forms);
    await page.getByText("+ Antrag erstellen",{exact:true}).click();
    await page.getByLabel("Betreff",{exact:true}).fill("Synthetic season material request");
    await page.getByLabel("Antrag",{exact:true}).fill("Synthetic custody approval flow");
    const reviewerSelect=page.locator('select[name="reviewer"]:visible');
    await reviewerSelect.waitFor();
    assert(await reviewerSelect.locator('option').evaluateAll(opts=>opts.some(o=>(o as HTMLOptionElement).value==="custody-reviewer")),"Independent eligible reviewer must be available");
    await reviewerSelect.selectOption(reviewerId);
    await page.getByText("Material für ein Team anfordern",{exact:true}).click();
    await page.locator('[name="article"]').selectOption("custody-fixture-shirt");
    await page.locator('[name="team"]').selectOption(team);
    await page.locator('[name="teamSeasonId"]').selectOption("custody-ts2");
    await page.getByRole("combobox",{name:"Verantwortliche Person suchen"}).fill("Custodian Beta");
    await page.getByRole("option",{name:"Synthetic Custodian Beta",exact:true}).click();
    await page.locator('[name="quantity"]').fill("2");
    await page.locator('[name="due"]').fill(due);
    for(const width of [390,1440]){
      await fit(page,width);await page.evaluate(()=>window.scrollTo(0,0));
      await page.screenshot({path:".tmp/material-custody-auth/approval-request-"+width+".png",fullPage:true});
    }
    await page.getByRole("button",{name:"Einreichen",exact:true}).click();
    await page.getByRole("heading",{name:"Synthetic season material request",exact:true}).waitFor();
    const requestId=new URL(page.url()).searchParams.get("item");assert(requestId);
    const afterHold=await stock();
    assert.deepEqual(afterHold[0],moved[0]);
    assert.equal(afterHold[1].revision,moved[1].revision+1);
    assert.deepEqual(afterHold[1].body.stock.reservations,{[requestId]:2});
    assert.deepEqual(afterHold[1].body.stock.loans,moved[1].body.stock.loans);
    assert.equal(available(afterHold[1].body.stock),available(moved[1].body.stock)-2);
    await page.getByText("Material reserviert bis zur Entscheidung.",{exact:true}).waitFor();
    const reviewer=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH"});
    await reviewer.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(reviewer,reviewerEmail);
    await reviewer.goto(base+forms+"?item="+encodeURIComponent(requestId));
    await reviewer.getByText("Synthetic 2027/28 · Synthetic Custodian Beta",{exact:true}).waitFor();
    await reviewer.getByRole("radio",{name:"Genehmigen und ausgeben"}).check();
    await reviewer.getByLabel("Begründung",{exact:true}).fill("Synthetic custody confirmed");
    for(const width of [390,1440]){
      await fit(reviewer,width);await reviewer.evaluate(()=>window.scrollTo(0,0));
      await reviewer.screenshot({path:".tmp/material-custody-auth/approval-review-"+width+".png",fullPage:true});
    }
    await reviewer.getByRole("button",{name:"Entscheidung bestätigen"}).click();
    await reviewer.locator("[data-sce-status-tone]").filter({hasText:/^Genehmigt$/}).waitFor();
    const afterApproval=await stock();
    assert.equal(afterApproval[1].revision,afterHold[1].revision+1);
    assert.deepEqual(afterApproval[1].body.stock.reservations,{});
    assert.equal(available(afterApproval[1].body.stock),available(afterHold[1].body.stock));
    assert.equal(afterApproval[1].body.stock.loans[holder],3);
    const [request]=await db.$queryRaw<{body:{state:string;material:{allocationId:string;reservationId?:string}}}[]>`
      SELECT body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='request' AND id=${requestId} ORDER BY revision DESC LIMIT 1`;
    assert.equal(request.body.state,"approved");
    assert.equal(request.body.material.reservationId,undefined);
    assert(afterApproval[1].body.lots?.some(l=>l.custody?.id===request.body.material.allocationId&&l.custody.teamSeasonId==="custody-ts2"&&l.custody.personId==="custody-person2"&&l.quantity===2));
    // Two independently signed-in owners see the same available stock; concurrent
    // requests for five of seven units must commit exactly one request and hold.
    const raceTitles=["Synthetic reservation race A","Synthetic reservation race B"];
    async function prepareRace(candidate:Page,title:string,reviewerUser:string,quantity=5){
      await candidate.goto(base+forms);
      await candidate.getByText("+ Antrag erstellen",{exact:true}).click();
      await candidate.getByLabel("Betreff",{exact:true}).fill(title);
      await candidate.getByLabel("Antrag",{exact:true}).fill("Synthetic concurrent reservation");
      await candidate.locator('select[name="reviewer"]:visible').selectOption(reviewerUser);
      await candidate.getByText("Material für ein Team anfordern",{exact:true}).click();
      await candidate.locator('[name="article"]').selectOption("custody-fixture-shirt");
      await candidate.locator('[name="team"]').selectOption(team);
      await candidate.locator('[name="teamSeasonId"]').selectOption("custody-ts2");
      await candidate.getByRole("combobox",{name:"Verantwortliche Person suchen"}).fill("Custodian Beta");
      await candidate.getByRole("option",{name:"Synthetic Custodian Beta",exact:true}).click();
      await candidate.locator('[name="quantity"]').fill(String(quantity));
      await candidate.locator('[name="due"]').fill(due);
    }
    await Promise.all([prepareRace(page,raceTitles[0],reviewerId),prepareRace(reviewer,raceTitles[1],userId)]);
    const contenders=[page,reviewer];
    await Promise.all(contenders.map(async candidate=>{
      const responsePromise=candidate.waitForResponse(r=>r.request().method()==="POST"&&new URL(r.url()).pathname===forms);
      await candidate.getByRole("button",{name:"Einreichen",exact:true}).click();
      const response=await responsePromise;
      await response.finished();
    }));
    const race=await db.$queryRaw<{id:string;body:{owner:string;state:string;material:{reservationId?:string}}}[]>`
      SELECT id,body FROM (SELECT DISTINCT ON (id) id,body FROM "ClubOperation"
      WHERE tenant=${tenantId} AND kind='request' ORDER BY id,revision DESC) AS latest
      WHERE body->>'title' IN (${raceTitles[0]},${raceTitles[1]})`;
    assert.equal(race.length,1,"Only one request may win the stock race");
    assert.equal(race[0].body.state,"submitted");
    assert.equal(race[0].body.material.reservationId,race[0].id);
    const afterRace=await stock();
    assert.equal(afterRace[1].revision,afterApproval[1].revision+1);
    assert.deepEqual(afterRace[1].body.stock.reservations,{[race[0].id]:5});
    assert.deepEqual(afterRace[1].body.stock.loans,afterApproval[1].body.stock.loans);
    assert.equal(available(afterRace[1].body.stock),2);
    const winner=race[0].body.owner===userId?page:reviewer;
    const loser=winner===page?reviewer:page;
    await loser.getByRole("alert").filter({hasText:/Nicht gespeichert/}).waitFor();
    await winner.getByText("Material reserviert bis zur Entscheidung.",{exact:true}).waitFor();
    await fit(winner,390);
    await winner.screenshot({path:".tmp/material-custody-auth/reservation-race-winner-390.png",fullPage:true});
    await winner.getByRole("button",{name:"Zurückziehen",exact:true}).click();
    await winner.locator("[data-sce-status-tone]").filter({hasText:/^Zurückgezogen$/}).waitFor();
    const afterWithdraw=await stock();
    assert.equal(afterWithdraw[1].revision,afterRace[1].revision+1);
    assert.deepEqual(afterWithdraw[1].body.stock.reservations,{});
    assert.equal(available(afterWithdraw[1].body.stock),7);
    assert.deepEqual(afterWithdraw[1].body.stock.loans,afterApproval[1].body.stock.loans);
    console.log("CR059 signed-in concurrent exact request race: single atomic reservation, isolated loser, and exact withdrawal verified.");
    // CR060 stock-first: two explicit reviews on the same stock snapshot.
    const shortageTitles=["Synthetic shortage race A","Synthetic shortage race B"];
    await Promise.all([prepareRace(page,shortageTitles[0],reviewerId,9),prepareRace(reviewer,shortageTitles[1],userId,9)]);
    await Promise.all(contenders.map(async candidate=>{
      const toggle=candidate.getByRole("switch",{name:/Fehlmenge von 2 Stück/});
      assert.equal(await toggle.getAttribute("aria-checked"),"false");
      assert.equal(await candidate.locator('[name="quantity"]').evaluate(e=>(e as HTMLInputElement).validity.valid),false);
      await toggle.focus();
      await candidate.keyboard.press("Space");
      assert.equal(await toggle.getAttribute("aria-checked"),"true");
      assert.equal(await candidate.locator('[name="shortageReview"]').inputValue(),"yes");
      assert.equal(await candidate.locator('[name="shortageExpected"]').inputValue(),"2");
      assert.equal(await candidate.locator('[name="quantity"]').evaluate(e=>(e as HTMLInputElement).validity.valid),true);
      assert.equal(await candidate.getByRole("checkbox").count(),0);
      for(const width of [390,1440]){await fit(candidate,width);await candidate.screenshot({path:".tmp/material-custody-auth/shortage-"+(candidate===page?"a":"b")+"-"+width+".png",fullPage:true});}
    }));
    await Promise.all(contenders.map(async candidate=>{
      const responsePromise=candidate.waitForResponse(r=>r.request().method()==="POST"&&new URL(r.url()).pathname===forms);
      await candidate.getByRole("button",{name:"Einreichen",exact:true}).click();
      await (await responsePromise).finished();
    }));
    const shortages=await db.$queryRaw<{id:string;body:{owner:string;state:string;material:{reservationId?:string;shortage?:{reservedAtSubmission:number;missingAtSubmission:number}}}}[]>`
      SELECT id,body FROM (SELECT DISTINCT ON (id) id,body FROM "ClubOperation"
        WHERE tenant=${tenantId} AND kind='request' ORDER BY id,revision DESC) latest
      WHERE body->>'title' IN (${shortageTitles[0]},${shortageTitles[1]})`;
    assert.equal(shortages.length,1,"A stale shortage review cannot silently approve a greater shortage");
    const shortage=shortages[0];assert.equal(shortage.body.state,"submitted");
    assert.equal(shortage.body.material.reservationId,shortage.id);
    assert.deepEqual(shortage.body.material.shortage,{reservedAtSubmission:7,missingAtSubmission:2});
    const heldShortage=await stock();
    assert.equal(heldShortage[1].revision,afterWithdraw[1].revision+1);
    assert.deepEqual(heldShortage[1].body.stock.reservations,{[shortage.id]:7});
    assert.deepEqual(heldShortage[1].body.stock.loans,afterWithdraw[1].body.stock.loans);
    const shortageOwner=shortage.body.owner===userId?page:reviewer;
    const shortageReviewer=shortageOwner===page?reviewer:page;
    await shortageReviewer.getByRole("alert").filter({hasText:/Nicht gespeichert/}).waitFor();
    await shortageOwner.getByRole("status").filter({hasText:/Beschaffungsprüfung.*7 bei Einreichung reserviert.*2 fehlend/}).waitFor();
    await shortageReviewer.goto(base+path+"?sicht=bestellungen&anfrage="+encodeURIComponent(shortage.id));
    await shortageReviewer.getByRole("region",{name:"Lager zuerst"}).waitFor();
    await shortageReviewer.getByText("Fehlmenge 2",{exact:true}).waitFor();
    for(const width of [320,390,768,1440,3440]){await fit(shortageReviewer,width);await shortageReviewer.screenshot({path:".tmp/material-custody-auth/order-queue-"+width+".png",fullPage:true});}
    await shortageReviewer.getByRole("link",{name:"Freigabe prüfen",exact:true}).click();
    await shortageReviewer.getByRole("radio",{name:"Genehmigen und ausgeben"}).waitFor();
    assert(await shortageReviewer.getByRole("radio",{name:"Genehmigen und ausgeben"}).isDisabled());
    await shortageReviewer.getByRole("status").filter({hasText:/7 reserviert.*Es fehlen 2 Stück/}).waitFor();
    await prepareRace(shortageReviewer,"Synthetic zero-stock shortage",shortageOwner===page?userId:reviewerId,1);
    const zeroToggle=shortageReviewer.getByRole("switch",{name:/Fehlmenge von 1 Stück/});
    assert.equal(await zeroToggle.getAttribute("aria-checked"),"false");
    await zeroToggle.focus();await shortageReviewer.keyboard.press("Space");
    assert.equal(await zeroToggle.getAttribute("aria-checked"),"true");
    assert.equal(await shortageReviewer.locator('[name="shortageExpected"]').inputValue(),"1");
    await shortageReviewer.getByRole("button",{name:"Einreichen",exact:true}).click();
    await shortageReviewer.getByRole("heading",{name:"Synthetic zero-stock shortage",exact:true}).waitFor();
    const zeroId=new URL(shortageReviewer.url()).searchParams.get("item");assert(zeroId);
    const [zero]=await db.$queryRaw<{body:{state:string;material:{reservationId?:string;shortage?:{reservedAtSubmission:number;missingAtSubmission:number}}}}[]>`
      SELECT body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='request' AND id=${zeroId} ORDER BY revision DESC LIMIT 1`;
    assert.equal(zero.body.state,"submitted");assert.equal(zero.body.material.reservationId,undefined);
    assert.deepEqual(zero.body.material.shortage,{reservedAtSubmission:0,missingAtSubmission:1});
    assert.deepEqual(await stock(),heldShortage);
    await shortageOwner.getByRole("button",{name:"Zurückziehen",exact:true}).click();
    await shortageOwner.locator("[data-sce-status-tone]").filter({hasText:/^Zurückgezogen$/}).waitFor();
    const releasedShortage=await stock();
    assert.equal(releasedShortage[1].revision,heldShortage[1].revision+1);
    assert.deepEqual(releasedShortage[1].body.stock.reservations,{});
    assert.equal(available(releasedShortage[1].body.stock),7);
    await shortageOwner.goto(base+forms+"?item="+encodeURIComponent(zeroId));
    await shortageOwner.getByRole("radio",{name:"Genehmigen und ausgeben"}).waitFor();
    assert(await shortageOwner.getByRole("radio",{name:"Genehmigen und ausgeben"}).isEnabled());
    await shortageReviewer.getByRole("button",{name:"Zurückziehen",exact:true}).click();
    await shortageReviewer.locator("[data-sce-status-tone]").filter({hasText:/^Zurückgezogen$/}).waitFor();
    assert.deepEqual(await stock(),releasedShortage);
    console.log("CR060 stock-first exact shortage race, partial/zero holds, private queue, premature issue denial, withdrawal verified.");
    // Dedicated cockpit: same tenant's unrelated stock is not selected by this team route.
    const otherTeam="custody-other-fixture";
    await db.team.create({data:{id:otherTeam,tenantId,slug:otherTeam,name:"Other Synthetic Team",category:"JUNIOREN",isActive:true}});
    const otherBody={title:"Other private stock",category:"Synthetic",location:"Other storage",note:"",detail:"",minimum:1,archived:false,stock:{total:5,repair:0,loans:{["team:"+otherTeam]:2}},lots:[{holder:"team:"+otherTeam,quantity:2,due}]};
    await db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${tenantId},'custody-other-item','stock',1,${JSON.stringify(otherBody)}::jsonb,${userId},'Fixture')`;
    await page.setViewportSize({width:1440,height:900});
    // Locked booking overview is selected-team-only; the booking picker stays separate.
    await page.goto(base+path+"?batch=1&team="+team);
    const lockedOverview=page.getByRole("region",{name:"Team-Material"});
    await lockedOverview.waitFor();
    assert(await lockedOverview.getByText("Synthetic Ball",{exact:true}).isVisible());
    assert.equal(await lockedOverview.getByText("Other private stock",{exact:true}).count(),0);
    assert.equal(await lockedOverview.getByText("Other Synthetic Team",{exact:true}).count(),0);
    assert.equal(await page.getByRole("combobox",{name:"Team",exact:true}).inputValue(),holder);
    assert(await page.getByRole("combobox",{name:"Team",exact:true}).isDisabled());
    const cockpit="/dashboard/teams/"+team;
    await page.goto(base+cockpit+"/material");
    await page.getByRole("region",{name:"Team-Material"}).waitFor();
    assert(await page.getByRole("heading",{name:"Material",exact:true}).isVisible());
    assert(await page.getByText("Synthetic Ball",{exact:true}).isVisible());
    assert.equal(await page.getByText("Other private stock",{exact:true}).count(),0);
    assert(await page.getByRole("link",{name:"Materialverwaltung öffnen"}).isVisible());
    for(const width of [1440,390]){
      await fit(page,width);await page.screenshot({path:".tmp/material-custody-auth/cockpit-"+width+".png",fullPage:true});
    }
    assert.equal(await page.getByLabel("Teambereich").inputValue(),"material");
    const seasonPicker=page.getByRole("combobox",{name:"Saison",exact:true});
    await seasonPicker.focus();
    assert(await seasonPicker.evaluate(el=>document.activeElement===el));
    await page.keyboard.press("Tab");
    assert(await page.getByRole("button",{name:"Anzeigen",exact:true}).evaluate(el=>document.activeElement===el));
    await seasonPicker.selectOption("custody-ts2");
    await page.getByRole("button",{name:"Anzeigen",exact:true}).click();
    await page.waitForURL(/\/material\?saison=custody-ts2/);
    await page.getByRole("region",{name:"Team-Material"}).waitFor();
    await page.getByText("2 Artikel · 3 Stück ausgegeben",{exact:true}).waitFor();
    const cockpitExport=page.getByRole("button",{name:"CSV exportieren"});
    await cockpitExport.waitFor({state:"visible"});
    assert(await cockpitExport.isEnabled());
    assert.equal(await page.getByText("Other private stock",{exact:true}).count(),0);
    await fit(page,390);
    await page.screenshot({path:".tmp/material-custody-auth/cockpit-season-390.png",fullPage:true});
    const [cockpitDownload]=await Promise.all([page.waitForEvent("download"),cockpitExport.click()]);
    const cockpitCsv=readFileSync((await cockpitDownload.path())!,"utf8");
    assert(cockpitCsv.includes("Synthetic Ball")&&cockpitCsv.includes("Synthetic Shirt")&&cockpitCsv.includes("Synthetic 2027/28"));
    assert(!/Other private stock|Synthetic 2026\/27|Custodian Beta|custody-person|custody-ts2/.test(cockpitCsv));
    await page.goto(base+"/dashboard/teams/unknown-team-fixture/material");
    assert.equal(await page.getByRole("region",{name:"Team-Material"}).count(),0);
    // A separate signed-in account without material authority must not
    // discover the stock editor by direct URL.
    const restrictedContext=await browser.newContext({viewport:{width:390,height:900},locale:"de-CH"});
    await restrictedContext.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    const denied=await restrictedContext.newPage();
    await login(denied,restricted);
    await denied.goto(base+path+"?batch=1&team="+team);
    await denied.waitForLoadState("networkidle");
    assert.equal(await denied.getByRole("heading",{name:"Sammelbuchung"}).count(),0);
    assert.equal(await denied.getByText("Synthetic Ball",{exact:true}).count(),0);
    console.log("Restricted direct issue: no stock editor or stock content.");
    const denialReport=await restrictedContext.newPage();
    await denialReport.goto(base+path+"?sicht=teams&team="+team+"&saison=custody-ts2");
    await denialReport.waitForLoadState("networkidle");
    assert.equal(await denialReport.getByRole("button",{name:"CSV exportieren"}).count(),0);
    assert.equal(await denialReport.getByText("Synthetic Ball",{exact:true}).count(),0);
    console.log("Restricted direct report: no CSV or stock content.");
    const denialCockpit=await restrictedContext.newPage();
    await denialCockpit.goto(base+"/dashboard/teams/"+team+"/material");
    // CR057 exposes a separate cart only to an assigned active trainer and
    // deliberately returns notFound for an otherwise unauthorized team reader.
    // Streamed notFound can be HTTP 200; assert its rendered denial, then
    // independently ensure both of the protected surfaces and actions are absent.
    await denialCockpit.getByText(/This page could not be found|Seite nicht gefunden|404/i).first().waitFor();
    assert.equal(new URL(denialCockpit.url()).pathname,"/dashboard/teams/"+team+"/material");
    assert.equal(await denialCockpit.getByRole("region",{name:"Team-Material"}).count(),0);
    assert.equal(await denialCockpit.getByRole("region",{name:"Materialbedarf Warenkorb"}).count(),0);
    assert.equal(await denialCockpit.getByRole("region",{name:"Eingereichter Materialbedarf"}).count(),0);
    assert.equal(await denialCockpit.getByRole("button",{name:"Materialbedarf einreichen"}).count(),0);
    assert.equal(await denialCockpit.getByRole("button",{name:"CSV exportieren"}).count(),0);
    assert.equal(await denialCockpit.getByText("Synthetic Ball",{exact:true}).count(),0);
    assert.equal(await denialCockpit.getByText("Synthetic Shirt",{exact:true}).count(),0);
    console.log("Restricted direct cockpit: rendered not-found denial, no stock or cart content/actions.");
    const restrictedOverview=await restrictedContext.newPage();
    await restrictedOverview.goto(base+"/dashboard/teams/"+team);
    await restrictedOverview.getByLabel("Teambereich").waitFor({state:"visible"});
    assert.equal(await restrictedOverview.locator('select option[value="material"]').count(),0);
    await restrictedOverview.screenshot({path:".tmp/material-custody-auth/cockpit-restricted-390.png",fullPage:true});
    const deniedQueue=await restrictedContext.newPage();
    await deniedQueue.goto(base+path+"?sicht=bestellungen&anfrage="+encodeURIComponent(shortage.id));
    assert.equal(await deniedQueue.getByRole("region",{name:"Lager zuerst"}).count(),0);
    assert.equal(await deniedQueue.getByText(/Synthetic shortage race/).count(),0);
    await restrictedContext.close();
    console.log("CR048 dedicated cockpit exact team-scoped stock, season selection, role/unknown-team denial and desktop/mobile verified.");
    console.log("Current team-season filtering, actual CSV download, unknown season denial, role denial and 1440/390 verified.");
    console.log("Signed-in real application: season-specific issue, mixed return, rollover, persisted revisions, two-account scoped approval, two viewports and denied role verified.");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{await db.$disconnect();await pool.end()});
