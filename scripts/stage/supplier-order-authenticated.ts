// Exact-candidate, signed-in browser verification. No operational DB or credentials.
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { PrismaClient, type Prisma } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { chromium, type Page, type Locator } from "playwright";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import type { Inventory } from "@/lib/club-operations/inventory";
import {hashPassword} from "@/lib/auth/password";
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
const reviewWidths=[1280,1440,1920,360,430,390] as const;
async function fit(page:Page,width:number){
  await page.setViewportSize({width,height:900});
  await page.evaluate(async()=>{await document.fonts.ready;await new Promise<void>(done=>requestAnimationFrame(()=>done()));});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"Horizontal overflow at "+width);
}

// Log bounded screenshots of synthetic, loopback-only fixtures for visual review when
// the binary CI artifact cannot be downloaded. Retain the original full PNG artifacts.
async function visualEvidence(page:Page, name:string, detail:Locator){
  assert.equal(new URL(page.url()).origin,base);
  // Focused locator capture avoids an in-flight smooth scroll on narrow screens.
  let jpeg=await detail.screenshot({type:"jpeg",quality:50,animations:"disabled"});
  if(jpeg.length>140000)jpeg=await detail.screenshot({type:"jpeg",quality:30,animations:"disabled"});
  assert(jpeg.length<=180000,"Synthetic visual evidence exceeds limit");
  const chunks=jpeg.toString("base64").match(/.{1,12000}/g)??[];
  for(const [index,chunk] of chunks.entries())console.log("SCE_ORDER_VISUAL "+name+" "+(index+1)+"/"+chunks.length+" "+chunk);
}

// Viewport evidence for the actual manager queue and reviewed supplier draft target.
// Only capture the exact synthetic admin, verified disposable tenant and route.
async function viewportEvidence(page:Page,name:string){
  const url=new URL(page.url());
  assert.equal(url.origin,base);assert.equal(url.pathname,path);
  const session=await page.request.get(base+"/api/auth/session");assert(session.ok());
  const {user}=await session.json();assert.equal(user?.email,email);assert.equal(user?.activeTenantId,tenantId);
  await page.evaluate(()=>window.scrollTo({top:0,behavior:"instant"}));
  let jpeg=await page.screenshot({type:"jpeg",quality:60,animations:"disabled"});
  if(jpeg.length>140000)jpeg=await page.screenshot({type:"jpeg",quality:40,animations:"disabled"});
  assert(jpeg.length<=180000,"Bounded synthetic viewport image");
  const chunks=jpeg.toString("base64").match(/.{1,12000}/g)??[];
  for(const [index,chunk] of chunks.entries())console.log("SCE_ORDER_VISUAL "+name+" "+(index+1)+"/"+chunks.length+" "+chunk);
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
  const finance=await db.permission.findMany({where:{key:{in:["finance.view","finance.admin"]}},select:{id:true}});
  assert.equal(finance.length,2);
  await db.rolePermission.createMany({data:finance.map(p=>({roleId:ids.clubAdminRoleId,permissionId:p.id})),skipDuplicates:true});
  await db.clubFinanceParty.create({data:{tenantId,id:"cart-supplier",identity:"cart-supplier",name:"Synthetic Cart Supplier",email:"private@example.test",address:{street:"Private address"},customer:false,supplier:true,archived:false,updatedBy:adminActor.id}});
  for(const key of ["finance.commitment.view","finance.commitment.manage"]){
    const permission=await db.permission.upsert({where:{key},create:{key,name:key,module:"FINANCE",scope:"TENANT"},update:{},select:{id:true}});
    await db.rolePermission.upsert({where:{roleId_permissionId:{roleId:ids.clubAdminRoleId,permissionId:permission.id}},create:{roleId:ids.clubAdminRoleId,permissionId:permission.id},update:{}});
  }
  const financeYear=await db.financeYear.create({data:{tenantId,name:"Synthetic order year",startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30")}});
  await db.financeCommitment.create({data:{id:"external-cart-commitment",tenantId,financeYearId:financeYear.id,economicObligationKey:"external-cart-obligation",lifecycleStatus:"ACTIVE",approvalStatus:"APPROVED",title:"Synthetic Cart Commitment",amountMinor:10800,currency:"CHF",partyReference:"cart-supplier",commitmentDate:new Date("2026-12-30"),approvalDecidedByUserId:adminActor.id,approvalDecidedAt:new Date("2026-12-30T12:00:00Z")}});
  await db.financeCommitment.createMany({data:Array.from({length:500},(_,index)=>({
    id:"history-commitment-"+index,tenantId,financeYearId:financeYear.id,economicObligationKey:"history-obligation-"+index,
    lifecycleStatus:"ACTIVE" as const,approvalStatus:"APPROVED" as const,title:"Prior fixture "+index,amountMinor:10800,
    currency:"CHF",partyReference:"cart-supplier",commitmentDate:new Date("2026-12-29"),createdAt:new Date("2026-12-29"),
    approvalDecidedByUserId:adminActor.id,approvalDecidedAt:new Date("2026-12-29T12:00:00Z"),
  }))});
  await db.trainerTeamMember.create({data:{teamSeasonId:"cart-team-one-season",personId:"cart-fixture-person",status:"ACTIVE"}});
  for(const [id,title,scope] of [["cart-ball","Synthetic Ball","cart-team-one-season"],["cart-bib","Synthetic Bib","cart-team-one-season"],["cart-private","Synthetic Other Article","cart-team-other-season"]]){
    const body:Inventory={title,category:"Training",location:"Private store",note:"Private note",minimum:0,archived:false,detail:"",stock:{total:2,repair:0,loans:{}},kitTargets:[{teamSeasonId:scope,minimum:1,target:5},...(id==="cart-ball"?[{teamSeasonId:"cart-team-other-season",minimum:1,target:5}]:[])]};
    await db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${tenantId},${id},'stock',1,${JSON.stringify(body)}::jsonb,${trainerId},'Synthetic fixture')`;
  }
  const read=()=>db.$queryRaw<{id:string;revision:number;body:Record<string,unknown>}[]>`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='request' AND body->>'type'='team-material-cart-v1' ORDER BY revision`;
  const stockBefore=await db.$queryRaw`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='stock' ORDER BY id,revision`;
  const teamPath="/dashboard/teams/cart-team-one/material";
  mkdirSync(".tmp/supplier-order-auth",{recursive:true});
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
    for(const width of reviewWidths){await fit(page,width);await page.screenshot({path:".tmp/supplier-order-auth/cart-"+width+".png",fullPage:true});}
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
    for(const width of reviewWidths){await fit(admin,width);await admin.screenshot({path:".tmp/supplier-order-auth/manager-"+width+".png",fullPage:true});if(width===390||width===1440)await viewportEvidence(admin,"manager-viewport-"+width);}
    const stale=await browser.newPage({viewport:{width:1440,height:900}});
    await stale.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(stale,email);await stale.goto(base+path+"?sicht=teambedarf");
    const staleBall=stale.getByRole("region",{name:"Synthetic Ball",exact:true});
    await staleBall.getByLabel("Rückgabedatum").fill("2027-06-30");
    await ball.getByLabel("Rückgabedatum").fill("2027-06-30");
    await ball.getByRole("button",{name:"Aus Lager buchen"}).click();
    await admin.getByText("Lagerausgabe gespeichert.").waitFor();
    await admin.getByRole("region",{name:"Synthetic Ball",exact:true}).getByText("4 beantragt · 2 ausgegeben · 2 offen").waitFor();
    await staleBall.getByRole("button",{name:"Aus Lager buchen"}).click();
    await stale.getByRole("alert").getByText(/Zuständigkeit geändert/).waitFor();
    assert.equal((await read()).length,2);
    const [stock]=await db.$queryRaw<{revision:number;body:Inventory}[]>`SELECT revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='stock' AND id='cart-ball' ORDER BY revision DESC LIMIT 1`;
    assert.equal(stock.revision,2);assert.equal(stock.body.stock.loans["team:cart-team-one"],2);
    assert.equal(stock.body.lots?.[0].custody?.teamSeasonId,"cart-team-one-season");assert.equal(stock.body.lots?.[0].custody?.personId,"cart-fixture-person");
    const after=await read();assert.equal(after[1].body.cartState,"reviewed");
    assert.equal((after[1].body.lines as {issued?:number}[])[0].issued,2);
    const ballAfter=admin.getByRole("region",{name:"Synthetic Ball",exact:true});
    await ballAfter.getByRole("button",{name:"Fehlmenge für Planung prüfen"}).click();
    await admin.getByText("Fehlmenge für die Lieferantenplanung geprüft.").waitFor();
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
    await admin.goto(base+path+"?sicht=lieferanten&quelle=geprueft");
    await admin.getByLabel("Lieferant Synthetic Ball Synthetic Cart Team Synthetic Cart Season",{exact:true}).selectOption("cart-supplier");
    await admin.getByLabel("Menge Synthetic Ball Synthetic Cart Team Synthetic Cart Season",{exact:true}).fill("2");
    await admin.getByLabel("Menge Synthetic Ball Synthetic Other Team Synthetic Cart Season",{exact:true}).fill("2");
    await admin.getByRole("button",{name:"Entwurf prüfen"}).click();
    await admin.getByRole("region",{name:"Geprüfte Lieferantenvorschau"}).getByRole("region",{name:"Artikelvorschau"}).getByText("4",{exact:true}).waitFor();
    const capture=admin.getByRole("region",{name:"Externe Bestellung erfassen"});
    await capture.getByRole("button",{name:"Weitere Verpflichtungen"}).click();
    await capture.getByText("Verpflichtungen · Seite 2",{exact:true}).waitFor();
    assert.equal(await capture.locator('option[value="external-cart-commitment"]').count(),0);
    await capture.getByRole("button",{name:"Vorherige Verpflichtungen"}).click();
    await capture.getByText("Verpflichtungen · Seite 1",{exact:true}).waitFor();
    await capture.getByLabel("Finanzverpflichtung").selectOption("external-cart-commitment");
    await capture.getByLabel("Externe Bestellreferenz").fill("ORDER-001");
    await capture.getByLabel("Synthetic Ball Netto",{exact:true}).fill("100");
    await capture.getByLabel("Synthetic Ball Steuer",{exact:true}).fill("7");
    assert(await capture.getByRole("button",{name:"Externe Bestellung zuordnen"}).isDisabled());
    await capture.getByLabel("Synthetic Ball Steuer",{exact:true}).fill("8");
    await capture.getByRole("switch",{name:"Bereits extern ausgelöste Bestellung und Angebot geprüft"}).click();
    for(const width of reviewWidths){await fit(admin,width);await admin.screenshot({path:".tmp/supplier-order-auth/order-"+width+".png",fullPage:true});if(width===390||width===1440){assert.equal(await capture.getByRole("checkbox").count(),0);await visualEvidence(admin,"order-"+width,capture);await viewportEvidence(admin,"supplier-viewport-"+width);}}
    const orderBefore=await db.$queryRaw`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${tenantId} ORDER BY id,revision`;
    const commitmentBefore=await db.financeCommitment.findUniqueOrThrow({where:{id:"external-cart-commitment"}});
    const managerPerm=await db.permission.findUniqueOrThrow({where:{key:"finance.commitment.manage"}});
    const deny={tenantId,userId:adminActor.id,permissionId:managerPerm.id};
    await db.userPermissionOverride.upsert({where:{tenantId_userId_permissionId:deny},create:{...deny,effect:"DENY"},update:{effect:"DENY"}});
    await capture.getByRole("button",{name:"Externe Bestellung zuordnen"}).click();
    await capture.getByText(/Keine Bestellzuordnung gespeichert/).waitFor();
    assert.equal(await db.materialSupplierOrder.count({where:{tenantId}}),0);
    await db.userPermissionOverride.delete({where:{tenantId_userId_permissionId:deny}});
    await capture.getByRole("switch",{name:"Bereits extern ausgelöste Bestellung und Angebot geprüft"}).click();
    const captureStarted=performance.now();
    await capture.getByRole("button",{name:"Externe Bestellung zuordnen"}).click();
    await admin.getByRole("heading",{name:"ORDER-001",exact:true}).waitFor();
    console.log("SCE_ORDER_TIMING",JSON.stringify({operation:"capture-visible-confirmation",elapsedMs:performance.now()-captureStarted}));
    const captured=await db.materialSupplierOrder.findFirstOrThrow({where:{tenantId}});
    assert.equal(captured.commitmentId,"external-cart-commitment");
    assert.equal(captured.amountMinor,10800);
    assert.deepEqual(await db.financeCommitment.findUniqueOrThrow({where:{id:"external-cart-commitment"}}),commitmentBefore);
    assert.deepEqual(await db.$queryRaw`SELECT id,revision,body FROM "ClubOperation" WHERE tenant=${tenantId} ORDER BY id,revision`,orderBefore);
    await page.goto(base+path+"?sicht=lieferanten&quelle=geprueft");
    assert.equal(await page.getByText("ORDER-001",{exact:true}).count(),0);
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
    for(const width of reviewWidths){await fit(admin,width);await admin.screenshot({path:".tmp/supplier-order-auth/receipt-"+width+".png",fullPage:true});}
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
    for(const width of reviewWidths){await fit(admin,width);await admin.screenshot({path:".tmp/supplier-order-auth/link-"+width+".png",fullPage:true});}
    await Promise.all([admin,another].map(p=>p.getByRole("button",{name:"Rechnung als Beleg verknüpfen"}).click()));
    await Promise.all([admin,another].map(p=>p.getByText(/Rechnungsreferenz gespeichert\.|Rechnung oder Wareneingang geändert|Referenz nicht gespeichert/).first().waitFor()));
    const counts=await Promise.all([admin,another].map(p=>p.getByText("Rechnungsreferenz gespeichert.",{exact:true}).count()));
    assert.equal(counts.reduce((a,b)=>a+b,0),1);
    const evidence=await references();assert.equal(evidence.length,1);assert.equal(evidence[0].revision,1);
    assert.deepEqual(evidence[0].body,{cartId:winner.id,articleId:"cart-ball",stockRevision:3,type:"team-material-receipt-bill-v1",billId:"receipt-approved",approvedAt:approvedAt.toISOString(),statusAtMatch:"APPROVED",deliveryReference:"LS-APPROVED"});
    assert.deepEqual(await ledger(),before,"Receipt reference changes no canonical finance, cart or stock data");
    await admin.goto(base+selected);await admin.getByText("Lieferreferenz: LS-APPROVED",{exact:true}).waitFor();
    for(const width of reviewWidths){await fit(admin,width);await admin.screenshot({path:".tmp/supplier-order-auth/saved-"+width+".png",fullPage:true});}
    await page.goto(base+selected);assert.equal(await page.getByText("BILL-APPROVED",{exact:false}).count(),0);
    await page.goto(base+teamPath);assert.equal(await page.getByText("LS-APPROVED",{exact:false}).count(),0);
    await db.userPermissionOverride.upsert({where:{tenantId_userId_permissionId:{tenantId,userId:adminActor.id,permissionId:financeView.id}},create:{tenantId,userId:adminActor.id,permissionId:financeView.id,effect:"DENY"},update:{effect:"DENY"}});
    await admin.goto(base+selected);assert.equal(await admin.getByText("LS-APPROVED",{exact:false}).count(),0);
    await db.userPermissionOverride.delete({where:{tenantId_userId_permissionId:{tenantId,userId:adminActor.id,permissionId:financeView.id}}});
    await admin.goto(base+path+"?sicht=lieferanten&quelle=geprueft");
    const orderCard=admin.getByRole("article",{name:"Bestellung ORDER-001"});
    await orderCard.getByText("Offen 4",{exact:true}).waitFor();
    await orderCard.getByRole("switch",{name:/Synthetic Ball · 1 Stück · Zugang 3/}).click();
    await orderCard.getByLabel("Lieferscheinreferenz").fill("LS-APPROVED");
    await orderCard.getByRole("switch",{name:"Lieferschein und physische Zuordnung geprüft"}).click();
    const assign=orderCard.getByRole("button",{name:"Wareneingang zur Bestellung zuordnen"});
    assert(await assign.isEnabled());
    await orderCard.getByLabel("Lieferscheinreferenz").fill(" LS-APPROVED");
    assert(await assign.isDisabled());
    await orderCard.getByText("Bitte Leerzeichen am Anfang oder Ende entfernen.",{exact:true}).waitFor();
    await orderCard.getByLabel("Lieferscheinreferenz").fill("LS-APPROVED");
    assert(await assign.isDisabled(),"A corrected reference requires fresh confirmation");
    await orderCard.getByRole("switch",{name:"Lieferschein und physische Zuordnung geprüft"}).click();
    const receiptBefore=await ledger();
    const receiptStarted=performance.now();
    await orderCard.getByRole("button",{name:"Wareneingang zur Bestellung zuordnen"}).click();
    await orderCard.getByText("Offen 3",{exact:true}).waitFor();
    console.log("SCE_ORDER_TIMING",JSON.stringify({operation:"receipt-visible-backorder",elapsedMs:performance.now()-receiptStarted}));
    await orderCard.getByRole("link",{name:"Rechnung BILL-APPROVED"}).waitFor();
    assert.equal(await db.materialSupplierReceiptClaim.count({where:{tenantId,orderId:captured.id}}),1);
    assert.deepEqual(await ledger(),receiptBefore);
    for(const width of reviewWidths){await fit(admin,width);await admin.screenshot({path:".tmp/supplier-order-auth/backorder-"+width+".png",fullPage:true});if(width===390||width===1440){assert.equal(await orderCard.getByRole("checkbox").count(),0);await visualEvidence(admin,"backorder-"+width,orderCard);}}
    await db.clubSupplierBill.update({where:{tenantId_id:{tenantId,id:"receipt-approved"}},data:{status:"VOID",closedAt:new Date(),closedBy:adminActor.id}});
    await admin.goto(base+selected);await admin.getByText("Die ursprüngliche Freigabe ist nicht mehr bestätigt. Referenz bleibt als Historie erhalten.").waitFor();
    assert.deepEqual(await references(),evidence);
    await admin.goto(base+path+"?sicht=lieferanten&quelle=geprueft");
    await admin.getByRole("link",{name:"Rechnungsverknüpfung prüfen"}).waitFor();
    assert.equal(await db.materialSupplierReceiptClaim.count({where:{tenantId,orderId:captured.id}}),1);
    await admin.goto(base+path+"?sicht=lieferanten&quelle=geprueft&bestellseite=2");
    await admin.getByText("Keine Bestellungen auf dieser Seite.",{exact:true}).waitFor();
    await admin.getByRole("navigation",{name:"Bestellseiten"}).getByRole("link",{name:"Zur ersten Seite"}).click();
    await admin.getByRole("link",{name:"Rechnungsverknüpfung prüfen"}).waitFor();
    // Disposable tenant only. Place the original order beyond the former 100-row ceiling.
    const template=JSON.parse(JSON.stringify(captured.body));
    await db.materialSupplierOrder.createMany({data:Array.from({length:100},(_,index)=>{
      const identity={commitmentId:"archive-commitment-"+index,obligationKey:"archive-obligation-"+index,externalOrderReference:"ARCHIVE-"+index};
      return {...captured,...identity,id:"archive-order-"+index,createdAt:new Date(captured.createdAt.getTime()+index+1),
        body:{...template,order:{...template.order,...identity}}};
    })});
    await admin.goto(base+path+"?sicht=lieferanten&quelle=geprueft&bestellseite=10");
    const orderRegion=admin.getByRole("region",{name:"Bestellregister"});
    const pages=admin.getByRole("navigation",{name:"Bestellseiten"});
    await pages.getByRole("link",{name:"Weiter"}).click();
    await orderCard.getByRole("link",{name:"Rechnungsverknüpfung prüfen"}).waitFor();
    assert.equal(await orderRegion.getByRole("article").count(),1);
    assert.equal(await pages.getByRole("link",{name:"Weiter"}).count(),0);
    const pageStarted=performance.now();
    await pages.getByRole("link",{name:"Zurück"}).click();
    await pages.getByText("Seite 10",{exact:true}).waitFor();
    assert.equal(await orderRegion.getByRole("article").count(),10);
    assert.equal(await orderCard.count(),0);
    console.log("SCE_ORDER_TIMING",JSON.stringify({operation:"ten-order-page-visible",elapsedMs:performance.now()-pageStarted}));
    // Actual useful-content timing, not URL-only. Keep the preceding one-shot
    // measurement and every authorization assertion. Repeat both directions at
    // the three required widths; phone uses the existing 4x / Fast 4G lab profile.
    const navigationBudgets: {width:number;direction:string;samples:number[];p75:number}[]=[];
    const coldBudgets: {width:number;raw:{usefulMs:number;lcp:number;cls:number;ttfb:number}[];p75:{usefulMs:number;lcp:number;cls:number;ttfb:number}}[]=[];
    await admin.addInitScript(()=>{
      const lab=window as Window&{orderLcp?:number;orderCls?:number};lab.orderLcp=0;lab.orderCls=0;
      new PerformanceObserver(list=>{const last=list.getEntries().at(-1);if(last)lab.orderLcp=last.startTime;}).observe({type:"largest-contentful-paint",buffered:true});
      new PerformanceObserver(list=>{for(const raw of list.getEntries()){const value=raw as PerformanceEntry&{hadRecentInput?:boolean;value?:number};if(!value.hadRecentInput)lab.orderCls=(lab.orderCls??0)+(value.value??0);}}).observe({type:"layout-shift",buffered:true});
    });
    const cdp=await admin.context().newCDPSession(admin);
    try {
      for(const width of [1440,390,3440]){
        await fit(admin,width);
        const constrained=width===390;
        await cdp.send("Emulation.setCPUThrottlingRate",{rate:constrained?4:1});
        await cdp.send("Network.emulateNetworkConditions",{
          offline:false,latency:constrained?150:0,
          downloadThroughput:constrained?1600000/8:-1,uploadThroughput:constrained?750000/8:-1,
        });
        const cold:{usefulMs:number;lcp:number;cls:number;ttfb:number}[]=[];
        const p75=(values:number[])=>[...values].sort((a,b)=>a-b)[Math.ceil(values.length*.75)-1];
        // A new document with interception/cache disabled; not a cold server.
        for(let repeat=0;repeat<5;repeat++){
          const started=performance.now();
          await admin.goto(base+path+"?sicht=lieferanten&quelle=geprueft&bestellseite=10",{waitUntil:"domcontentloaded"});
          await pages.getByText("Seite 10",{exact:true}).waitFor();
          await orderRegion.getByRole("article").last().waitFor();
          assert.equal(await orderRegion.getByRole("article").count(),10);
          const usefulMs=performance.now()-started;
          await admin.waitForLoadState("load");await admin.waitForTimeout(500);
          const metrics=await admin.evaluate(()=>{
            const lab=window as Window&{orderLcp?:number;orderCls?:number};
            const navigation=performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
            return {lcp:lab.orderLcp??0,cls:lab.orderCls??0,ttfb:navigation.responseStart};
          });
          assert(metrics.lcp>0,"Missing cold document LCP");
          cold.push({usefulMs,...metrics});
        }
        coldBudgets.push({width,raw:cold,p75:{usefulMs:p75(cold.map(v=>v.usefulMs)),lcp:p75(cold.map(v=>v.lcp)),cls:p75(cold.map(v=>v.cls)),ttfb:p75(cold.map(v=>v.ttfb))}});
        const samples:Record<string,number[]>={next:[],previous:[]};
        for(let repeat=0;repeat<30;repeat++){
          let started=performance.now();
          await pages.getByRole("link",{name:"Weiter",exact:true}).click();
          await pages.getByText("Seite 11",{exact:true}).waitFor();
          await orderCard.getByRole("link",{name:"Rechnungsverknüpfung prüfen"}).waitFor();
          assert.equal(await orderRegion.getByRole("article").count(),1);
          samples.next.push(performance.now()-started);
          started=performance.now();
          await pages.getByRole("link",{name:"Zurück",exact:true}).click();
          await pages.getByText("Seite 10",{exact:true}).waitFor();
          await orderRegion.getByRole("article").last().waitFor();
          assert.equal(await orderRegion.getByRole("article").count(),10);
          assert.equal(await orderCard.count(),0);
          samples.previous.push(performance.now()-started);
        }
        for(const [direction,values] of Object.entries(samples)){
          const p75=[...values].sort((a,b)=>a-b)[Math.ceil(values.length*0.75)-1];
          navigationBudgets.push({width,direction,samples:values,p75});
        }
      }
    } finally {
      await cdp.send("Emulation.setCPUThrottlingRate",{rate:1});
      await cdp.send("Network.emulateNetworkConditions",{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
      await cdp.detach();
    }
    for(const sample of navigationBudgets)console.log("SCE_ORDER_REPEAT_TIMING",JSON.stringify({...sample,cache:"request interception, no HTTP cache; authenticated in-app client transition",dataset:{orders:101,commitments:501},budget:1000}));
    for(const sample of coldBudgets)console.log("SCE_ORDER_COLD_TIMING",JSON.stringify({...sample,cache:"request interception, no HTTP cache; fresh authenticated document, warm server",dataset:{orders:101,commitments:501},budgets:{lcp:2500,cls:0.1,ttfb:800}}));
    // One broken member of the bounded page must still hide the whole register,
    // not silently return a partial result. This mutation is of a disposable fixture only.
    const corrupted=await db.materialSupplierOrder.findUniqueOrThrow({where:{tenantId_id:{tenantId,id:"archive-order-0"}}});
    // Assert the independent database shape restriction; keep the separate
    // schema-1 domain corruption below to exercise fail-closed replay.
    await assert.rejects(()=>db.materialSupplierOrder.update({where:{tenantId_id:{tenantId,id:corrupted.id}},data:{body:{schema:0}}}),/MaterialSupplierOrder_body_check|check constraint/i);
    // Retain the required envelope version but omit the order and allocation evidence.
    await db.materialSupplierOrder.update({where:{tenantId_id:{tenantId,id:corrupted.id}},data:{body:{schema:1}}});
    await admin.goto(base+path+"?sicht=lieferanten&quelle=geprueft&bestellseite=10");
    const registerAlert=admin.getByText("Bestellregister nicht vollständig verfügbar. Keine neue Zuordnung möglich.",{exact:true});
    await registerAlert.waitFor();assert.equal(await registerAlert.getAttribute("role"),"alert");
    assert.equal(await orderRegion.count(),0);
    assert.equal(await admin.getByRole("region",{name:"Externe Bestellung erfassen"}).count(),0);
    await db.materialSupplierOrder.update({where:{tenantId_id:{tenantId,id:corrupted.id}},data:{body:corrupted.body as Prisma.InputJsonValue}});
    await admin.goto(base+path+"?sicht=lieferanten&quelle=geprueft&bestellseite=10");
    await pages.getByText("Seite 10",{exact:true}).waitFor();
    assert.equal(await orderRegion.getByRole("article").count(),10);
    // Do not let performance hide a functional or security assertion above.
    assert(navigationBudgets.length===6&&navigationBudgets.every(v=>v.samples.length===30&&v.p75<=1000),"Order register repeat useful-content budget: "+JSON.stringify(navigationBudgets));
    assert(coldBudgets.length===3&&coldBudgets.every(v=>v.raw.length===5&&v.p75.lcp<=2500&&v.p75.cls<=0.1&&v.p75.ttfb<=800),"Order register cold document budget: "+JSON.stringify(coldBudgets));
    console.log("PASS signed-in external order, exact approved commitment, explicit deny, partial backorder and canonical documentary approved supplier bill reference: physical evidence retained, stale void and pending denied, concurrent duplicate rejected, finance/stock/cart untouched, trainer and explicit finance deny isolated, void history retained, desktop/mobile.");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end();});
