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
import {getWorkspaceStorageKey} from "@/lib/workspace/storage/workspace-storage-key";

const base="http://127.0.0.1:3000", root="/dashboard/workspace";
const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV==="local" && process.env.CI==="true");
assertVerificationMutationAuthorized();
const url=assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL,url);assert.equal(process.env.DIRECT_URL,url);
assert.equal(process.env.WORKSPACE_S3_ENDPOINT,"https://127.0.0.1:3443");
assert.equal(process.env.WORKSPACE_S3_BUCKET,"sce-fixture");
const pool=new Pool({connectionString:url});
const db=new PrismaClient({adapter:new PrismaPg(pool)});
const reader="preview-fixture-reader", denied="preview-fixture-denied", docId="preview-fixture-document";
const currentId="preview-fixture-current", oldId="preview-fixture-old";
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
  const role=await db.role.create({data:{key:id,name:"Synthetic Preview Reader",scope:"TENANT",tenantId}});
  const perm=await db.permission.findUniqueOrThrow({where:{key:"workspace.view"}});
  await db.rolePermission.create({data:{roleId:role.id,permissionId:perm.id}});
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
  await db.workspaceDocument.update({where:{id:docId},data:{currentVersionId:currentId}});
  await db.workspaceMalwareScanEnforcementPolicy.upsert({where:{tenantId},create:{tenantId,contentDeliveryEnforcement:"ENFORCED_CLEAN_ONLY"},update:{contentDeliveryEnforcement:"ENFORCED_CLEAN_ONLY"}});
  await grant();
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
  const endpoint=(operation:string,versionId:string)=>base+"/api/workspace/documents/"+docId+"/"+operation+"?versionId="+versionId;
  async function signed(id:string,width:number){
    const page=await browser.newPage({viewport:{width,height:900},locale:"de-CH",timezoneId:"Europe/Zurich"});
    await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
    await login(page,id);return page;
  }
  try {
    const page=await signed(reader,1440), forbidden=await signed(denied,390);
    const before=seen.length;
    assert.equal((await forbidden.request.get(endpoint("preview",currentId))).status(),404);
    assert.equal((await page.request.get(endpoint("preview","nonexistent-version"))).status(),404);
    assert.equal(seen.length,before);
    const historic=await page.request.get(endpoint("preview",oldId));
    assert.equal(historic.status(),200,await historic.text());assert.equal(historic.headers()["content-type"],"image/png");
    assert.deepEqual(await historic.body(),bytes);assert.equal(seen.at(-1),key(oldId));
    mode="wrongMime";
    const mismatch=await page.request.get(endpoint("preview",currentId));
    assert.equal(mismatch.status(),415);assert.match(mismatch.headers()["cache-control"],/private, no-store/);
    mode="flipScan";
    const blocked=await page.request.get(endpoint("preview",currentId));
    assert.equal(blocked.status(),403);assert.notDeepEqual(await blocked.body(),bytes);
    await db.workspaceDocumentVersionScan.update({where:{workspaceDocumentVersionId:currentId},data:{state:"CLEAN"}});
    const blockedDownload=await page.request.get(endpoint("download",currentId));assert.equal(blockedDownload.status(),403);
    await db.workspaceDocumentVersionScan.update({where:{workspaceDocumentVersionId:currentId},data:{state:"CLEAN"}});
    mode="revokeGrant";
    const revoked=await page.request.get(endpoint("preview",currentId));assert.equal(revoked.status(),404);
    await grant();
    const revokedDownload=await page.request.get(endpoint("download",currentId));assert.equal(revokedDownload.status(),404);
    await grant();mode="normal";
    const download=await page.request.get(endpoint("download",currentId));assert(download.ok(),await download.text());assert.deepEqual(await download.body(),bytes);
    mkdirSync(".tmp/workspace-preview-auth",{recursive:true});
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:900});
      await page.goto(base+root);
      const link=page.getByRole("link",{name:/Synthetic Preview File/});await link.waitFor();await link.click();
      const panel=page.getByTestId("workspace-direct-document");await panel.waitFor();
      const ready=panel.getByTestId("workspace-inspector-preview-ready");
      await ready.waitFor();
      const img=ready.locator("img");
      await img.evaluate(async(el)=>{if(!(el instanceof HTMLImageElement))throw Error("Missing preview image");await el.decode()});
      const src=await img.getAttribute("src");assert(src?.startsWith("blob:"));assert.equal(seen.at(-1),key(currentId));
      assert((await panel.getByRole("link",{name:"Herunterladen"}).getAttribute("href"))?.endsWith("versionId="+currentId));
      const count=seen.length;await ready.getByTestId("workspace-inspector-preview-expand").click();
      const dialog=page.getByRole("dialog");await dialog.waitFor();assert.equal(await dialog.locator("img").getAttribute("src"),src);
      assert.equal(seen.length,count,"Expand should reuse the exact bounded preview");
      await page.keyboard.press("Escape");await dialog.waitFor({state:"hidden"});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
      await page.screenshot({path:".tmp/workspace-preview-auth/preview-"+width+".png",fullPage:true});
    }
    mode="wrongMime";await page.reload();
    await page.getByTestId("workspace-inspector-preview-error").waitFor();
    assert.equal(await page.getByTestId("workspace-inspector-preview-ready").count(),0);
    await page.screenshot({path:".tmp/workspace-preview-auth/preview-error-390.png",fullPage:true});
    mode="normal";await page.getByTestId("workspace-inspector-preview-retry").click();
    await page.getByTestId("workspace-inspector-preview-ready").waitFor();
    await forbidden.close();await page.close();
    console.log("PASS signed-in workspace immutable version, provider MIME denial, revoked ACL and malware scan before streaming, desktop/mobile preview, exact pinned download, retry and one-fetch expand. Loopback synthetic S3; no external service.");
  }finally{await browser.close();server.closeAllConnections();await new Promise<void>(resolve=>server.close(()=>resolve()))}
}
main().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{await db.$disconnect();await pool.end()});
