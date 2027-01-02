import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { hashPassword } from "@/lib/auth/password";
import { chromium, type Page } from "playwright";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId, SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email } from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const base="http://127.0.0.1:3000", out=".tmp/global-search-auth";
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
  assert.equal(session.email,loginEmail);assert.equal(session.activeTenantId,tenantId,"Signed-in tenant must be the isolated fixture");
}
async function shot(page:Page,name:string){
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Overflow "+name);
  await page.screenshot({path:out+"/"+name+".png",fullPage:true});
}

// Desktop #1274 has a persistent inline field. The phone must still use
// the authorized native modal and its separate return target.
async function openSearch(page:Page,width:number){
  const dialog=page.getByRole("dialog",{name:"Verein durchsuchen",exact:true});
  if(width>=1024){
    const field=page.locator(".sce-header-search").getByRole("combobox",{name:"Verein durchsuchen",exact:true});
    await field.waitFor();await field.click();
    await page.getByRole("listbox",{name:"Suchergebnisse",exact:true}).waitFor();
    assert(!await dialog.isVisible(),"Desktop search must remain inline");
    return field;
  }
  await page.getByRole("button",{name:"Verein durchsuchen",exact:true}).click();
  const field=dialog.getByRole("combobox",{name:"Verein durchsuchen",exact:true});
  await field.waitFor();
  assert(await dialog.isVisible(),"Mobile search must open its modal");
  return field;
}
async function main(){
 const reader="search-auth-reader",readerEmail=reader+"@example.test",person=reader+"-person";
 const role=await db.role.create({data:{key:reader,name:"Synthetic Search Reader",scope:"TENANT",tenantId}});
 const perm=await db.permission.findUniqueOrThrow({where:{key:"workspace.view"}});
 await db.rolePermission.create({data:{roleId:role.id,permissionId:perm.id}});
 await db.user.create({data:{id:reader,tenantId,email:readerEmail,firstName:"Search",lastName:"Reader",passwordHash:await hashPassword(password!)}});
 await db.tenantMembership.create({data:{tenantId,userId:reader,isActive:true}});
 await db.userRole.create({data:{tenantId,userId:reader,roleId:role.id}});
 await db.person.create({data:{id:person,tenantId,userId:reader,firstName:"Search",lastName:"Reader"}});
 const hiddenPerson=reader+"-hidden-person";
 await db.person.create({data:{id:hiddenPerson,tenantId,firstName:"Hidden",lastName:"Search"}});
 const folder="search-auth-folder",doc="search-auth-document",hidden="search-auth-hidden",pending="search-auth-pending";
 await db.workspaceFolder.create({data:{id:folder,tenantId,name:"Search Auth Folder",accessInheritanceMode:"EXPLICIT"}});
 await db.workspaceAccessGrant.create({data:{tenantId,folderId:folder,resourceType:"FOLDER",subjectType:"PERSON",personId:person,accessLevel:"VIEW"}});
 for(const [id,name,subject,scan] of [[doc,"Search Auth Report","PERSON","CLEAN"],[hidden,"Search Auth Hidden","PERSON","CLEAN"],[pending,"Search Auth Pending","ORGANISATION","PENDING"],["search-auth-broadening","Search Auth Broadening","ORGANISATION","CLEAN"]] as const){
   await db.workspaceDocument.create({data:{id,tenantId,name,accessInheritanceMode:"EXPLICIT",...(id===doc||id==="search-auth-broadening"?{folderId:folder}:{})}});
   await db.workspaceAccessGrant.create({data:{tenantId,documentId:id,resourceType:"DOCUMENT",subjectType:subject,accessLevel:"VIEW",...(subject==="PERSON"?{personId:id===doc?person:hiddenPerson}:{})}});
   await db.workspaceDocumentVersion.create({data:{id:id+"-v",tenantId,documentId:id,versionNumber:1,filename:"private-name.txt",mimeType:"text/plain",sizeBytes:1,storageKey:"local-fixture-only"}});
   await db.workspaceDocumentVersionScan.create({data:{tenantId,workspaceDocumentVersionId:id+"-v",state:scan}});
   await db.workspaceDocument.update({where:{id},data:{currentVersionId:id+"-v"}});
 }
 const corpus=Array.from({length:1000},(_,i)=>({id:"search-capacity-"+i,name:i===0?"Capacity Search Benchmark":i<100?"Z Capacity Search Benchmark "+i:"A Capacity Hidden Search Benchmark "+i,allowed:i<100}));
 await db.workspaceDocument.createMany({data:corpus.map(row=>({id:row.id,tenantId,name:row.name,accessInheritanceMode:"EXPLICIT"}))});
 await db.workspaceAccessGrant.createMany({data:corpus.map(row=>({tenantId,documentId:row.id,resourceType:"DOCUMENT",subjectType:"PERSON",personId:row.allowed?person:hiddenPerson,accessLevel:"VIEW"}))});
 await db.workspaceDocumentVersion.createMany({data:corpus.map(row=>({id:row.id+"-v",tenantId,documentId:row.id,versionNumber:1,filename:"local.txt",mimeType:"text/plain",sizeBytes:1,storageKey:"local-fixture-only"}))});
 await db.workspaceDocumentVersionScan.createMany({data:corpus.map(row=>({tenantId,workspaceDocumentVersionId:row.id+"-v",state:"CLEAN"}))});
 await db.$executeRaw`UPDATE "WorkspaceDocument" d SET "currentVersionId"=v."id" FROM "WorkspaceDocumentVersion" v WHERE d."tenantId"=${tenantId} AND v."tenantId"=d."tenantId" AND v."documentId"=d."id" AND d."id" IN (SELECT jsonb_array_elements_text(CAST(${JSON.stringify(corpus.map(row=>row.id))} AS jsonb)))`;
 mkdirSync(out,{recursive:true});const browser=await chromium.launch({headless:true});
 try{
  for(const width of [1440,390]){
   const page=await browser.newPage({viewport:{width,height:900},locale:"de-CH",timezoneId:"Europe/Zurich"});
   page.setDefaultTimeout(30000);await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
   await login(page,readerEmail);await page.goto(base+"/dashboard/workspace");
   const query=async(q:string)=>{const response=await page.request.post(base+"/api/sce/search",{data:{query:q}});
      assert.equal(response.status(),200);assert(response.headers()["cache-control"].includes("no-store"));return (await response.json()).results};
   assert.deepEqual(await query("Dokument Search Auth"),[{kind:"documents",title:"Search Auth Report",href:"/dashboard/workspace?document="+doc,reference:null,status:null}]);
   assert.deepEqual(await query("Ordner Search Auth"),[{kind:"folders",title:"Search Auth Folder",href:"/dashboard/workspace?folder="+folder,reference:null,status:null}]);
   assert.deepEqual(await query("Dokument private-name"),[]);
   const input=await openSearch(page,width);await input.fill("Dokument Search Auth");
   const option=page.getByRole("option",{name:/Search Auth Report/});await option.waitFor();
   assert.equal(await page.getByRole("option",{name:/Search Auth (Hidden|Pending|Broadening)/}).count(),0);
   await shot(page,"document-"+width);
   if(width===1440) await input.press("Enter"); else await option.click();
   await page.waitForURL(u=>u.pathname==="/dashboard/workspace"&&u.searchParams.get("document")===doc);
   const folderInput=await openSearch(page,width);await folderInput.fill("Ordner Search Auth");
   const folderOption=page.getByRole("option",{name:/Search Auth Folder/});await folderOption.waitFor();
   await shot(page,"folder-"+width);await folderOption.click();
   await page.waitForURL(u=>u.pathname==="/dashboard/workspace"&&u.searchParams.get("folder")===folder);
   await db.workspaceAccessGrant.deleteMany({where:{tenantId,folderId:folder}});
   try{assert.deepEqual(await query("Dokument Search Auth"),[]);assert.deepEqual(await query("Ordner Search Auth"),[]);}
   finally{await db.workspaceAccessGrant.create({data:{tenantId,folderId:folder,resourceType:"FOLDER",subjectType:"PERSON",personId:person,accessLevel:"VIEW"}});}
   // Real signed-in end-to-end latency for explicit scope over PostgreSQL.
   const capacity=async()=>{const results=await query("Dokument Capacity Search Benchmark");assert.equal(results.length,8);assert.equal(results[0].title,"Capacity Search Benchmark");assert(!JSON.stringify(results).includes("Hidden"));return results};
   await capacity();const times:number[]=[];for(let i=0;i<20;i++){const started=performance.now();await capacity();times.push(performance.now()-started)}
   times.sort((a,b)=>a-b);console.log("Signed-in document lookup", {width,p50:times[9],p95:times[18],max:times[19]});
   assert(times[18]<=400,"Signed-in warm scoped search p95 > 400ms");
   await page.close();
  }
 }finally{await browser.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{await db.$disconnect();await pool.end()});
