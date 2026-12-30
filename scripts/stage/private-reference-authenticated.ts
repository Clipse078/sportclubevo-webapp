// Isolated signed-in integration for CR003. No hosted storage or deployment writes.
import assert from "node:assert/strict";
import { mkdirSync, readFileSync } from "node:fs";
import { createServer } from "node:https";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { chromium, type Page } from "playwright";
import { hashPassword } from "@/lib/auth/password";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId, SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email, SCE_DS2_07G_VERIFICATION_USER_ID as userId } from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const base = "http://127.0.0.1:3000";
const password = process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV === "local" && process.env.CI === "true");
assertVerificationMutationAuthorized();
const url = assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL, url);
assert.equal(process.env.DIRECT_URL, url);
const pool = new Pool({ connectionString: url });
const db = new PrismaClient({ adapter: new PrismaPg(pool) });
const out=".tmp/private-reference-auth",strategy="ref-qa-strategy",goal="ref-qa-goal",task="ref-qa-task";
const doc="ref-qa-doc",version="ref-qa-clean",blocked="ref-qa-pending";
const storageKey="workspace/tenants/"+tenantId+"/documents/"+doc+"/versions/"+version+"/fixture.txt";
const content="Synthetic private pinned version\n";
let storageReads=0;
const storage=createServer({key:readFileSync("/tmp/cr003-storage.key"),cert:readFileSync("/tmp/cr003-storage.crt")},(req,res)=>{
  if(req.method!=="GET"||new URL(req.url!,"https://127.0.0.1:9443").pathname!=="/cr003-fixture/"+storageKey){
    res.writeHead(404,{"Content-Type":"application/xml"}).end("<Error><Code>NoSuchKey</Code></Error>");return;
  }
  storageReads++;res.writeHead(200,{"Content-Type":"text/plain","Content-Length":Buffer.byteLength(content),ETag:'"fixture"'}).end(content);
});
async function login(page: Page, loginEmail = email) {
  const csrf = await page.request.get(base + "/api/auth/csrf"); assert(csrf.ok());
  assert((await page.request.post(base + "/api/auth/callback/credentials", {
    form: { csrfToken: (await csrf.json()).csrfToken, email: loginEmail, password: password!, json: "true" },
  })).ok());
  assert.equal((await (await page.request.get(base + "/api/auth/session")).json())?.user?.email, loginEmail);
}
async function screenshot(page: Page, name: string) {
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Horizontal overflow: " + name);
  await page.screenshot({ path: out + "/" + name + ".png", fullPage: true });
}
async function main(){
  await new Promise<void>((resolve,reject)=>{storage.once("error",reject);storage.listen(9443,"127.0.0.1",resolve)});
  await db.clubStrategy.create({data:{id:strategy,tenantId,title:"Synthetic private strategy",lifecycle:"Aktiv"}});
  await db.target.create({data:{id:goal,tenantId,title:"Synthetic private goal",status:"ACTIVE"}});
  await db.clubStrategyFocusTarget.create({data:{tenantId,clubStrategyId:strategy,targetId:goal}});
  await db.task.create({data:{id:task,tenantId,title:"Synthetic private task",contextType:"TARGET",contextId:goal,status:"OPEN",createdByUserId:userId}});
  await db.workspaceDocument.create({data:{id:doc,tenantId,name:"Synthetic Private Fixture",accessInheritanceMode:"EXPLICIT"}});
  await db.workspaceAccessGrant.create({data:{tenantId,documentId:doc,subjectType:"ORGANISATION",resourceType:"DOCUMENT",accessLevel:"VIEW"}});
  await db.workspaceDocumentVersion.createMany({data:[{id:version,tenantId,documentId:doc,versionNumber:1,filename:"fixture.txt",mimeType:"text/plain",sizeBytes:Buffer.byteLength(content),storageKey,storageProvider:"s3-compatible"},{id:blocked,tenantId,documentId:doc,versionNumber:2,filename:"blocked.txt",mimeType:"text/plain",sizeBytes:1,storageKey:"workspace/blocked",storageProvider:"s3-compatible",status:"SUPERSEDED"}]});
  await db.workspaceDocumentVersionScan.createMany({data:[{tenantId,workspaceDocumentVersionId:version,state:"CLEAN"},{tenantId,workspaceDocumentVersionId:blocked,state:"PENDING"}]});
  await db.workspaceDocument.update({where:{id:doc},data:{currentVersionId:version}});
  const reader="ref-qa-reader",readerEmail=reader+"@example.test";
  const role=await db.role.create({data:{key:reader,name:"Synthetic private reference reader",scope:"TENANT",tenantId,canAccessVereinsleitung:true}});
  for(const key of ["workspace.view","targets.view","tasks.view"]){const p=await db.permission.findUniqueOrThrow({where:{key}});await db.rolePermission.create({data:{roleId:role.id,permissionId:p.id}});}
  await db.user.create({data:{id:reader,tenantId,email:readerEmail,firstName:"Synthetic",lastName:"Reader",passwordHash:await hashPassword(password!)}});
  await db.tenantMembership.create({data:{tenantId,userId:reader,isActive:true}});
  await db.userRole.create({data:{tenantId,userId:reader,roleId:role.id}});
  await db.taskAssignee.create({data:{tenantId,taskId:task,userId:reader,assignedByUserId:userId}});
  const strategyApi=base+"/api/club-development/club-strategy/document-references",goalApi=base+"/api/targets/"+goal+"/documents";
  const strategyPage=base+"/vereinsleitung/club-entwicklung?strategyId="+strategy,goalPage=base+"/vereinsleitung/targets/"+goal,taskPage=base+"/dashboard/aufgaben/"+task;
  mkdirSync(out,{recursive:true});const browser=await chromium.launch({headless:true});
  try{
    for(const width of [1440,390]){
      const page=await browser.newPage({viewport:{width,height:900},locale:"de-CH",timezoneId:"Europe/Zurich"});
      page.setDefaultTimeout(30000);await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());await login(page);
      const denied=await page.request.post(strategyApi,{data:{clubStrategyId:strategy,kind:"SUPPORTING",documentId:doc,workspaceDocumentVersionId:blocked}});assert(!denied.ok());
      assert((await page.request.post(strategyApi,{data:{clubStrategyId:strategy,kind:"SUPPORTING",documentId:doc,workspaceDocumentVersionId:version}})).ok());
      const strategyRef=await db.clubStrategyDocumentReference.findFirstOrThrow({where:{tenantId,clubStrategyId:strategy}});
      await page.goto(strategyPage);const strategyLink=page.getByRole("link",{name:/Datei herunterladen: Synthetic Private Fixture/});await strategyLink.waitFor();await screenshot(page,"strategy-"+width);
      const strategyHref=await strategyLink.getAttribute("href");assert(strategyHref&&strategyHref.includes(strategyRef.id));
      await page.goto(goalPage);const goalPanel=page.getByTestId("goal-documents");await goalPanel.waitFor();
      await page.getByTestId("goal-documents-toggle").click();
      await goalPanel.getByRole("searchbox").fill("Synthetic Private Fixture");await goalPanel.getByRole("button",{name:"Suchen",exact:true}).click();
      await goalPanel.getByRole("radio",{name:"Synthetic Private Fixture · Version 1"}).check();
      await goalPanel.getByRole("button",{name:"Version verknüpfen"}).click();
      const goalLink=goalPanel.getByRole("link",{name:"Synthetic Private Fixture · Version 1 herunterladen"});await goalLink.waitFor();await screenshot(page,"goal-"+width);
      const goalHref=await goalLink.getAttribute("href");assert(goalHref);
      await page.goto(taskPage);const taskPanel=page.getByTestId("task-document-references");await taskPanel.waitFor();
      await page.getByTestId("task-document-link-open").click();await page.getByTestId("task-document-picker-search").fill("Synthetic Private Fixture");
      await page.getByTestId("task-document-picker-option-"+doc).click();await page.getByTestId("task-document-confirm").click();
      const taskLink=taskPanel.getByRole("link",{name:/Datei herunterladen: Synthetic Private Fixture/});await taskLink.waitFor();await screenshot(page,"task-"+width);
      const taskHref=await taskLink.getAttribute("href");assert(taskHref);
      const hrefs=[strategyHref,goalHref,taskHref];
      const before=storageReads;
      for(const href of hrefs){const response=await page.request.get(base+href);assert.equal(response.status(),200);assert.equal(await response.text(),content);assert(response.headers()["cache-control"].includes("no-store"));assert(response.headers()["content-disposition"].includes("attachment"));}
      assert.equal(storageReads,before+3);
      // Reclassified versions must stop before opening storage even when already linked.
      await db.workspaceDocumentVersionScan.update({where:{workspaceDocumentVersionId:version},data:{state:"INFECTED"}});
      try{for(const href of hrefs)assert.equal((await page.request.get(base+href)).status(),404);assert.equal(storageReads,before+3);}
      finally{await db.workspaceDocumentVersionScan.update({where:{workspaceDocumentVersionId:version},data:{state:"CLEAN"}});}
      // A visible business parent does not grant Workspace access.
      const restrictedPage=await browser.newPage({viewport:{width,height:900}});await login(restrictedPage,readerEmail);
      const owner=await db.person.create({data:{tenantId,firstName:"Synthetic",lastName:"Restricted owner "+width}});
      await db.workspaceAccessGrant.updateMany({where:{tenantId,documentId:doc},data:{subjectType:"PERSON",personId:owner.id}});
      try{for(const href of hrefs)assert.equal((await restrictedPage.request.get(base+href)).status(),404);assert.equal(storageReads,before+3);}
      finally{await db.workspaceAccessGrant.updateMany({where:{tenantId,documentId:doc},data:{subjectType:"ORGANISATION",personId:null}});await restrictedPage.close();}
      // Actual goal unlink button removes the relation only, and other references persist.
      await page.goto(goalPage);await page.getByRole("button",{name:"Verknüpfung entfernen: Synthetic Private Fixture"}).click();
      await page.getByText("Verknüpfung entfernt.",{exact:true}).waitFor();
      assert.equal(await db.targetDocumentReference.count({where:{tenantId,targetId:goal}}),0);
      assert.equal(await db.workspaceDocumentVersion.count({where:{id:version}}),1);
      assert.equal(await db.taskDocumentReference.count({where:{tenantId,taskId:task}}),1);
      await page.goto(taskPage);await page.getByRole("button",{name:"Verknüpfung entfernen",exact:true}).click();
      await page.getByTestId("task-document-references").getByText("Noch keine Dokumente verknüpft.").waitFor({state:"attached"});
      assert.equal(await db.taskDocumentReference.count({where:{tenantId,taskId:task}}),0);
      assert((await page.request.delete(strategyApi+"?clubStrategyId="+strategy+"&referenceId="+strategyRef.id)).ok());
      assert.equal(await db.clubStrategyDocumentReference.count({where:{tenantId,clubStrategyId:strategy}}),0);
      console.log("CR003 signed-in pinned download, revocation, unlink and file preservation PASS",width);await page.close();
    }
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{storage.closeAllConnections();storage.close();await db.$disconnect();await pool.end()});
