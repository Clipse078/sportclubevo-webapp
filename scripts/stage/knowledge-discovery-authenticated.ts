// Signed-in CR069 verification against the local, isolated PostgreSQL fixture.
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
  const role=await db.role.create({data:{key:"knowledge-fixture-role",name:"Synthetic knowledge viewer",scope:"TENANT",tenantId}});
  const permission=await db.permission.findUniqueOrThrow({where:{key:"workspace.view"}});
  await db.rolePermission.create({data:{roleId:role.id,permissionId:permission.id}});
  for(const id of [reader,denied]){
    await db.user.create({data:{id,email:account(id),firstName:"Synthetic",lastName:"Knowledge viewer",passwordHash:await hashPassword(password!),tenantId}});
    await db.tenantMembership.create({data:{tenantId,userId:id,isActive:true}});
    await db.userRole.create({data:{tenantId,userId:id,roleId:role.id}});
    await db.person.create({data:{id:id+"-person",tenantId,userId:id,firstName:"Synthetic",lastName:"Reader"}});
  }
  await db.workspaceFolder.createMany({data:[
    {id:folderId,tenantId,name:"Synthetic Vorstand",accessInheritanceMode:"EXPLICIT"},
    {id:hiddenId,tenantId,name:"Synthetic Hidden Folder",accessInheritanceMode:"EXPLICIT"},
    {id:"knowledge-fixture-child",tenantId,parentId:folderId,name:"Übersicht Archiv"},
  ]});
  await db.workspaceAccessGrant.create({data:{tenantId,folderId,resourceType:"FOLDER",subjectType:"PERSON",personId:reader+"-person",accessLevel:"VIEW"}});
  for(const [id,name,folder,filename,mimeType] of [
    ["knowledge-fixture-pdf","Protokoll 10",folderId,"Übersicht.pdf","application/pdf"],
    ["knowledge-fixture-image","Protokoll 2",folderId,"Bild.png","image/png"],
    ["knowledge-fixture-child-pdf","Protokoll Archiv","knowledge-fixture-child","Übersicht Archiv.pdf","application/pdf"],
    ["knowledge-fixture-hidden","Synthetic Hidden File",hiddenId,"Hidden.pdf","application/pdf"],
    ["knowledge-fixture-direct","Direct access document",null,"Direct.pdf","application/pdf"],
  ] as const){
    await db.workspaceDocument.create({data:{id,tenantId,name,folderId:folder}});
    const version=await db.workspaceDocumentVersion.create({data:{tenantId,documentId:id,versionNumber:1,filename,mimeType,sizeBytes:100,storageKey:"synthetic-fixture/"+id}});
    await db.workspaceDocument.update({where:{id},data:{currentVersionId:version.id}});
  }
  await db.workspaceDocument.update({where:{id:"knowledge-fixture-direct"},data:{accessInheritanceMode:"EXPLICIT"}});
  await db.workspaceAccessGrant.create({data:{tenantId,documentId:"knowledge-fixture-direct",resourceType:"DOCUMENT",subjectType:"PERSON",personId:reader+"-person",accessLevel:"VIEW"}});
  await db.workspaceFavorite.createMany({data:[
    {tenantId,userId:reader,resourceType:"DOCUMENT",documentId:"knowledge-fixture-pdf"},
    {tenantId,userId:reader,resourceType:"DOCUMENT",documentId:"knowledge-fixture-hidden"},
  ]});
  mkdirSync(".tmp/knowledge-discovery-auth",{recursive:true});
  const browser=await chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH"});
    page.setDefaultTimeout(30000);
    await page.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(page,reader);
    await page.goto(base+path+"?folder="+folderId);
    const files=page.getByRole("searchbox",{name:"Dateien in diesem Ordner suchen",exact:true});
    const folders=page.getByRole("searchbox",{name:"Ordner suchen",exact:true});
    await files.waitFor();await folders.waitFor();
    await folders.fill("ubersicht");
    await page.getByRole("link",{name:"Übersicht Archiv"}).waitFor();
    await folders.fill("");
    await files.fill("ubersicht");
    await page.getByText("1 von 2 Dokumenten",{exact:true}).waitFor();
    assert.equal(await page.getByText("Protokoll 2",{exact:true}).count(),0);
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:900});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"Horizontal overflow at "+width);
      await page.evaluate(()=>window.scrollTo(0,0));
      await page.screenshot({path:".tmp/knowledge-discovery-auth/files-"+width+".png",fullPage:true});
    }
    // Test the actual mobile folder drawer as a separate interaction, not merely a resize.
    await page.getByRole("button",{name:"Ordnernavigation öffnen",exact:true}).click();
    const drawer=page.getByRole("dialog",{name:"Ordner",exact:true});
    await drawer.waitFor();
    await drawer.getByRole("searchbox",{name:"Ordner suchen",exact:true}).fill("ubersicht");
    await drawer.getByRole("link",{name:"Übersicht Archiv",exact:true}).waitFor();
    assert.equal(await drawer.getByText("Synthetic Hidden Folder",{exact:true}).count(),0);
    await page.screenshot({path:".tmp/knowledge-discovery-auth/folders-390.png"});
    await drawer.getByRole("button",{name:"Schließen",exact:true}).click();
    await drawer.waitFor({state:"hidden"});
    await page.getByRole("combobox",{name:"Dateityp",exact:true}).selectOption("image");
    await page.getByText("Keine passenden Dateien in diesem Ordner.").waitFor();
    await page.getByRole("button",{name:"Filter zurücksetzen"}).click();
    await page.context().grantPermissions(["clipboard-read","clipboard-write"],{origin:base});
    let copiedLinks:string[]=[];
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:900});
      await page.getByRole("button",{name:"Mehrfachauswahl",exact:true}).click();
      const bulk=page.getByTestId("workspace-bulk-selection");
      await bulk.getByRole("button",{name:"Alle sichtbaren auswählen",exact:true}).click();
      await bulk.getByText("2 Dateien ausgewählt",{exact:true}).waitFor();
      const rowToggle=page.getByRole("button",{name:"Datei auswählen: Protokoll 10",exact:true});
      assert.equal(await rowToggle.getAttribute("aria-pressed"),"true");
      assert((await rowToggle.boundingBox())!.height>=44);
      assert.equal(await page.getByRole("button",{name:/Synthetic Hidden File/}).count(),0);
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"Bulk selection overflow "+width);
      const copyStarted=performance.now();
      await bulk.getByRole("button",{name:"Links kopieren",exact:true}).click();
      await bulk.getByText("2 Links kopiert",{exact:true}).waitFor();
      const copyMs=performance.now()-copyStarted;
      console.log("Internal multi-link copy acknowledgement "+width+"px ms: "+Math.round(copyMs));
      assert(copyMs<=1000,"Clipboard acknowledgement exceeded 1s");
      copiedLinks=(await page.evaluate(()=>navigator.clipboard.readText())).split("\n");
      assert.equal(copiedLinks.length,2);
      const ids=copiedLinks.map(link=>{const url=new URL(link);assert.equal(url.origin,base);assert.equal(url.pathname,path);assert.deepEqual([...url.searchParams.keys()],["document"]);return url.searchParams.get("document")}).sort();
      assert.deepEqual(ids,["knowledge-fixture-image","knowledge-fixture-pdf"]);
      await page.screenshot({path:".tmp/knowledge-discovery-auth/bulk-"+width+".png",fullPage:true});
      await files.fill("ubersicht");
      await bulk.getByText("0 Dateien ausgewählt",{exact:true}).waitFor();
      assert(await bulk.getByRole("button",{name:"Links kopieren",exact:true}).isDisabled());
      await files.fill("");
      await page.getByRole("button",{name:"Mehrfachauswahl",exact:true}).click();
    }

    await page.goto(base+path+"?hub=favorites&folder="+folderId);
    await page.getByTestId("workspace-hub-favorites-list").getByText("Protokoll 10",{exact:true}).waitFor();
    assert.equal(await page.getByText("Synthetic Hidden File",{exact:true}).count(),0);
    await page.screenshot({path:".tmp/knowledge-discovery-auth/favourites-390.png",fullPage:true});
    await page.goto(base+path+"?folder="+folderId);
    const unified=page.getByRole("searchbox",{name:"Dateien und Ordner suchen",exact:true});
    await unified.fill("ubersicht");
    await page.getByRole("button",{name:"Suchen",exact:true}).click();
    const results=page.getByTestId("workspace-global-results");
    await results.getByRole("link",{name:/Protokoll Archiv/}).waitFor();
    assert.equal(await results.getByRole("link").count(),3);
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:900});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
      await page.screenshot({path:".tmp/knowledge-discovery-auth/unified-"+width+".png",fullPage:true});
    }
    await results.getByRole("link",{name:/Protokoll Archiv/}).click();
    await page.getByText("Übersicht Archiv",{exact:true}).first().waitFor();
    await page.getByRole("button",{name:"Detailbereich öffnen",exact:true}).click();
    await page.getByTestId("workspace-document-inspector").waitFor();
    await page.screenshot({path:".tmp/knowledge-discovery-auth/document-inspector-390.png"});
    await page.goto(base+path+"?q=Direct+access");
    await page.getByTestId("workspace-global-results").getByRole("link",{name:/Direct access document/}).click();
    await page.getByTestId("workspace-direct-document").getByText("Direct access document",{exact:true}).waitFor();
    assert.equal(await page.getByText("Synthetic Hidden Folder",{exact:true}).count(),0);
    const favourites=await page.request.get(base+"/api/workspace/favorites");
    assert(favourites.ok());assert.match(favourites.headers()["cache-control"]??"",/no-store/);
    assert(!JSON.stringify(await favourites.json()).includes("Synthetic Hidden"));
    const wrongScope=await page.request.get(base+"/api/workspace/favorites",{headers:{"x-sce-workspace-tenant":"wrong-tenant","x-sce-workspace-actor":reader}});
    assert.equal(wrongScope.status(),403);
    const other=await browser.newPage({viewport:{width:390,height:900},locale:"de-CH"});
    await other.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(other,denied);
    await other.goto(base+path+"?folder="+folderId);
    assert.equal(await other.getByText("Protokoll 10",{exact:true}).count(),0);
    assert.equal(await other.getByRole("searchbox",{name:"Dateien in diesem Ordner suchen",exact:true}).count(),0);
    await other.goto(base+path+"?q=ubersicht");
    await other.getByTestId("workspace-global-results").waitFor();
    assert.equal(await other.getByTestId("workspace-global-results").getByRole("link").count(),0);
    const otherFavourites=await other.request.get(base+"/api/workspace/favorites");
    assert(otherFavourites.ok());assert.deepEqual((await otherFavourites.json()).favorites,[]);
    for(const link of copiedLinks){
      await other.goto(link);
      assert.equal(await other.getByText("Protokoll 10",{exact:true}).count(),0);
      assert.equal(await other.getByText("Protokoll 2",{exact:true}).count(),0);
      assert.equal(await other.getByTestId("workspace-document-inspector").count(),0);
    }
    await db.workspaceAccessGrant.deleteMany({where:{tenantId,folderId,personId:reader+"-person"}});
    await page.goto(copiedLinks[0]);
    assert.equal(await page.getByText("Protokoll 10",{exact:true}).count(),0);
    assert.equal(await page.getByText("Protokoll 2",{exact:true}).count(),0);
    assert.equal(await page.getByTestId("workspace-document-inspector").count(),0);
    console.log("Real signed-in workspace: authorized folder/file search, responsive screenshots, private favorites, multi-link copy with no grant and denial after revocation verified.");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end()});
