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
  // Published visibility intentionally supports CLUB and ORG_UNIT, not PERSON.
  // Use actual active memberships to exercise the canonical published audience.
  const visibleUnit="knowledge-fixture-visible-unit", hiddenUnit="knowledge-fixture-hidden-unit";
  await db.orgUnit.createMany({data:[
    {id:visibleUnit,tenantId,key:visibleUnit,name:"Synthetic Knowledge Readers"},
    {id:hiddenUnit,tenantId,key:hiddenUnit,name:"Synthetic Restricted Unit"},
  ]});
  for(const user of [reader,docsOnly]) await db.orgUnitMembership.create({data:{tenantId,orgUnitId:visibleUnit,userId:user,personId:user+"-person",status:"ACTIVE"}});
  const spaceId="knowledge-fixture-doc-space", parentId="knowledge-fixture-private-parent", childId="knowledge-fixture-visible-child";
  await db.tenantDocumentationSpace.create({data:{id:spaceId,tenantId,slug:spaceId,title:"Synthetic Restricted Space"}});
  await db.tenantDocumentationAccessGrant.create({data:{tenantId,spaceId,resourceType:"SPACE",subjectType:"ORG_UNIT",orgUnitId:hiddenUnit,accessLevel:"VIEW"}});
  for(const [id,title,parent] of [[parentId,"Synthetic Restricted Parent",null],[childId,"Synthetic Visible Handbook",parentId]] as const){
    await db.tenantDocumentationPage.create({data:{id,tenantId,spaceId,slug:id,title,parentId:parent}});
    const version=await db.tenantDocumentationPageVersion.create({data:{tenantId,pageId:id,versionNumber:1,contentJson:{type:"doc",content:[{type:"paragraph",content:[{type:"text",text:title+" content"}]}]},plainText:title+" content"}});
    await db.tenantDocumentationPage.update({where:{id},data:{publishedVersionId:version.id}});
  }
  await db.tenantDocumentationAccessGrant.create({data:{tenantId,pageId:childId,resourceType:"PAGE",subjectType:"ORG_UNIT",orgUnitId:visibleUnit,accessLevel:"VIEW"}});
  // A separate empty disposable tenant validates explicit setup (never a read-side mutation).
  const setupTenant="knowledge-fixture-empty-tenant", manager="knowledge-fixture-manager";
  await db.tenant.create({data:{id:setupTenant,key:setupTenant,name:"Synthetic Knowledge Setup",locale:"de-CH",timezone:"Europe/Zurich"}});
  await db.user.create({data:{id:manager,email:account(manager),firstName:"Synthetic",lastName:"Knowledge manager",passwordHash:await hashPassword(password!),tenantId:setupTenant}});
  await db.tenantMembership.create({data:{tenantId:setupTenant,userId:manager,isActive:true}});
  await db.person.create({data:{id:manager+"-person",tenantId:setupTenant,userId:manager,firstName:"Synthetic",lastName:"Manager"}});
  const setupRole=await db.role.create({data:{key:manager,name:"Synthetic knowledge setup manager",scope:"TENANT",tenantId:setupTenant}});
  await db.userRole.create({data:{tenantId:setupTenant,userId:manager,roleId:setupRole.id}});
  const setupPermissions=await db.permission.findMany({where:{key:{in:["workspace.view","workspace.manage","tenant_documentation.view","tenant_documentation.edit","tenant_documentation.manage"]}}});
  assert.equal(setupPermissions.length,5);
  for(const permission of setupPermissions) await db.rolePermission.create({data:{roleId:setupRole.id,permissionId:permission.id}});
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
    await page.waitForURL("**/dashboard/dokumentation");
    await page.screenshot({path:".tmp/knowledge-workspace-auth/documentation-initial-390.png",fullPage:true});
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
    const setup=await open(manager);
    await setup.goto(base+docsPath);
    const setupButton=setup.getByRole("button",{name:"Erste Seite erstellen",exact:true});
    await setupButton.waitFor();
    assert.equal(await db.tenantDocumentationSpace.count({where:{tenantId:setupTenant}}),0);
    await screenshots(setup,"explicit-setup");
    await setup.getByLabel("Seitentitel",{exact:true}).fill("Synthetic First Handbook");
    await setupButton.click();
    await setup.waitForURL("**/dashboard/dokumentation/p/*?edit=1");
    await setup.getByTestId("workspace-page-title").waitFor();
    const created=await db.tenantDocumentationPage.findFirstOrThrow({where:{tenantId:setupTenant,title:"Synthetic First Handbook"}});
    assert.equal(created.publishedVersionId,null);
    assert.equal(await db.tenantDocumentationPage.count({where:{tenantId:setupTenant}}),1);
    await setup.goto(base+docsPath);
    await setup.getByRole("link",{name:"Synthetic First Handbook",exact:true}).waitFor();
    assert.equal(await setupButton.count(),0);
    await setup.setViewportSize({width:1440,height:900});
    await setup.goto(base+path);
    const create=setup.getByRole("button",{name:"Ordner erstellen",exact:true}).last();
    await create.click();
    const dialog=setup.getByRole("dialog",{name:"Ordner erstellen",exact:true});
    await dialog.getByLabel("Ordnername",{exact:true}).fill("Synthetic First Folder");
    await dialog.getByRole("button",{name:"Erstellen",exact:true}).click();
    await setup.waitForURL("**/dashboard/workspace?folder=*");
    assert.equal(await db.workspaceFolder.count({where:{tenantId:setupTenant,name:"Synthetic First Folder"}}),1);
    await setup.goto(base+path);
    await setup.getByRole("link",{name:"Synthetic First Folder",exact:true}).first().waitFor();
    await screenshots(setup,"created-root-folder");
    // Next may stream the authorization redirect after the initial navigation response.
    // The same live permission guard must deny the API, and the browser must settle outside Files.
    const forbiddenApi=await docs.request.get(base+"/api/workspace/favorites");
    assert.equal(forbiddenApi.status(),403,"Documentation-only account must not read workspace API");
    await docs.goto(base+path+"?document=knowledge-fixture-direct");
    await docs.waitForURL(url => !url.pathname.endsWith("/workspace"), {timeout:30000});
    assert.equal(await docs.getByTestId("workspace-direct-document").count(),0);
    assert.equal(await docs.getByText("Direct access document",{exact:true}).count(),0);
    console.log("Signed-in knowledge workspace: root file access, directory filtering, mixed module permissions, explicit descendant access, restricted metadata, explicit tenant setup and actual root-folder creation, desktop and mobile verified.");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end()});
