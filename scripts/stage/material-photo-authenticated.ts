// Real Auth.js/Next and isolated PostgreSQL plus loopback-only HTTPS S3 fixture.
import assert from "node:assert/strict";
import {createServer} from "node:https";
import {deflateSync} from "node:zlib";
import {readFileSync,mkdirSync} from "node:fs";
import {PrismaClient} from "@prisma/client";
import {PrismaPg} from "@prisma/adapter-pg";
import {Pool} from "pg";
import {chromium,type Page} from "playwright";
import {hashPassword} from "@/lib/auth/password";
import {assertSafeVerificationDatabase,assertVerificationMutationAuthorized} from "@/lib/test/safe-verification-database";
import {SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId} from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";
import type {Inventory} from "@/lib/club-operations/inventory";
import {getWorkspaceStorageKey} from "@/lib/workspace/storage/workspace-storage-key";

const base="http://127.0.0.1:3000", root="/vereinsleitung/material?item=photo-fixture-stock";
const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV==="local" && process.env.CI==="true");
assertVerificationMutationAuthorized();
const url=assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL,url);assert.equal(process.env.DIRECT_URL,url);
assert.equal(process.env.WORKSPACE_S3_ENDPOINT,"https://127.0.0.1:3443");
assert.equal(process.env.WORKSPACE_S3_BUCKET,"sce-fixture");
const pool=new Pool({connectionString:url});
const db=new PrismaClient({adapter:new PrismaPg(pool)});
const reader="photo-fixture-reader", denied="photo-fixture-denied", docId="photo-fixture-document";
const currentId="photo-fixture-current", oldId="photo-fixture-old";
// Generated valid 32x32 PNG fixture. No real club image.
function chunk(type:string,data:Buffer) {
  const body=Buffer.concat([Buffer.from(type),data]),header=Buffer.alloc(4),footer=Buffer.alloc(4);
  header.writeUInt32BE(data.length);
  let crc=0xffffffff;
  for(const byte of body){crc^=byte;for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}
  footer.writeUInt32BE((crc^0xffffffff)>>>0);
  return Buffer.concat([header,body,footer]);
}
const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(32,0);ihdr.writeUInt32BE(32,4);ihdr[8]=8;ihdr[9]=2;
const rows=Buffer.alloc(32*(1+32*3));for(let y=0;y<32;y++)for(let x=0;x<32;x++){const i=y*97+1+x*3;rows[i]=16;rows[i+1]=90+x;rows[i+2]=150+y;}
const bytes=Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]),chunk("IHDR",ihdr),chunk("IDAT",deflateSync(rows)),chunk("IEND",Buffer.alloc(0))]);
const key=(id:string)=>getWorkspaceStorageKey({tenantId,documentId:docId,versionId:id,filename:"fixture.png"});
let mode:"normal"|"wrongMime"|"flipScan"|"revokeGrant"="normal";
const seen:string[]=[];
async function actor(id:string){
  const role=await db.role.create({data:{key:id,name:"Synthetic Material Manager",scope:"TENANT",tenantId,canAccessVereinsleitung:true}});
  for(const key of ["workspace.view","users.manage_memberships","targets.manage"]){const perm=await db.permission.findUniqueOrThrow({where:{key}});await db.rolePermission.create({data:{roleId:role.id,permissionId:perm.id}});}
  await db.user.create({data:{id,tenantId,email:id+"@example.test",firstName:"Synthetic",lastName:"Reader",passwordHash:await hashPassword(password!)}});
  await db.tenantMembership.create({data:{tenantId,userId:id,isActive:true}});
  await db.userRole.create({data:{tenantId,userId:id,roleId:role.id}});
  await db.person.create({data:{id:id+"-person",tenantId,userId:id,firstName:"Synthetic",lastName:"Reader"}});
}
async function grant(){
  await db.workspaceAccessGrant.create({data:{tenantId,documentId:docId,resourceType:"DOCUMENT",subjectType:"PERSON",personId:reader+"-person",accessLevel:"VIEW"}});
}
async function login(page:Page,id:string){
  const csrf=await page.request.get(base+"/api/auth/csrf");assert(csrf.ok());
  assert((await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:(await csrf.json()).csrfToken,email:id+"@example.test",password:password!,json:"true"}})).ok());
  assert.equal((await(await page.request.get(base+"/api/auth/session")).json()).user.id,id);
}
async function main(){
  await actor(reader);await actor(denied);
  await db.workspaceDocument.create({data:{id:docId,tenantId,name:"Synthetic Preview File",accessInheritanceMode:"EXPLICIT"}});
  for(const [id,n] of [[oldId,1],[currentId,2]] as const){
    await db.workspaceDocumentVersion.create({data:{id,tenantId,documentId:docId,filename:"fixture.png",mimeType:"image/png",versionNumber:n,sizeBytes:bytes.length,storageProvider:"s3-compatible",storageKey:key(id)}});
    await db.workspaceDocumentVersionScan.create({data:{tenantId,workspaceDocumentVersionId:id,state:"CLEAN"}});
  }
  await db.workspaceDocument.update({where:{id:docId},data:{currentVersionId:oldId}});
  await db.workspaceMalwareScanEnforcementPolicy.upsert({where:{tenantId},create:{tenantId,contentDeliveryEnforcement:"ENFORCED_CLEAN_ONLY"},update:{contentDeliveryEnforcement:"ENFORCED_CLEAN_ONLY"}});
  await grant();
  const stock:Inventory={title:"Synthetic Material Article",category:"Training",location:"",note:"",minimum:0,archived:false,detail:"",stock:{total:2,repair:0,loans:{}}};
  await db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${tenantId},'photo-fixture-stock','stock',1,${JSON.stringify(stock)}::jsonb,${reader},'Synthetic fixture')`;
  const read=async()=> (await db.$queryRaw<{revision:number;body:Inventory}[]>`SELECT revision,body FROM "ClubOperation" WHERE tenant=${tenantId} AND kind='stock' AND id='photo-fixture-stock' ORDER BY revision DESC LIMIT 1`)[0];
  const cert=readFileSync(".tmp/workspace-preview-tls/cert.pem"), privateKey=readFileSync(".tmp/workspace-preview-tls/key.pem");
  const server=createServer({cert,key:privateKey},async(req,res)=>{
    const path=decodeURIComponent(new URL(req.url??"/","https://127.0.0.1:3443").pathname);
    const storageKey=path.replace(/^\/sce-fixture\//,"");
    if(req.method!=="GET" || ![key(oldId),key(currentId)].includes(storageKey)){res.writeHead(404).end();return;}
    seen.push(storageKey);
    try {
      if(mode==="flipScan")await db.workspaceDocumentVersionScan.update({where:{workspaceDocumentVersionId:currentId},data:{state:"INFECTED"}});
      if(mode==="revokeGrant")await db.workspaceAccessGrant.deleteMany({where:{tenantId,documentId:docId,personId:reader+"-person"}});
      res.writeHead(200,{"Content-Type":mode==="wrongMime"?"text/html":"image/png","Content-Length":bytes.length,"ETag":'"fixture-etag"'});
      res.end(bytes);
    }catch{res.writeHead(500).end()}
  });
  await new Promise<void>((resolve,reject)=>{server.once("error",reject);server.listen(3443,"127.0.0.1",resolve)});
  const browser=await chromium.launch({headless:true});
  const endpoint=(operation:string,versionId:string)=>base+"/api/workspace/documents/"+docId+"/"+operation+"?versionId="+versionId+"&materialPhoto=1";
  async function signed(id:string,width:number){
    const page=await browser.newPage({viewport:{width,height:900},locale:"de-CH",timezoneId:"Europe/Zurich"});
    await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
    await login(page,id);return page;
  }
  try {
    const page=await signed(reader,1440), forbidden=await signed(denied,390);
    const before=seen.length;
    assert.equal((await forbidden.request.get(endpoint("preview",currentId))).status(),404);
    assert.equal(seen.length,before);
    await page.goto(base+root);
    const panel=page.getByRole("region",{name:"Artikelbild",exact:true});
    await panel.waitFor();await panel.getByText("Bild auswählen",{exact:true}).click();
    await panel.getByRole("searchbox").fill("Synthetic Preview File");
    await panel.getByRole("button",{name:"Suchen",exact:true}).click();
    await panel.getByRole("button",{name:"Synthetic Preview File",exact:true}).click();
    await panel.getByRole("button",{name:"Bild verknüpfen"}).click();
    await page.getByText("Bildzuordnung gespeichert.",{exact:true}).waitFor();
    assert.deepEqual((await read()).body.photo,{documentId:docId,versionId:oldId});
    let img=page.getByRole("img",{name:"Artikelbild",exact:true});
    await img.evaluate(async(el)=>{if(!(el instanceof HTMLImageElement))throw Error("Missing photo");await el.decode()});
    assert((await img.getAttribute("src"))?.includes("versionId="+oldId+"&materialPhoto=1"));
    await db.workspaceDocument.update({where:{id:docId},data:{currentVersionId:currentId}});
    await page.reload();
    assert((await page.getByRole("img",{name:"Artikelbild",exact:true}).getAttribute("src"))?.includes("versionId="+oldId));
    await panel.getByText("Bild ersetzen oder entfernen",{exact:true}).click();
    await panel.getByRole("searchbox").fill("Synthetic Preview File");
    await panel.getByRole("button",{name:"Suchen",exact:true}).click();
    await panel.getByRole("button",{name:"Synthetic Preview File",exact:true}).click();
    await panel.getByRole("button",{name:"Bild verknüpfen"}).click();
    await page.getByText("Bildzuordnung gespeichert.",{exact:true}).waitFor();
    await page.locator('img[src*="versionId='+currentId+'"]').waitFor();
    assert.deepEqual((await read()).body.photo,{documentId:docId,versionId:currentId});
    mkdirSync(".tmp/material-photo-auth",{recursive:true});
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:900});await page.goto(base+root);
      img=page.getByRole("img",{name:"Artikelbild",exact:true});
      await img.evaluate(async(el)=>{if(!(el instanceof HTMLImageElement))throw Error("Missing photo");await el.decode()});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
      await page.screenshot({path:".tmp/material-photo-auth/detail-"+width+".png",fullPage:true});
    }
    await page.goto(base+"/vereinsleitung/material?sicht=katalog&artikel=photo-fixture-stock");
    await page.getByRole("region",{name:"Artikelkatalog"}).waitFor();
    await page.locator('img[src*="materialPhoto=1"]').first().evaluate(async(el)=>{if(!(el instanceof HTMLImageElement))throw Error("Missing thumbnail");await el.decode()});
    await forbidden.goto(base+root);
    assert.equal(await forbidden.locator('img[src*="materialPhoto=1"]').count(),0);
    assert.equal(await forbidden.getByText("Synthetic Preview File",{exact:true}).count(),0);
    await db.workspaceDocumentVersionScan.update({where:{workspaceDocumentVersionId:currentId},data:{state:"PENDING"}});
    const storageBefore=seen.length;
    assert.equal((await page.request.get(endpoint("preview",currentId))).status(),404);
    assert.equal(seen.length,storageBefore);
    await db.workspaceDocumentVersionScan.update({where:{workspaceDocumentVersionId:currentId},data:{state:"CLEAN"}});
    mode="revokeGrant";
    assert.equal((await page.request.get(endpoint("preview",currentId))).status(),404);
    await grant();mode="normal";
    await page.goto(base+root);
    await panel.getByText("Bild ersetzen oder entfernen",{exact:true}).click();
    await panel.getByRole("button",{name:"Bildzuordnung entfernen"}).click();
    await page.getByText("Bildzuordnung gespeichert.",{exact:true}).waitFor();
    await panel.getByText("Kein Artikelbild.",{exact:true}).waitFor();
    const latest=await read();assert.equal(latest.revision,4);assert.equal(latest.body.photo,undefined);assert.deepEqual(latest.body.stock,stock.stock);
    console.log("PASS signed-in private article image picker, exact clean pinned version, replacement and detach, catalogue thumbnail, ACL and scan denial, desktop/mobile, unchanged stock; loopback synthetic storage.");
  }finally{await browser.close();server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()))}
}
main().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{await db.$disconnect();await pool.end()});
