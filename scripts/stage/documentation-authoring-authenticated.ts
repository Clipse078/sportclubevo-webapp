// Signed-in CR071/072 verification against the local, isolated PostgreSQL fixture.
import {mkdirSync} from "node:fs";
import assert from "node:assert/strict";
import {PrismaClient} from "@prisma/client";
import {PrismaPg} from "@prisma/adapter-pg";
import {Pool} from "pg";
import {chromium, type Page} from "playwright";
import {assertSafeVerificationDatabase, assertVerificationMutationAuthorized} from "@/lib/test/safe-verification-database";
import {hashPassword} from "@/lib/auth/password";


const base="http://127.0.0.1:3000", tenantId="authoring-test-tenant", foreignTenant="authoring-foreign-tenant";
const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV==="local" && process.env.CI==="true");
assertVerificationMutationAuthorized();
const url=assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL,url);
assert.equal(process.env.DIRECT_URL,url);
const pool=new Pool({connectionString:url});
const db=new PrismaClient({adapter:new PrismaPg(pool)});
const account=(id:string)=>id+"@example.test";
async function login(page:Page,id:string){
  const csrf=await page.request.get(base+"/api/auth/csrf");
  assert(csrf.ok());
  const response=await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:(await csrf.json()).csrfToken,email:account(id),password:password!,json:"true"}});
  assert(response.ok());
  const session=await page.request.get(base+"/api/auth/session");
  assert.equal((await session.json())?.user?.email,account(id));
}


const author="authoring-editor",reader="authoring-reader";
const docs="/dashboard/dokumentation";
const context="/api/tenant-documentation/context-links";
async function waitFor(fn:()=>Promise<boolean>,message:string){
  for(let i=0;i<60;i++){if(await fn())return;await new Promise(r=>setTimeout(r,500));}
  throw new Error(message);
}
async function main(){
  for(const id of [tenantId,foreignTenant])await db.tenant.create({data:{id,key:id,name:id,locale:"de-CH",timezone:"Europe/Zurich"}});
  for(const [id,keys] of [[author,["workspace.view","tenant_documentation.view","tenant_documentation.edit","tenant_documentation.publish","tenant_documentation.manage","org.view","teams.view","targets.view","tasks.view","meetings.view"]],[reader,["tenant_documentation.view"]]] as const){
    const role=await db.role.create({data:{key:id,name:"Synthetic authoring role",scope:"TENANT",tenantId,canAccessVereinsleitung:id===author}});
    for(const key of keys){
      const permission=await db.permission.findUniqueOrThrow({where:{key}});
      await db.rolePermission.create({data:{roleId:role.id,permissionId:permission.id}});
    }
    await db.user.create({data:{id,email:account(id),firstName:"Synthetic",lastName:id,passwordHash:await hashPassword(password!),tenantId}});
    await db.tenantMembership.create({data:{tenantId,userId:id,isActive:true}});
    await db.userRole.create({data:{tenantId,userId:id,roleId:role.id}});
    await db.person.create({data:{id:id+"-person",tenantId,userId:id,firstName:"Synthetic",lastName:id}});
  }
  await db.orgUnit.create({data:{id:"authoring-org",tenantId,key:"authoring-org",name:"Synthetic Organisation"}});
  await db.team.create({data:{id:"authoring-team",tenantId,slug:"authoring-team",category:"JUNIOREN",name:"Synthetic Team"}});
  await db.clubStrategy.create({data:{id:"authoring-strategy",tenantId,title:"Synthetic Strategy"}});
  await db.target.create({data:{id:"authoring-goal",tenantId,title:"Synthetic Goal"}});
  await db.target.create({data:{id:"authoring-hidden-goal",tenantId,title:"Synthetic Restricted Goal",visibilityScope:"RESTRICTED",createdByUserId:reader,visibleUserRefs:[reader]}});
  await db.task.create({data:{id:"authoring-task",tenantId,title:"Synthetic Task",createdByUserId:author,visibilityScope:"ASSIGNEES_ONLY"}});
  await db.task.create({data:{id:"authoring-hidden-task",tenantId,title:"Synthetic Restricted Task",createdByUserId:reader,visibilityScope:"ASSIGNEES_ONLY"}});
  await db.meeting.create({data:{id:"authoring-meeting",tenantId,slug:"authoring-meeting",title:"Synthetic Meeting",meetingDate:new Date()}});
  await db.meeting.create({data:{id:"authoring-hidden-meeting",tenantId,slug:"authoring-hidden-meeting",title:"Synthetic Restricted Meeting",meetingDate:new Date(),visibilityScope:"RESTRICTED",createdByUserId:reader,visibleUserRefs:[reader]}});
  await db.team.create({data:{id:"authoring-foreign-team",tenantId:foreignTenant,slug:"authoring-foreign-team",name:"Synthetic Foreign Team",category:"JUNIOREN"}});
  const browser=await chromium.launch({headless:true});
  mkdirSync(".tmp/documentation-authoring-auth",{recursive:true});
  async function open(id:string){
    const page=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH"});
    page.setDefaultTimeout(30000);
    await page.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(page,id);return page;
  }
  async function shot(page:Page,name:string){
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:900});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"Horizontal overflow at "+width);
      await page.screenshot({path:".tmp/documentation-authoring-auth/"+name+"-"+width+".png",fullPage:true});
    }
    await page.setViewportSize({width:1440,height:900});
  }
  try{
    const page=await open(author);
    await page.goto(base+docs);
    await page.getByLabel("Seitentitel",{exact:true}).fill("Synthetic Handbook");
    await page.getByLabel("Seitenvorlage",{exact:true}).selectOption("meeting");
    await page.getByRole("button",{name:"Erste Seite erstellen",exact:true}).click();
    await page.waitForURL("**/dashboard/dokumentation/p/*?edit=1");
    const created=await db.tenantDocumentationPage.findFirstOrThrow({where:{tenantId,title:"Synthetic Handbook"}});
    const path=docs+"/p/"+created.id;
    const editor=page.getByTestId("tenant-doc-collab-editor").locator(".ProseMirror");
    await editor.getByText("Traktanden",{exact:true}).waitFor();
    await shot(page,"template");
    // All six context types are real, resolved against live scoped rights. No
    // hidden metadata, foreign rows or unauthorized context redirects.
    for(const [type,label,destination] of [
      ["org","Synthetic Organisation","/dashboard/org-units/authoring-org"],
      ["team","Synthetic Team","/dashboard/teams/authoring-team"],
      ["strategy","Synthetic Strategy","/vereinsleitung/club-entwicklung?strategyId=authoring-strategy"],
      ["goal","Synthetic Goal","/vereinsleitung/targets/authoring-goal"],
      ["task","Synthetic Task","/dashboard/aufgaben/authoring-task"],
      ["meeting","Synthetic Meeting","/vereinsleitung/meetings/authoring-meeting"],
    ] as const){
      const response=await page.request.get(base+context+"?"+new URLSearchParams({type,pageId:created.id,q:"Synthetic"}));
      assert.equal(response.status(),200,type);
      const options=(await response.json()).options as {id:string;label:string}[];
      assert.deepEqual(options,[{id:"authoring-"+type,label}],type+" scoped discovery");
      const resolved=await page.request.get(base+context+"?"+new URLSearchParams({type,id:"authoring-"+type}),{maxRedirects:0});
      assert.equal(resolved.status(),303,type);
      assert.equal(resolved.headers().location,destination);
    }
    for(const [type,id] of [["goal","authoring-hidden-goal"],["task","authoring-hidden-task"],["meeting","authoring-hidden-meeting"],["team","authoring-foreign-team"]]){
      const denied=await page.request.get(base+context+"?"+new URLSearchParams({type,id}),{maxRedirects:0});assert.equal(denied.status(),404,type);
    }
    const viewer=await open(reader);
    const denied=await viewer.request.get(base+context+"?"+new URLSearchParams({type:"team",pageId:created.id,q:"Synthetic"}));
    assert.equal(denied.status(),404);
    assert.equal((await viewer.request.get(base+context+"?type=team&id=authoring-team",{maxRedirects:0})).status(),404);
    const createApi=base+"/api/tenant-documentation/spaces/"+created.spaceId+"/pages";
    assert.equal((await viewer.request.post(createApi,{data:{title:"Not allowed"}})).status(),403);
    assert.equal((await viewer.request.post(base+"/api/tenant-documentation/pages/"+created.id+"/collaboration",{data:{clientId:"unauthorized",displayName:"Reader"}})).status(),403);
    assert.equal((await viewer.request.post(base+"/api/tenant-documentation/pages/"+created.id+"/publish")).status(),403);
    // Delay one acknowledged save while a newer edit occurs. The new text
    // must not be lost when that earlier response returns.
    let acknowledge!:()=>void;
    let received=false;
    const held=new Promise<void>(resolve=>{acknowledge=resolve;});
    const syncPattern="**/api/tenant-documentation/pages/"+created.id+"/collaboration";
    await page.route(syncPattern,async route=>{
      if(!received && route.request().postDataJSON()?.updateBase64){
        const response=await route.fetch();
        received=true;
        await held;
        await route.fulfill({response});
      }else await route.continue();
    });
    await editor.click();await page.keyboard.press("Control+End");await page.keyboard.press("Enter");
    await page.keyboard.insertText("Actual saved authoring text");
    try{
      await waitFor(async()=>received,"No autosave request reached the server");
      await page.keyboard.insertText(" and concurrent unsent text");
    }finally{acknowledge();}
    await waitFor(async()=>JSON.stringify((await db.tenantDocumentationPageDraft.findUniqueOrThrow({where:{pageId:created.id}})).contentJson).includes("concurrent unsent text"),"Newer text was lost after an earlier save response");
    await page.unroute(syncPattern);
    await page.getByRole("button",{name:"Kontext verknüpfen",exact:true}).click();
    await page.getByLabel("Kontextart").selectOption("team");
    await page.getByRole("button",{name:"Synthetic Team",exact:true}).waitFor();
    await shot(page,"context-picker");
    await page.getByRole("button",{name:"Synthetic Team",exact:true}).click();
    const expectedHref=context+"?type=team&id=authoring-team";
    await editor.locator("a").filter({hasText:"Team öffnen"}).waitFor();
    await waitFor(async()=>JSON.stringify((await db.tenantDocumentationPageDraft.findUniqueOrThrow({where:{pageId:created.id}})).contentJson).includes(expectedHref),"Contextual link did not persist");
    await page.getByTestId("tenant-doc-save-status").getByText("Alle Änderungen gespeichert").waitFor();
    await page.reload();
    await editor.locator("a").filter({hasText:"Team öffnen"}).waitFor();
    assert((await editor.innerText()).includes("Actual saved authoring text and concurrent unsent text"));
    await page.getByRole("button",{name:"Veröffentlichen",exact:true}).click();
    await page.waitForURL(url=>url.pathname===path&&!url.search);
    await page.getByRole("link",{name:"Team öffnen",exact:true}).waitFor();
    assert.equal(await page.getByRole("link",{name:"Team öffnen",exact:true}).getAttribute("href"),expectedHref);
    const version=await db.tenantDocumentationPageVersion.findFirstOrThrow({where:{pageId:created.id,versionNumber:1}});
    assert(JSON.stringify(version.contentJson).includes(expectedHref));
    await shot(page,"published");
    await page.getByRole("button",{name:"Versionsverlauf",exact:true}).click();
    await page.getByRole("link",{name:/Version 1/}).click();
    await page.waitForURL("**/v/"+version.id);
    await page.getByRole("link",{name:"Team öffnen",exact:true}).waitFor();
    await viewer.goto(base+path);
    await viewer.getByRole("link",{name:"Team öffnen",exact:true}).waitFor();
    assert.equal(await viewer.getByRole("button",{name:"Kontext verknüpfen",exact:true}).count(),0);
    assert.equal(await viewer.getByRole("button",{name:"Bearbeiten",exact:true}).count(),0);
    assert.equal(await viewer.getByRole("button",{name:"Seite erstellen",exact:true}).count(),0);
    await page.goto(base+path);
    await page.getByRole("button",{name:"Unterseite erstellen für Synthetic Handbook",exact:true}).click();
    await page.getByLabel("Titel der Unterseite",{exact:true}).fill("Synthetic Child");
    await page.getByLabel("Seitenvorlage",{exact:true}).selectOption("handover");
    await page.getByRole("button",{name:"Erstellen",exact:true}).click();
    await page.waitForURL("**/dashboard/dokumentation/p/*?edit=1");
    await editor.getByText("Aktueller Stand",{exact:true}).waitFor();
    const child=await db.tenantDocumentationPage.findFirstOrThrow({where:{tenantId,title:"Synthetic Child"}});
    assert.equal(child.parentId,created.id);
    await page.getByRole("button",{name:"Seite erstellen",exact:true}).click();
    await page.getByLabel("Titel der neuen Seite",{exact:true}).fill("Synthetic Root");
    await page.getByLabel("Seitenvorlage",{exact:true}).selectOption("process");
    await page.getByRole("button",{name:"Erstellen",exact:true}).click();
    await waitFor(async()=>!!await db.tenantDocumentationPage.findFirst({where:{tenantId,title:"Synthetic Root",parentId:null}}),"Root draft missing");
    await editor.getByText("Zweck und Geltungsbereich",{exact:true}).waitFor();
    console.log("CR071/072 exact signed-in checks: template, six contextual types, target/tenant/reader denial, draft autosave and reload, publish, version history, parent and root creation, desktop and mobile.");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end()});
