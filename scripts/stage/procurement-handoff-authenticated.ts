// Exact-candidate, signed-in browser verification. No operational DB or credentials.
import { mkdirSync } from "node:fs";
import {randomUUID} from "node:crypto";
import {cartCatalogue,cartLines,type TeamOrderCart} from "@/lib/club-operations/team-order-cart";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { chromium, type Page } from "playwright";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import type { Inventory } from "@/lib/club-operations/inventory";
import {hashPassword} from "@/lib/auth/password";
import {generateFinanceEconomicObligationKey} from "@/lib/finance/commitment/finance-economic-obligation-key";
import {
  SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId,
  SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email,
  SCE_DS2_07G_VERIFICATION_FIXTURE_IDS as ids,
} from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const base="http://127.0.0.1:3000";
const path="/vereinsleitung/material";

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

async function main(){
  const trainerId="cart-fixture-trainer",trainerEmail="cart-trainer@example.test";
  await db.role.update({where:{id:ids.clubAdminRoleId},data:{canAccessVereinsleitung:true}});
  await db.user.create({data:{id:trainerId,email:trainerEmail,firstName:"Synthetic",lastName:"Trainer",passwordHash:await hashPassword(password!),tenantId}});
  await db.tenantMembership.create({data:{tenantId,userId:trainerId,isActive:true}});
  const role=await db.role.create({data:{id:"cart-fixture-role",key:"cart-fixture-role",name:"Synthetic trainer",scope:"TENANT",tenantId}});
  const teamView=await db.permission.findUniqueOrThrow({where:{key:"teams.view"}});
  await db.rolePermission.create({data:{roleId:role.id,permissionId:teamView.id}});
  await db.userRole.create({data:{tenantId,userId:trainerId,roleId:role.id}});
  await db.person.create({data:{id:"cart-fixture-person",tenantId,userId:trainerId,firstName:"Synthetic",lastName:"Trainer",isActive:true}});
  await db.season.updateMany({where:{isActive:true},data:{isActive:false}});
  await db.season.create({data:{id:"cart-fixture-season",key:"cart-fixture-season",name:"Synthetic Cart Season",isActive:true,startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30")}});
  for(const [id,name] of [["cart-team-one","Synthetic Cart Team"],["cart-team-other","Synthetic Other Team"]]){
    await db.team.create({data:{id,tenantId,slug:id,name,category:"JUNIOREN",isActive:true}});
    await db.teamSeason.create({data:{id:id+"-season",teamId:id,seasonId:"cart-fixture-season",displayName:"Synthetic Cart Season"}});
  }
  const adminActor=await db.user.findUniqueOrThrow({where:{email},select:{id:true}});
  // Independent existing-authority material operator without any finance grant.
  // All roles here are disposable fixture identities only.
  const materialId="handoff-material-operator",materialEmail="handoff-material@example.test";
  await db.user.create({data:{id:materialId,email:materialEmail,firstName:"Synthetic",lastName:"Material Operator",passwordHash:await hashPassword(password!),tenantId}});
  await db.tenantMembership.create({data:{tenantId,userId:materialId,isActive:true}});
  const materialRole=await db.role.create({data:{id:"handoff-material-role",key:"handoff-material-role",name:"Synthetic Material Operator",scope:"TENANT",tenantId,canAccessVereinsleitung:true}});
  const materialKeys=["users.manage_memberships","teams.view","people.view","targets.manage"];
  const materialPermissions=await db.permission.findMany({where:{key:{in:materialKeys},scope:"TENANT"},select:{id:true}});
  assert.equal(materialPermissions.length,materialKeys.length);
  await db.rolePermission.createMany({data:materialPermissions.map(p=>({roleId:materialRole.id,permissionId:p.id}))});
  await db.userRole.create({data:{tenantId,userId:materialId,roleId:materialRole.id}});
  const finance=await db.permission.findMany({where:{key:{in:["finance.view","finance.admin"]}},select:{id:true}});
  assert.equal(finance.length,2);
  await db.rolePermission.createMany({data:finance.map(p=>({roleId:ids.clubAdminRoleId,permissionId:p.id})),skipDuplicates:true});
  await db.clubFinanceParty.create({data:{tenantId,id:"cart-supplier",identity:"cart-supplier",name:"Synthetic Cart Supplier",email:"private@example.test",address:{street:"Private address"},customer:false,supplier:true,archived:false,updatedBy:adminActor.id}});
  await db.trainerTeamMember.create({data:{teamSeasonId:"cart-team-one-season",personId:"cart-fixture-person",status:"ACTIVE"}});
  for(const [id,title,scope] of [["cart-ball","Synthetic Ball","cart-team-one-season"],["cart-bib","Synthetic Bib","cart-team-one-season"],["cart-private","Synthetic Other Article","cart-team-other-season"]]){
    const body:Inventory={title,category:"Training",location:"Private store",note:"Private note",minimum:0,archived:false,detail:"",stock:{total:2,repair:0,loans:{}},kitTargets:[{teamSeasonId:scope,minimum:1,target:5},...(id==="cart-ball"?[{teamSeasonId:"cart-team-other-season",minimum:1,target:5}]:[])]};
    await db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${tenantId},${id},'stock',1,${JSON.stringify(body)}::jsonb,${trainerId},'Synthetic fixture')`;
  }
  const read=()=>db.$queryRaw<{id:string;revision:number;body:Record<string,unknown>}[]>`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='request' AND body->>'type'='team-material-cart-v1' ORDER BY revision`;
  const stockBefore=await db.$queryRaw`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='stock' ORDER BY id,revision`;
  const teamPath="/dashboard/teams/cart-team-one/material";
  mkdirSync(".tmp/procurement-handoff-auth",{recursive:true});
  const browser=await chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH"});
    await page.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(page,trainerEmail);
    await page.goto(base+teamPath);
    await page.getByRole("region",{name:"Materialbedarf Warenkorb"}).waitFor();
    assert.equal(await page.getByText("Synthetic Other Article",{exact:true}).count(),0);
    assert.equal(await page.getByText("Private store",{exact:true}).count(),0);
    await page.getByLabel("Menge Synthetic Ball",{exact:true}).fill("4");
    await page.getByLabel("Menge Synthetic Bib",{exact:true}).fill("3");
    for(const width of [1440,390]){await fit(page,width);await page.screenshot({path:".tmp/procurement-handoff-auth/cart-"+width+".png",fullPage:true});}
    await page.getByRole("button",{name:"Materialbedarf einreichen"}).click();
    await page.getByRole("region",{name:"Eingereichter Materialbedarf"}).waitFor();
    const rows=await read();assert.equal(rows.length,1);assert.equal(rows[0].body.orderOwner,trainerId);assert.equal(rows[0].body.cartState,"submitted");assert(!("owner" in rows[0].body)&&!("reviewer" in rows[0].body));assert.equal((rows[0].body.lines as unknown[]).length,2);
    assert.deepEqual(await db.$queryRaw`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='stock' ORDER BY id,revision`,stockBefore);
    const admin=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH"});
    await admin.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(admin,email);
    await admin.goto(base+path+"?sicht=teambedarf");
    await admin.getByRole("heading",{name:"Synthetic Cart Team · Synthetic Cart Season"}).waitFor();
    await admin.getByText("Synthetic Ball",{exact:true}).waitFor();
    await admin.getByText("Verantwortlich: Synthetic Trainer",{exact:true}).waitFor();
    const ball=admin.getByRole("region",{name:"Synthetic Ball",exact:true});
    await ball.getByText("Lager frei 2 · 2 Bedarf ausser Lager").waitFor();
    const handoffs=admin.getByRole("navigation",{name:"Nächster Arbeitsschritt"});
    await handoffs.getByRole("link",{name:/Lagerausgabe/}).click();
    await admin.getByRole("region",{name:"Synthetic Ball",exact:true}).getByText("Nächster Schritt: Lagerausgabe",{exact:true}).waitFor();
    await handoffs.getByRole("link",{name:/Klärung nötig/}).click();
    await admin.getByText("Keine Positionen für diesen Arbeitsschritt.",{exact:true}).waitFor();
    await handoffs.getByRole("link",{name:/Alle Positionen/}).click();
    await admin.getByLabel("Team, Saison oder Artikel suchen").fill("Synthetic Ball");
    await admin.getByRole("button",{name:"Suchen",exact:true}).click();
    await admin.getByRole("region",{name:"Synthetic Ball",exact:true}).waitFor();
    assert.equal(await admin.getByRole("region",{name:"Synthetic Bib",exact:true}).count(),0);
    await admin.getByRole("link",{name:"Suche löschen"}).click();
    await admin.getByRole("region",{name:"Synthetic Bib",exact:true}).waitFor();
    for(const width of [1440,390]){await fit(admin,width);await admin.screenshot({path:".tmp/procurement-handoff-auth/manager-"+width+".png",fullPage:true});}
    const stale=await browser.newPage({viewport:{width:1440,height:900}});
    await stale.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(stale,email);await stale.goto(base+path+"?sicht=teambedarf");
    const staleBall=stale.getByRole("region",{name:"Synthetic Ball",exact:true});
    await staleBall.getByLabel("Rückgabedatum").fill("2027-06-30");
    const material=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH"});
    await material.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(material,materialEmail);
    await material.goto(base+path+"?sicht=teambedarf");
    await material.getByRole("navigation",{name:"Nächster Arbeitsschritt"}).waitFor();
    assert.equal(await material.getByRole("link",{name:"Geprüfte Team-Fehlmengen planen",exact:true}).count(),0);
    assert.equal(await material.getByRole("link",{name:"Wareneingang und Rechnungsbelege",exact:true}).count(),0);
    const materialBall=material.getByRole("region",{name:"Synthetic Ball",exact:true});
    await materialBall.getByLabel("Rückgabedatum").fill("2027-06-30");
    await materialBall.getByRole("button",{name:"Aus Lager buchen"}).click();
    await material.getByText("Lagerausgabe gespeichert.").waitFor();
    const [issueActor]=await db.$queryRaw<{actor:string}[]>`SELECT actor FROM "ClubOperation" WHERE tenant=${tenantId} AND kind=\'stock\' AND id=\'cart-ball\' ORDER BY revision DESC LIMIT 1`;
    assert.equal(issueActor.actor,materialId);
    await admin.goto(base+path+"?sicht=teambedarf");
    await admin.getByRole("region",{name:"Synthetic Ball",exact:true}).getByText("4 beantragt · 2 ausgegeben · 2 offen").waitFor();
    await staleBall.getByRole("button",{name:"Aus Lager buchen"}).click();
    await stale.getByRole("alert").getByText(/Zuständigkeit geändert/).waitFor();
    assert.equal((await read()).length,2);
    const [stock]=await db.$queryRaw<{revision:number;body:Inventory}[]>`SELECT revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='stock' AND id='cart-ball' ORDER BY revision DESC LIMIT 1`;
    assert.equal(stock.revision,2);assert.equal(stock.body.stock.loans["team:cart-team-one"],2);
    assert.equal(stock.body.lots?.[0].custody?.teamSeasonId,"cart-team-one-season");assert.equal(stock.body.lots?.[0].custody?.personId,"cart-fixture-person");
    const after=await read();assert.equal(after[1].body.cartState,"reviewed");
    assert.equal((after[1].body.lines as {issued?:number}[])[0].issued,2);
    await handoffs.getByRole("link",{name:/Fehlmenge prüfen/}).click();
    const ballAfter=admin.getByRole("region",{name:"Synthetic Ball",exact:true});
    await ballAfter.getByText("Nächster Schritt: Fehlmenge prüfen",{exact:true}).waitFor();
    await materialBall.getByRole("button",{name:"Fehlmenge für Planung prüfen"}).click();
    await material.getByText("Fehlmenge für die Lieferantenplanung geprüft.").waitFor();
    const [shortageActor]=await db.$queryRaw<{actor:string}[]>`SELECT actor FROM "ClubOperation" WHERE tenant=${tenantId} AND kind=\'request\' AND id=${rows[0].id} ORDER BY revision DESC LIMIT 1`;
    assert.equal(shortageActor.actor,materialId);
    await admin.goto(base+path+"?sicht=teambedarf");
    await handoffs.getByRole("link",{name:/Geprüfte Fehlmenge/}).click();
    await admin.getByRole("region",{name:"Synthetic Ball",exact:true}).getByText("Nächster Schritt: Geprüfte Fehlmenge",{exact:true}).waitFor();
    for(const width of [1440,390]){await fit(admin,width);await admin.screenshot({path:".tmp/procurement-handoff-auth/planning-filter-"+width+".png",fullPage:true});}
    await handoffs.getByRole("link",{name:/Alle Positionen/}).click();
    const reviewedRows=await read();assert.equal(reviewedRows.length,3);
    assert.equal((reviewedRows[2].body.lines as {reviewedShortage?:number}[])[0].reviewedShortage,2);
    const ledgerAfter=await db.$queryRaw<unknown[]>`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='stock' ORDER BY id,revision`;
    assert.equal(ledgerAfter.length,(stockBefore as unknown[]).length+1);
    // Create a second current trainer and a separate reviewed shortage on the
    // same article, so two independent carts compete for a single receipt.
    const otherTrainer="receipt-fixture-other-trainer",otherEmail="receipt-other@example.test";
    await db.user.create({data:{id:otherTrainer,email:otherEmail,firstName:"Other",lastName:"Trainer",passwordHash:await hashPassword(password!),tenantId}});
    await db.tenantMembership.create({data:{tenantId,userId:otherTrainer,isActive:true}});
    await db.userRole.create({data:{tenantId,userId:otherTrainer,roleId:role.id}});
    await db.person.create({data:{id:"receipt-other-person",tenantId,userId:otherTrainer,firstName:"Other",lastName:"Trainer",isActive:true}});
    await db.trainerTeamMember.create({data:{teamSeasonId:"cart-team-other-season",personId:"receipt-other-person",status:"ACTIVE"}});
    const otherPage=await browser.newPage({viewport:{width:1440,height:900}});
    await otherPage.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(otherPage,otherEmail);await otherPage.goto(base+"/dashboard/teams/cart-team-other/material");
    await otherPage.getByLabel("Menge Synthetic Ball",{exact:true}).fill("2");
    await otherPage.getByRole("button",{name:"Materialbedarf einreichen"}).click();
    await otherPage.getByRole("region",{name:"Eingereichter Materialbedarf"}).waitFor();
    await admin.goto(base+path+"?sicht=teambedarf");
    const otherCard=admin.locator("article").filter({has:admin.getByRole("heading",{name:"Synthetic Other Team · Synthetic Cart Season",exact:true})});
    await otherCard.getByRole("region",{name:"Synthetic Ball",exact:true}).getByRole("button",{name:"Fehlmenge für Planung prüfen"}).click();
    await admin.getByText("Fehlmenge für die Lieferantenplanung geprüft.").waitFor();
    await material.goto(base+path+"?sicht=lieferanten&quelle=geprueft");
    assert.equal(await material.getByRole("region",{name:"Geprüfte Lieferantenvorschau"}).count(),0);
    await material.goto(base+path+"?sicht=teambedarf&belege=1");
    assert.equal(await material.getByRole("navigation",{name:"Rechnungsreferenzstatus"}).count(),0);
    await admin.getByRole("link",{name:"Geprüfte Team-Fehlmengen planen",exact:true}).click();
    const supplierOne=admin.getByLabel("Lieferant Synthetic Ball Synthetic Cart Team Synthetic Cart Season",{exact:true});
    const supplierOther=admin.getByLabel("Lieferant Synthetic Ball Synthetic Other Team Synthetic Cart Season",{exact:true});
    await supplierOne.selectOption("cart-supplier");
    // The second row is controlled by the same article-level supplier choice.
    // A lost pre-hydration event cannot silently pass this real UI assertion.
    assert.equal(await supplierOther.inputValue(),"cart-supplier","Supplier selection was not retained across the article rows");
    await admin.getByLabel("Menge Synthetic Ball Synthetic Cart Team Synthetic Cart Season",{exact:true}).fill("2");
    await admin.getByLabel("Menge Synthetic Ball Synthetic Other Team Synthetic Cart Season",{exact:true}).fill("2");
    await admin.getByText("2 ausgewählt",{exact:true}).waitFor();
    const draftReview=admin.getByRole("button",{name:"Entwurf prüfen"});
    assert(await draftReview.isEnabled(),"Valid two-cart supplier draft is not reviewable");
    await draftReview.click();
    await admin.getByRole("region",{name:"Geprüfte Lieferantenvorschau"}).getByRole("region",{name:"Artikelvorschau"}).getByText("4",{exact:true}).waitFor();
    await admin.goto(base+path+"?item=cart-ball#bestand-aendern");
    const movement=admin.locator("#bestand-aendern");
    await movement.getByLabel("Bewegung").selectOption("receive");
    await movement.getByLabel("Menge",{exact:true}).fill("1");
    await movement.getByRole("button",{name:"Buchen",exact:true}).click();
    await admin.waitForURL('**?item=cart-ball#inventory');
    const receiptRows=await db.$queryRaw<{revision:number;body:Inventory;action:string}[]>`SELECT revision,body,action FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='stock' AND id='cart-ball' ORDER BY revision DESC LIMIT 1`;
    assert.equal(receiptRows[0].revision,3);assert.equal(receiptRows[0].action,"Zugang · 1");assert.equal(receiptRows[0].body.stock.total,3);
    await admin.goto(base+path+"?sicht=teambedarf");
    const firstCard=admin.locator("article").filter({has:admin.getByRole("heading",{name:"Synthetic Cart Team · Synthetic Cart Season",exact:true})});
    const firstLink=await firstCard.getByRole("region",{name:"Synthetic Ball",exact:true}).getByRole("link",{name:"Wareneingang zuordnen"}).getAttribute("href");
    const otherLink=await otherCard.getByRole("region",{name:"Synthetic Ball",exact:true}).getByRole("link",{name:"Wareneingang zuordnen"}).getAttribute("href");
    assert(firstLink&&otherLink&&firstLink!==otherLink);
    // A signed-in trainer cannot access another cart’s manager receipt workflow.
    await otherPage.goto(base+firstLink);
    assert.equal(await otherPage.getByRole("button",{name:"Wareneingang zuordnen",exact:true}).count(),0);
    assert.equal(await otherPage.getByText("1 gebucht · 0 bereits zugeordnet · maximal 1 für diesen Bedarf",{exact:true}).count(),0);
    await admin.goto(base+firstLink);await admin.getByText("1 gebucht · 0 bereits zugeordnet · maximal 1 für diesen Bedarf",{exact:true}).waitFor();
    const another=await browser.newPage({viewport:{width:1440,height:900}});
    await another.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(another,email);await another.goto(base+otherLink);
    await another.getByText("1 gebucht · 0 bereits zugeordnet · maximal 1 für diesen Bedarf",{exact:true}).waitFor();
    const physicalBefore=await db.$queryRaw`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='stock' ORDER BY id,revision`;
    for(const width of [1440,390]){await fit(admin,width);await admin.screenshot({path:".tmp/procurement-handoff-auth/receipt-"+width+".png",fullPage:true});}
    await Promise.all([admin,another].map(p=>p.getByRole("button",{name:"Wareneingang zuordnen",exact:true}).click()));
    await Promise.all([admin,another].map(p=>p.getByText(/Wareneingang zugeordnet\.|Wareneingang geändert|Zuordnung nicht gespeichert/).first().waitFor()));
    const feedback=await Promise.all([admin,another].map(async p=>({success:await p.getByText("Wareneingang zugeordnet.",{exact:true}).count(),stale:await p.getByText(/Wareneingang geändert|Zuordnung nicht gespeichert/).count()})));
    assert.equal(feedback.reduce((n,x)=>n+x.success,0),1,"Exactly one manager sees successful attribution");
    assert.equal(feedback.reduce((n,x)=>n+x.stale,0),1,"The conflicting manager sees a stale message, not a server error");
    const currentRows=await db.$queryRaw<{id:string;revision:number;body:{teamId:string;lines:{id:string;receiptLinks?:{stockRevision:number;reviewStockRevision:number;quantity:number}[]}[]}}[]>`SELECT DISTINCT ON(id) id,revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='request' AND body->>'type'='team-material-cart-v1' ORDER BY id,revision DESC`;
    const winners=currentRows.filter(c=>c.body.lines.some(l=>l.receiptLinks?.some(r=>r.stockRevision===3)));assert.equal(winners.length,1,"Only one cart may claim the single physical receipt");
    const winner=winners[0],links=winner.body.lines.find(l=>l.id==="cart-ball")?.receiptLinks;
    assert.deepEqual(links,[{stockRevision:3,reviewStockRevision:2,quantity:1}]);
    assert.deepEqual(await db.$queryRaw`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='stock' ORDER BY id,revision`,physicalBefore);
    await admin.goto(base+path+"?sicht=teambedarf");
    const teamName=winner.body.teamId==="cart-team-one"?"Synthetic Cart Team · Synthetic Cart Season":"Synthetic Other Team · Synthetic Cart Season";
    const card=admin.locator("article").filter({has:admin.getByRole("heading",{name:teamName,exact:true})});
    const ballHandoff=card.getByRole("region",{name:"Synthetic Ball",exact:true});
    await ballHandoff.getByText("1 physische Zugänge insgesamt zugeordnet (keine Reservierung)",{exact:true}).waitFor();
    await ballHandoff.getByText("Nächster Schritt: Lagerausgabe",{exact:true}).waitFor();
    await ballHandoff.getByLabel("Rückgabedatum").fill("2027-06-30");
    await ballHandoff.getByRole("button",{name:"Aus Lager buchen"}).click();
    await admin.getByText("Lagerausgabe gespeichert.",{exact:true}).waitFor();
    const [handed]=await db.$queryRaw<{body:{lines:{id:string;receiptLinks?:unknown[]}[]}}[]>`SELECT body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='request' AND id=${winner.id} ORDER BY revision DESC LIMIT 1`;
    assert.deepEqual(handed.body.lines.find(l=>l.id==="cart-ball")?.receiptLinks,links);
    const [stockAfter]=await db.$queryRaw<{revision:number;body:Inventory}[]>`SELECT revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='stock' AND id='cart-ball' ORDER BY revision DESC LIMIT 1`;
    assert.equal(stockAfter.revision,4);assert.equal(stockAfter.body.stock.total,3);assert.equal(stockAfter.body.stock.loans["team:"+winner.body.teamId],winner.body.teamId==="cart-team-one"?3:1);
    // Documentary link to the actual canonical bill, after partial handoff.
    const billBase={tenantId,partyId:"cart-supplier",supplierName:"Synthetic Cart Supplier",title:"Synthetic delivery",issuedOn:"2026-12-30",dueOn:"2027-01-30",amountMinor:15000,currency:"CHF",evidence:"Synthetic original",createdBy:trainerId};
    const approvedAt=new Date("2026-12-30T12:00:00Z");
    await db.clubSupplierBill.create({data:{...billBase,id:"receipt-approved",number:"BILL-APPROVED",normalized:"bill-approved",status:"APPROVED",approvedBy:adminActor.id,approvedAt}});
    await db.clubSupplierBill.create({data:{...billBase,id:"receipt-pending",number:"BILL-PENDING",normalized:"bill-pending",status:"PENDING"}});
    await db.clubSupplierBill.create({data:{...billBase,id:"receipt-stale",number:"BILL-STALE",normalized:"bill-stale",status:"APPROVED",approvedBy:adminActor.id,approvedAt}});
    const otherTenant="receipt-other-tenant";
    await db.tenant.create({data:{id:otherTenant,key:otherTenant,name:"Synthetic Foreign Club"}});
    await db.clubFinanceParty.create({data:{tenantId:otherTenant,id:"foreign-supplier",identity:"foreign-supplier",name:"Private Foreign Supplier",email:"foreign@example.test",address:{street:"Synthetic foreign address"},customer:false,supplier:true,archived:false,updatedBy:adminActor.id}});
    await db.clubSupplierBill.create({data:{...billBase,tenantId:otherTenant,partyId:"foreign-supplier",supplierName:"Private Foreign Supplier",id:"receipt-foreign",number:"BILL-FOREIGN",normalized:"bill-foreign",status:"APPROVED",approvedBy:adminActor.id,approvedAt}});
    const register=path+"?sicht=teambedarf&belege=1",selected=register+"&"+new URLSearchParams({belegCart:winner.id,belegArtikel:"cart-ball",belegZugang:"3"});
    await admin.goto(base+register);
    const receiptQueue=admin.getByRole("navigation",{name:"Rechnungsreferenzstatus"});
    await receiptQueue.getByRole("link",{name:/Rechnungsreferenz fehlt/}).click();
    await admin.getByRole("link",{name:"Rechnung zuordnen",exact:true}).first().waitFor();
    await receiptQueue.getByRole("link",{name:/Rechnung verknüpft/}).click();
    await admin.getByText("Keine Zuordnungen für diesen Filter.",{exact:true}).waitFor();
    await receiptQueue.getByRole("link",{name:/Alle Zuordnungen/}).click();
    await admin.getByRole("heading",{name:"Wareneingang und Rechnungsbelege"}).waitFor();
    await admin.getByRole("link",{name:"Rechnung zuordnen",exact:true}).click();
    await admin.getByRole("region",{name:"Ausgewählter Wareneingang"}).waitFor();
    const option=admin.getByLabel("Freigegebene Lieferantenrechnung");
    assert.equal(await option.locator("option").filter({hasText:"BILL-PENDING"}).count(),0);
    assert.equal(await option.locator("option").filter({hasText:"BILL-FOREIGN"}).count(),0);
    const foreignKey="receipt-foreign|APPROVED|"+approvedAt.toISOString();
    await option.evaluate((el,value)=>{const forged=document.createElement("option");forged.value=value;forged.textContent="Synthetic forged selection";el.append(forged);},foreignKey);
    await option.selectOption(foreignKey);
    await admin.getByLabel("Geprüfte Lieferscheinreferenz").fill("LS-FOREIGN");
    await admin.getByRole("button",{name:"Rechnung als Beleg verknüpfen"}).click();
    await admin.getByRole("alert").getByText(/Rechnung oder Wareneingang geändert|Referenz nicht gespeichert/).waitFor();
    await admin.goto(base+selected);
    await option.selectOption({label:"BILL-STALE · Synthetic Cart Supplier · 2026-12-30 · Freigegeben"});
    await admin.getByLabel("Geprüfte Lieferscheinreferenz").fill("LS-STALE");
    await db.clubSupplierBill.update({where:{tenantId_id:{tenantId,id:"receipt-stale"}},data:{status:"VOID",closedAt:new Date(),closedBy:adminActor.id}});
    await admin.getByRole("button",{name:"Rechnung als Beleg verknüpfen"}).click();
    await admin.getByRole("alert").getByText(/Rechnung oder Wareneingang geändert|Referenz nicht gespeichert/).waitFor();
    const references=()=>db.$queryRaw<{body:Record<string,unknown>;revision:number}[]>`SELECT body,revision FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='request' AND body->>'type'='team-material-receipt-bill-v1'`;
    assert.equal((await references()).length,0);
    const ledger=async()=>({bills:await db.clubSupplierBill.findMany({where:{tenantId},orderBy:{id:"asc"}}),stock:await db.$queryRaw`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='stock' ORDER BY id,revision`,carts:await read(),commitments:await db.financeCommitment.count({where:{tenantId}}),actuals:await db.financeActualEntry.count({where:{tenantId}})});
    const before=await ledger();
    const financeView=await db.permission.findUniqueOrThrow({where:{key:"finance.view"},select:{id:true}});
    const override={tenantId,userId:adminActor.id,permissionId:financeView.id};
    await admin.goto(base+selected);
    await admin.getByLabel("Freigegebene Lieferantenrechnung").selectOption({label:"BILL-APPROVED · Synthetic Cart Supplier · 2026-12-30 · Freigegeben"});
    await admin.getByLabel("Geprüfte Lieferscheinreferenz").fill("LS-DENIED");
    await db.userPermissionOverride.upsert({where:{tenantId_userId_permissionId:override},create:{...override,effect:"DENY"},update:{effect:"DENY"}});
    await Promise.all([admin.waitForResponse(r=>r.request().method()==="POST"&&r.url().startsWith(base+path)),admin.getByRole("button",{name:"Rechnung als Beleg verknüpfen"}).click()]);
    assert.equal((await references()).length,0,"Fresh Finance DENY rejects a previously rendered action");
    await db.userPermissionOverride.delete({where:{tenantId_userId_permissionId:override}});
    await Promise.all([admin,another].map(p=>p.goto(base+selected)));
    for(const p of [admin,another]){
      await p.getByLabel("Freigegebene Lieferantenrechnung").selectOption({label:"BILL-APPROVED · Synthetic Cart Supplier · 2026-12-30 · Freigegeben"});
      await p.getByLabel("Geprüfte Lieferscheinreferenz").fill("LS-APPROVED");
    }
    for(const width of [1440,390]){await fit(admin,width);await admin.screenshot({path:".tmp/procurement-handoff-auth/link-"+width+".png",fullPage:true});}
    await Promise.all([admin,another].map(p=>p.getByRole("button",{name:"Rechnung als Beleg verknüpfen"}).click()));
    await Promise.all([admin,another].map(p=>p.getByText(/Rechnungsreferenz gespeichert\.|Rechnung oder Wareneingang geändert|Referenz nicht gespeichert/).first().waitFor()));
    const counts=await Promise.all([admin,another].map(p=>p.getByText("Rechnungsreferenz gespeichert.",{exact:true}).count()));
    assert.equal(counts.reduce((a,b)=>a+b,0),1);
    const evidence=await references();assert.equal(evidence.length,1);assert.equal(evidence[0].revision,1);
    assert.deepEqual(evidence[0].body,{cartId:winner.id,articleId:"cart-ball",stockRevision:3,type:"team-material-receipt-bill-v1",billId:"receipt-approved",approvedAt:approvedAt.toISOString(),statusAtMatch:"APPROVED",deliveryReference:"LS-APPROVED"});
    assert.deepEqual(await ledger(),before,"Receipt reference changes no canonical finance, cart or stock data");
    await admin.goto(base+selected);await admin.getByText("Lieferreferenz: LS-APPROVED",{exact:true}).waitFor();
    await receiptQueue.getByRole("link",{name:/Rechnung verknüpft/}).click();
    await admin.getByRole("link",{name:"Beleg anzeigen",exact:true}).waitFor();
    await admin.getByLabel("Zuordnung suchen").fill("BILL-APPROVED");
    await admin.getByRole("button",{name:"Suchen",exact:true}).click();
    await admin.getByRole("link",{name:"Beleg anzeigen",exact:true}).waitFor();
    await admin.goto(base+selected);
    await admin.getByText("Lieferreferenz: LS-APPROVED",{exact:true}).waitFor();
    for(const width of [1440,390]){await fit(admin,width);await admin.screenshot({path:".tmp/procurement-handoff-auth/saved-"+width+".png",fullPage:true});}
    await page.goto(base+selected);assert.equal(await page.getByText("BILL-APPROVED",{exact:false}).count(),0);
    await page.goto(base+teamPath);assert.equal(await page.getByText("LS-APPROVED",{exact:false}).count(),0);
    await db.userPermissionOverride.upsert({where:{tenantId_userId_permissionId:{tenantId,userId:adminActor.id,permissionId:financeView.id}},create:{tenantId,userId:adminActor.id,permissionId:financeView.id,effect:"DENY"},update:{effect:"DENY"}});
    await admin.goto(base+selected);assert.equal(await admin.getByText("LS-APPROVED",{exact:false}).count(),0);
    await admin.goto(base+path+"?sicht=teambedarf");
    await handoffs.waitFor();
    assert.equal(await admin.getByRole("link",{name:"Geprüfte Team-Fehlmengen planen",exact:true}).count(),0);
    assert.equal(await admin.getByRole("link",{name:"Wareneingang und Rechnungsbelege",exact:true}).count(),0);
    await page.goto(base+path+"?sicht=teambedarf");
    assert.equal(await page.getByRole("navigation",{name:"Nächster Arbeitsschritt"}).count(),0);
    await db.userPermissionOverride.delete({where:{tenantId_userId_permissionId:{tenantId,userId:adminActor.id,permissionId:financeView.id}}});
    // Exact live canonical commitments: only this disposable fixture gets the
    // existing source view permission; no application permission is granted.
    const commitmentView=await db.permission.upsert({where:{key:"finance.commitment.view"},create:{key:"finance.commitment.view",name:"Finanzverpflichtungen anzeigen",module:"FINANCE",scope:"TENANT"},update:{},select:{id:true}});
    await db.rolePermission.createMany({data:[{roleId:ids.clubAdminRoleId,permissionId:commitmentView.id}],skipDuplicates:true});
    const year=await db.financeYear.findFirst({where:{tenantId}})??await db.financeYear.create({data:{tenantId,id:"receipt-variance-year",name:"Synthetic Variance Year",startDate:new Date("2026-01-01"),endDate:new Date("2026-12-31"),status:"ACTIVE"}});
    const foreignYear=await db.financeYear.create({data:{tenantId:otherTenant,id:"foreign-variance-year",name:"Synthetic Foreign Year",startDate:new Date("2026-01-01"),endDate:new Date("2026-12-31"),status:"ACTIVE"}});
    for(const [id,title,amountMinor,currency,lifecycleStatus] of [
      ["variance-over","Synthetic obligation over",12000,"CHF","ACTIVE"],
      ["variance-match","Synthetic obligation match",15000,"CHF","ACTIVE"],
      ["variance-below","Synthetic obligation below",18000,"CHF","FULFILLED"],
      ["variance-eur","Synthetic obligation EUR",15000,"EUR","ACTIVE"],
      ["variance-draft","Synthetic hidden draft",10000,"CHF","DRAFT"],
      ["variance-cancelled","Synthetic hidden cancelled",10000,"CHF","CANCELLED"],
    ] as const)await db.financeCommitment.create({data:{id,tenantId,financeYearId:year.id,economicObligationKey:generateFinanceEconomicObligationKey(tenantId),title,partyName:"Synthetic Cart Supplier",amountMinor,currency,lifecycleStatus,approvalStatus:"NOT_REQUIRED",commitmentDate:new Date("2026-12-01")}});
    await db.financeCommitment.create({data:{id:"variance-foreign",tenantId:otherTenant,financeYearId:foreignYear.id,economicObligationKey:generateFinanceEconomicObligationKey(otherTenant),title:"Private Foreign Obligation",partyName:"Private Foreign Supplier",amountMinor:12000,currency:"CHF",lifecycleStatus:"ACTIVE",approvalStatus:"NOT_REQUIRED",commitmentDate:new Date("2026-12-01")}});
    const fullLedger=async()=>({ledger:await ledger(),obligations:await db.financeCommitment.findMany({where:{tenantId},orderBy:{id:"asc"}}),economicEvidence:await db.financeEconomicEvidenceLink.findMany({where:{tenantId},orderBy:{id:"asc"} }),receiptReferences:await references()});
    const varianceBefore=await fullLedger();
    await admin.goto(base+selected);
    await admin.getByRole("link",{name:"Mit Finanzverpflichtung vergleichen"}).click();
    await admin.getByRole("heading",{name:"Rechnung und Finanzverpflichtung vergleichen"}).waitFor();
    const compare=selected+"&vergleich=1";
    assert.equal(await admin.getByText("Synthetic hidden draft",{exact:true}).count(),0);
    assert.equal(await admin.getByText("Synthetic hidden cancelled",{exact:true}).count(),0);
    assert.equal(await admin.getByText("Private Foreign Obligation",{exact:true}).count(),0);
    for(const [title,expected] of [["Synthetic obligation over","Rechnung liegt über der Verpflichtung"],["Synthetic obligation match","Nominalbeträge stimmen überein"],["Synthetic obligation below","Rechnung liegt unter der Verpflichtung"]] as const){
      await admin.locator("article").filter({hasText:title}).getByRole("link",{name:"Vergleichen",exact:true}).click();
      await admin.getByRole("region",{name:"Nominalbetragsvergleich"}).getByText(expected,{exact:true}).waitFor();
    }
    await admin.locator("article").filter({hasText:"Synthetic obligation EUR"}).getByRole("link",{name:"Vergleichen",exact:true}).click();
    await admin.getByText("Währungsabweichung: CHF / EUR. Keine Umrechnung oder Differenzberechnung.",{exact:true}).waitFor();
    await admin.goto(base+compare+"&verpflichtung=variance-over");
    const delta=admin.getByRole("region",{name:"Nominalbetragsvergleich"});
    await delta.getByText("Rechnung liegt über der Verpflichtung",{exact:true}).waitFor();
    assert.match(await delta.innerText(),/30[.,]00/);
    for(const width of [1440,390]){await fit(admin,width);await admin.screenshot({path:".tmp/procurement-handoff-auth/variance-"+width+".png",fullPage:true});}
    await admin.goto(base+compare+"&verpflichtung=variance-foreign");
    await admin.getByText("Aktive oder erfüllte Verpflichtung nicht verfügbar.",{exact:true}).waitFor();
    assert.equal(await admin.getByText("Private Foreign Obligation",{exact:true}).count(),0);
    await page.goto(base+compare+"&verpflichtung=variance-over");
    assert.equal(await page.getByText("Synthetic obligation over",{exact:true}).count(),0);
    const commitmentOverride={tenantId,userId:adminActor.id,permissionId:commitmentView.id};
    await db.userPermissionOverride.upsert({where:{tenantId_userId_permissionId:commitmentOverride},create:{...commitmentOverride,effect:"DENY"},update:{effect:"DENY"}});
    await admin.goto(base+compare+"&verpflichtung=variance-over");
    assert.equal(await admin.getByText("Synthetic obligation over",{exact:true}).count(),0);
    await db.userPermissionOverride.delete({where:{tenantId_userId_permissionId:commitmentOverride}});
    assert.deepEqual(await fullLedger(),varianceBefore,"Comparison does not create or change any financial, stock, cart or evidence record");
    await db.financeCommitment.update({where:{id:"variance-over"},data:{amountMinor:15000}});
    await admin.goto(base+compare+"&verpflichtung=variance-over");
    await admin.getByText("Nominalbeträge stimmen überein",{exact:true}).waitFor();
    const afterCurrentChange=await fullLedger();
    await admin.goto(base+compare+"&verpflichtung=variance-over");
    assert.deepEqual(await fullLedger(),afterCurrentChange);
    await db.clubSupplierBill.update({where:{tenantId_id:{tenantId,id:"receipt-approved"}},data:{status:"VOID",closedAt:new Date(),closedBy:adminActor.id}});
    await admin.goto(base+selected);await admin.getByText("Die ursprüngliche Freigabe ist nicht mehr bestätigt. Referenz bleibt als Historie erhalten.").waitFor();
    assert.deepEqual(await references(),evidence);
    await receiptQueue.getByRole("link",{name:/Rechnungsreferenz prüfen/}).click();
    await admin.getByRole("link",{name:"Beleg anzeigen",exact:true}).waitFor();
    await receiptQueue.getByRole("link",{name:/Rechnung verknüpft/}).click();
    await admin.getByText("Keine Zuordnungen für diesen Filter.",{exact:true}).waitFor();
    await admin.goto(base+compare+"&verpflichtung=variance-over");
    await admin.getByText("Freigegebener Rechnungsbeleg oder Wareneingangszuordnung nicht verfügbar.",{exact:true}).waitFor();
    // Realistic 28-team queue pagination using distinct canonical TeamSeasons
    // and checked cart builder; all fixture-only, after financial invariants.
    const pageTeams=Array.from({length:28},(_,i)=>"handoff-page-team-"+String(i+1).padStart(2,"0"));
    await db.team.createMany({data:pageTeams.map((id,i)=>({id,tenantId,slug:id,name:"Synthetic Pagination Team "+String(i+1).padStart(2,"0"),category:"JUNIOREN" as const,isActive:true}))});
    await db.teamSeason.createMany({data:pageTeams.map(id=>({id:id+"-season",teamId:id,seasonId:"cart-fixture-season",displayName:"Synthetic Cart Season",status:"ACTIVE" as const}))});
    await db.trainerTeamMember.createMany({data:pageTeams.map(id=>({teamSeasonId:id+"-season",personId:"cart-fixture-person",status:"ACTIVE" as const}))});
    const pageStock:Inventory={title:"Synthetic Page Article",category:"Training",location:"Synthetic store",note:"",minimum:0,archived:false,detail:"",stock:{total:100,repair:0,loans:{}},kitTargets:pageTeams.map(id=>({teamSeasonId:id+"-season",minimum:1,target:1}))};
    const pageArticle="handoff-page-article";
    await db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${tenantId},${pageArticle},'stock',1,${JSON.stringify(pageStock)}::jsonb,${trainerId},'Synthetic pagination stock')`;
    for(const teamId of pageTeams){
      const teamSeasonId=teamId+"-season";
      const lines=cartLines(cartCatalogue([{id:pageArticle,revision:1,body:pageStock}],teamId,teamSeasonId),[{id:pageArticle,revision:1,quantity:1}]);
      const cart:TeamOrderCart={type:"team-material-cart-v1",orderOwner:trainerId,teamId,teamSeasonId,cartState:"submitted",lines};
      await db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${tenantId},${"cart-"+randomUUID()},'request',1,${JSON.stringify(cart)}::jsonb,${trainerId},'Synthetic pagination cart')`;
    }
    await admin.goto(base+path+"?sicht=teambedarf&bedarfSuche=Synthetic%20Pagination%20Team");
    const pageNav=admin.getByRole("navigation",{name:"Teambedarf Seiten"});
    await pageNav.getByText("Seite 1 von 2 · 28 Positionen",{exact:true}).waitFor();
    assert.equal(await admin.getByRole("region",{name:"Synthetic Page Article",exact:true}).count(),25);
    await pageNav.getByRole("link",{name:"Weiter",exact:true}).click();
    await pageNav.getByText("Seite 2 von 2 · 28 Positionen",{exact:true}).waitFor();
    assert.equal(await admin.getByRole("region",{name:"Synthetic Page Article",exact:true}).count(),3);
    for(const width of [1440,390]){await fit(admin,width);await admin.screenshot({path:".tmp/procurement-handoff-auth/paging-"+width+".png",fullPage:true});}
    await pageNav.getByRole("link",{name:"Zurück",exact:true}).click();
    await pageNav.getByText("Seite 1 von 2 · 28 Positionen",{exact:true}).waitFor();
    console.log("PASS signed-in independent material operator and finance reviewer, role-based procurement handoff filters and 28-team paging, stock/shortage/planning transitions, empty state, authorized financial links, trainer/material-only denial; canonical nominal variance comparison: above/below/equal, currency mismatch, fresh change, inactive/foreign/denied excluded, void receipt fail closed, financial and evidence ledgers unchanged, desktop/mobile; documentary approved supplier bill reference: physical evidence retained, stale void and pending denied, concurrent duplicate rejected, finance/stock/cart untouched, trainer and explicit finance deny isolated, void history retained, desktop/mobile.");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end();});
