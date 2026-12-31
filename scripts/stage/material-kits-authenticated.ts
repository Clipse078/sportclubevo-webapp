// Exact-candidate, signed-in browser verification. No operational DB or credentials.
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { chromium, type Page } from "playwright";
import QRCode from "qrcode";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import type { Inventory } from "@/lib/club-operations/inventory";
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
    const body={title,barcode:id==="custody-fixture-ball"?"000BALL":"000SHIRT",category:"Synthetic",location:"Synthetic storage",note:"",detail:"",minimum:1,archived:false,stock:{total:10,repair:0,loans:{}},lots:[]};
    await db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${tenantId},${id},'stock',1,${JSON.stringify(body)}::jsonb,${userId},'Fixture')`;
  }
  mkdirSync(".tmp/material-kits-auth",{recursive:true});
  // Real Chromium MediaDevices API, fed a synthetic Y4M camera file only.
  const qr=QRCode.create("SCE-STOCK:1:custody-fixture-ball",{errorCorrectionLevel:"M"});
  const scale=10,margin=4,width=(qr.modules.size+2*margin)*scale;
  const luminance=Buffer.alloc(width*width,235),chroma=Buffer.alloc(width*width/2,128);
  for(let y=0;y<qr.modules.size;y++)for(let x=0;x<qr.modules.size;x++)if(qr.modules.data[y*qr.modules.size+x]){
    for(let dy=0;dy<scale;dy++)luminance.fill(16,(y*scale+margin*scale+dy)*width+x*scale+margin*scale,(y*scale+margin*scale+dy)*width+x*scale+margin*scale+scale);
  }
  const frame=Buffer.concat([Buffer.from("FRAME\n"),luminance,chroma]);
  const cameraFile=resolve(".tmp/material-kits-auth/qr-camera.y4m");
  writeFileSync(cameraFile,Buffer.concat([Buffer.from("YUV4MPEG2 W"+width+" H"+width+" F12:1 Ip A1:1 C420jpeg\n"),...Array.from({length:24},()=>frame)]));
  const browser=await chromium.launch({headless:true,args:["--use-fake-device-for-media-stream","--use-file-for-fake-video-capture="+cameraFile,"--use-fake-ui-for-media-stream"]});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH"});
    page.setDefaultTimeout(30000);
    // The browser never follows a request to an operational site or provider.
    await page.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(page,email);

    await page.goto(base+path+"?sicht=teams&team="+team);
    const season=page.getByRole("combobox",{name:"Saison",exact:true});
    await season.selectOption("custody-ts1");
    await page.getByRole("button",{name:"Anzeigen",exact:true}).click();
    const kit=page.getByRole("region",{name:"Team-Kit-Ziele"});
    await kit.waitFor();
    await kit.getByLabel("Kit-Artikel").selectOption("custody-fixture-ball");
    await kit.getByLabel("Kit-Minimum").fill("3");
    await kit.getByLabel("Kit-Soll").fill("5");
    for(const width of [1440,390]){await fit(page,width);await page.screenshot({path:".tmp/material-kits-auth/kit-before-"+width+".png",fullPage:true});}
    await kit.getByRole("button",{name:"Kit-Ziel speichern"}).click();
    await page.getByText("Kit-Ziel gespeichert.",{exact:true}).waitFor();
    assert((await kit.textContent())?.includes("5 fehlen"));
    const set=await stock();assert.equal(set[0].revision,2);assert.deepEqual(set[0].body.kitTargets,[{teamSeasonId:"custody-ts1",minimum:3,target:5}]);assert.equal(set[0].body.stock.total,10);
    // Independent signed-in tab retains the previous exact revision.
    const stale=await browser.newPage({viewport:{width:390,height:900},locale:"de-CH"});
    await stale.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(stale,reviewerEmail);
    await stale.goto(base+path+"?sicht=teams&team="+team+"&saison=custody-ts1");
    const staleKit=stale.getByRole("region",{name:"Team-Kit-Ziele"});
    await staleKit.getByRole("button",{name:"Ziel bearbeiten"}).click();
    await staleKit.getByLabel("Kit-Soll").fill("8");
    await kit.getByRole("button",{name:"Ziel bearbeiten"}).click();
    await kit.getByLabel("Kit-Soll").fill("7");
    await kit.getByRole("button",{name:"Kit-Ziel speichern"}).click();
    await page.getByText("Kit-Ziel gespeichert.",{exact:true}).waitFor();
    await kit.getByText("7 fehlen",{exact:true}).waitFor();
    assert((await stock())[0].body.kitTargets?.[0].target===7);
    const current=await stock();
    await staleKit.getByRole("button",{name:"Kit-Ziel speichern"}).click();
    await staleKit.getByRole("alert").getByText("Bestand inzwischen geändert. Bitte erneut prüfen.",{exact:false}).waitFor();
    assert.deepEqual(await stock(),current,"Stale kit edit appended no revision");
    await stale.close();
    await page.goto(base+path+"?sicht=teams&team="+team+"&saison=foreign-season");
    assert.equal(await page.getByRole("region",{name:"Team-Kit-Ziele"}).count(),0);
    // Record the stream for shutdown verification, without replacing the real
    // Chromium MediaDevices implementation. Use QR fallback even if native
    // BarcodeDetector is present. Browser-test permission is local-only.
    await page.context().grantPermissions(["camera"],{origin:base});
    await page.addInitScript({content:`Object.defineProperty(window,"BarcodeDetector",{value:undefined,configurable:true});
      if(navigator.mediaDevices){
        const original=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia=async(options)=>{try{
          const stream=await original(options);window.fixtureCamera=stream;return stream;
        }catch(error){window.fixtureCameraError=String(error);throw error;}};
      }`});
    const materialResponse=await page.goto(base+path+"?sicht=katalog");
    assert(materialResponse?.headers()["permissions-policy"]?.includes("camera=(self)"),"Exact material page must permit browser camera requests");
    const authHeaders=(await page.request.get(base+"/api/auth/csrf")).headers();
    assert(authHeaders["permissions-policy"]?.includes("camera=()"),"Camera remains denied on non-material routes");
    assert.equal(await page.evaluate(()=>{const policy=(document as Document&{featurePolicy?:{allowsFeature(name:string):boolean}}).featurePolicy;return policy?.allowsFeature("camera");}),true,"Chromium must actually allow camera requests on the material document");
    const scanner=page.getByRole("region",{name:"Artikel scannen"});
    await scanner.getByRole("button",{name:"Kamera öffnen"}).click();
    try{await scanner.getByRole("link",{name:"Inventur öffnen"}).waitFor();}
    catch(error){
      const camera=await page.evaluate(()=>{const v=document.querySelector("video");return {readyState:v?.readyState,paused:v?.paused,width:v?.videoWidth,height:v?.videoHeight,time:v?.currentTime,tracks:(window as Window & {fixtureCamera?:MediaStream}).fixtureCamera?.getTracks().map(t=>t.readyState),error:(window as Window & {fixtureCameraError?:string}).fixtureCameraError};});
      console.log("Synthetic camera diagnostic",camera,await scanner.textContent());
      await page.screenshot({path:".tmp/material-kits-auth/camera-diagnostic.png",fullPage:true});
      throw error;
    }
    assert((await scanner.getByRole("link",{name:"Inventur öffnen"}).getAttribute("href"))?.includes("custody-fixture-ball"));
    await page.waitForFunction(()=>{const stream=(window as Window & {fixtureCamera?:MediaStream}).fixtureCamera;return Boolean(stream?.getTracks().every(track=>track.readyState==="ended"));});
    assert.equal(await scanner.getByRole("button",{name:"Kamera öffnen"}).count(),1);
    await scanner.getByLabel("QR- / Barcode").fill("https://evil.test/a");
    await scanner.getByRole("button",{name:"Artikel suchen"}).click();
    await scanner.getByRole("alert").waitFor();
    await scanner.getByLabel("QR- / Barcode").fill("000ball");
    await scanner.getByRole("button",{name:"Artikel suchen"}).click();
    const open=scanner.getByRole("link",{name:"Inventur öffnen"});
    await open.waitFor();
    assert((await open.getAttribute("href"))?.includes("custody-fixture-ball"));
    await scanner.getByLabel("QR- / Barcode").fill("SCE-STOCK:1:custody-fixture-ball");
    await scanner.getByRole("button",{name:"Artikel suchen"}).click();await open.waitFor();
    for(const width of [1440,390]){await fit(page,width);await page.screenshot({path:".tmp/material-kits-auth/scan-"+width+".png",fullPage:true});}
    await open.click();
    const [download]=await Promise.all([page.waitForEvent("download"),page.getByRole("button",{name:"QR-Etikett herunterladen"}).click()]);
    assert.equal(download.suggestedFilename(),"SCE-Artikel-custody-fixture-ball.png");
    assert.equal(readFileSync((await download.path())!).subarray(0,8).toString("hex"),"89504e470d0a1a0a");
    await page.getByText("Inventur",{exact:true}).click();
    await page.getByLabel("Gezählt im Lager").fill("9");
    await page.getByLabel("Grund für die Abweichung").fill("Synthetic stock count");
    await page.getByRole("switch",{name:"9 freie Stück bestätigen"}).click();
    await page.getByRole("button",{name:"Bestand korrigieren"}).click();
    await page.getByText("9 / 9 verfügbar",{exact:true}).waitFor();
    const counted=await stock();assert.equal(counted[0].body.stock.total,9);assert.equal(counted[0].body.kitTargets?.[0].target,7);
    await page.getByText("Artikel bearbeiten",{exact:true}).click();
    await page.getByLabel("Barcode",{exact:true}).fill("000SHIRT");
    await page.getByRole("button",{name:"Speichern",exact:true}).click();
    await page.getByText("Barcode ungültig oder bereits vergeben.",{exact:false}).waitFor();
    assert.deepEqual(await stock(),counted);
    const denied=await browser.newPage();await denied.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(denied,restricted);await denied.goto(base+path+"?sicht=katalog");
    assert.equal(await denied.getByRole("region",{name:"Artikel scannen"}).count(),0);
    console.log("Actual signed-in desktop/mobile kit targets, exact active season, no stock mutation, QR/barcode resolution, synthetic video QR decode and stopped camera, PNG label, confirmed count, stale edit, duplicate and restricted access passed.");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end();});
