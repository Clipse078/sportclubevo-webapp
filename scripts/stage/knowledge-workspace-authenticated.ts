// Signed-in CR067/068/070 verification against the local, isolated PostgreSQL fixture.
import {mkdirSync} from "node:fs";
import assert from "node:assert/strict";
import {PrismaClient} from "@prisma/client";
import {PrismaPg} from "@prisma/adapter-pg";
import {Pool} from "pg";
import {chromium, type Page} from "playwright";
import {assertSafeVerificationDatabase, assertVerificationMutationAuthorized} from "@/lib/test/safe-verification-database";
import {hashPassword} from "@/lib/auth/password";
import {SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId} from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const base="http://127.0.0.1:3000", path="/dashboard/workspace";
const folderId="knowledge-fixture-folder", hiddenId="knowledge-fixture-hidden-folder";
const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV==="local" && process.env.CI==="true");
assertVerificationMutationAuthorized();
const url=assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL,url);
assert.equal(process.env.DIRECT_URL,url);
const pool=new Pool({connectionString:url});
const db=new PrismaClient({adapter:new PrismaPg(pool)});
const reader="knowledge-fixture-reader", denied="knowledge-fixture-denied";
const account=(id:string)=>id+"@example.test";
async function login(page:Page,id:string){
  const csrf=await page.request.get(base+"/api/auth/csrf");
  assert(csrf.ok());
  const response=await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:(await csrf.json()).csrfToken,email:account(id),password:password!,json:"true"}});
  assert(response.ok());
  const session=await page.request.get(base+"/api/auth/session");
  assert.equal((await session.json())?.user?.email,account(id));
}

async function main(){
  const docsOnly="knowledge-fixture-docs-only";
  const docsPermission=await db.permission.findUniqueOrThrow({where:{key:"tenant_documentation.view"}});
  const filesPermission=await db.permission.findUniqueOrThrow({where:{key:"workspace.view"}});
  for(const [id, permissions] of [[reader,[filesPermission,docsPermission]],[denied,[filesPermission]],[docsOnly,[docsPermission]]] as const){
    const role=await db.role.create({data:{key:id,name:"Synthetic knowledge role",scope:"TENANT",tenantId}});
    for(const permission of permissions) await db.rolePermission.create({data:{roleId:role.id,permissionId:permission.id}});
    await db.user.create({data:{id,email:account(id),firstName:"Synthetic",lastName:"Knowledge viewer",passwordHash:await hashPassword(password!),tenantId}});
    await db.tenantMembership.create({data:{tenantId,userId:id,isActive:true}});
    await db.userRole.create({data:{tenantId,userId:id,roleId:role.id}});
    await db.person.create({data:{id:id+"-person",tenantId,userId:id,firstName:"Synthetic",lastName:"Reader"}});
  }
  await db.workspaceFolder.createMany({data:[
    {id:folderId,tenantId,name:"Synthetic Visible Folder",accessInheritanceMode:"EXPLICIT"},
    {id:hiddenId,tenantId,name:"Synthetic Hidden Folder",accessInheritanceMode:"EXPLICIT"},
  ]});
  await db.workspaceAccessGrant.create({data:{tenantId,folderId,resourceType:"FOLDER",subjectType:"PERSON",personId:reader+"-person",accessLevel:"VIEW"}});
  for(const [id,name,folder] of [["knowledge-fixture-direct","Direct access document",null],["knowledge-fixture-hidden","Synthetic Hidden File",null]] as const) {
    await db.workspaceDocument.create({data:{id,tenantId,name,folderId:folder,accessInheritanceMode:"EXPLICIT"}});
    const version=await db.workspaceDocumentVersion.create({data:{tenantId,documentId:id,versionNumber:1,filename:name+".pdf",mimeType:"application/pdf",sizeBytes:1024,storageKey:"synthetic-fixture/"+id}});
    await db.workspaceDocument.update({where:{id},data:{currentVersionId:version.id}});
  }
  await db.workspaceAccessGrant.create({data:{tenantId,documentId:"knowledge-fixture-direct",resourceType:"DOCUMENT",subjectType:"PERSON",personId:reader+"-person",accessLevel:"VIEW"}});
  const spaceId="knowledge-fixture-doc-space", parentId="knowledge-fixture-private-parent", childId="knowledge-fixture-visible-child";
  await db.tenantDocumentationSpace.create({data:{id:spaceId,tenantId,slug:spaceId,title:"Synthetic Restricted Space"}});
  await db.tenantDocumentationAccessGrant.create({data:{tenantId,spaceId,resourceType:"SPACE",subjectType:"PERSON",personId:denied+"-person",accessLevel:"VIEW"}});
  for(const [id,title,parent] of [[parentId,"Synthetic Restricted Parent",null],[childId,"Synthetic Visible Handbook",parentId]] as const){
    await db.tenantDocumentationPage.create({data:{id,tenantId,spaceId,slug:id,title,parentId:parent}});
    const version=await db.tenantDocumentationPageVersion.create({data:{tenantId,pageId:id,versionNumber:1,contentJson:{type:"doc",content:[{type:"paragraph",content:[{type:"text",text:title+" content"}]}]},plainText:title+" content"}});
    await db.tenantDocumentationPage.update({where:{id},data:{publishedVersionId:version.id}});
  }
  for(const user of [reader,docsOnly]) await db.tenantDocumentationAccessGrant.create({data:{tenantId,pageId:childId,resourceType:"PAGE",subjectType:"PERSON",personId:user+"-person",accessLevel:"VIEW"}});
  const browser=await chromium.launch({headless:true});
  mkdirSync(".tmp/knowledge-workspace-auth",{recursive:true});
  const docsPath="/dashboard/dokumentation";
  async function open(id:string){
    const page=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH"});
    page.setDefaultTimeout(30000);
    await page.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(page,id);
    return page;
  }
  async function screenshots(page:Page,name:string){
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:900});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"Horizontal overflow at "+width);
      await page.screenshot({path:".tmp/knowledge-workspace-auth/"+name+"-"+width+".png",fullPage:true});
    }
  }
  try{
    const page=await open(reader);
    await page.goto(base+path);
    const link=page.getByRole("link",{name:/Direct access document/});
    await link.waitFor();
    assert.equal(await page.getByText("Synthetic Hidden File",{exact:true}).count(),0);
    assert.equal(await page.getByText("Synthetic Hidden Folder",{exact:true}).count(),0);
    await screenshots(page,"root-files");
    await page.getByRole("searchbox",{name:"Dateien und Ordner suchen …",exact:true}).fill("direct");
    await link.waitFor();
    await link.click();
    await page.getByTestId("workspace-direct-document").getByText("Direct access document",{exact:true}).waitFor();
    await page.goto(base+path);
    const tabs=page.getByRole("navigation",{name:"Wissen & Unterlagen",exact:true});
    await tabs.getByRole("link",{name:"Dokumentation",exact:true}).click();
    const handbook=page.getByRole("link",{name:"Synthetic Visible Handbook",exact:true});
    await handbook.waitFor();
    assert.equal(await page.getByText("Synthetic Restricted Parent",{exact:true}).count(),0);
    assert.equal(await page.getByText("Synthetic Restricted Space",{exact:true}).count(),0);
    assert.equal(await page.getByRole("button",{name:"Erste Seite erstellen"}).count(),0);
    await screenshots(page,"documentation");
    await page.getByRole("searchbox",{name:"Dokumentation durchsuchen"}).fill("not present");
    await page.getByText("Keine passenden Seiten.",{exact:true}).waitFor();
    await page.getByRole("searchbox",{name:"Dokumentation durchsuchen"}).fill("handbook");
    await handbook.click();
    await page.getByText("Synthetic Visible Handbook content",{exact:true}).waitFor();
    assert.equal(await page.getByText("Synthetic Restricted Parent",{exact:true}).count(),0);
    assert.equal(await page.getByText("Synthetic Restricted Space",{exact:true}).count(),0);
    const version=await db.tenantDocumentationPage.findUniqueOrThrow({where:{id:childId},select:{publishedVersionId:true}});
    await page.goto(base+docsPath+"/p/"+childId+"/v/"+version.publishedVersionId);
    await page.getByText("Synthetic Visible Handbook content",{exact:true}).waitFor();
    assert.equal(await page.getByText("Synthetic Restricted Parent",{exact:true}).count(),0);
    assert.equal(await page.getByText("Synthetic Restricted Space",{exact:true}).count(),0);
    const deniedPage=await page.goto(base+docsPath+"/p/"+parentId);
    assert(deniedPage && (deniedPage.status()===404 || !await page.getByText("Synthetic Restricted Parent content",{exact:true}).count()));
    const files=await open(denied);
    await files.goto(base+path);
    assert.equal(await files.getByRole("navigation",{name:"Wissen & Unterlagen",exact:true}).count(),0);
    assert.equal(await files.getByText("Direct access document",{exact:true}).count(),0);
    await files.goto(base+docsPath);
    await files.getByTestId("tenant-documentation-unauthorized").waitFor();
    const docs=await open(docsOnly);
    await docs.goto(base+docsPath);
    await docs.getByRole("link",{name:"Synthetic Visible Handbook",exact:true}).waitFor();
    assert.equal(await docs.getByRole("navigation",{name:"Wissen & Unterlagen",exact:true}).count(),0);
    await docs.goto(base+path);
    assert(!new URL(docs.url()).pathname.endsWith("/workspace"));
    console.log("Signed-in knowledge workspace: root file access, directory filtering, mixed module permissions, explicit descendant access, restricted metadata, desktop and mobile verified.");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end()});
