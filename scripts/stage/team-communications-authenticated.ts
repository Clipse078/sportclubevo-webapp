// Signed-in feature/security verification using only the disposable local database.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { chromium, type Page } from "playwright";
import { hashPassword } from "@/lib/auth/password";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId, SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email, SCE_DS2_07G_VERIFICATION_USER_ID as userId } from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";
import { workflowRolePrerequisites } from "@/lib/permissions/workflow-role-prerequisites";
import { PERMISSIONS } from "@/lib/permissions/permissions";

const base = "http://127.0.0.1:3000", out = ".tmp/team-communications-auth";
const password = process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV === "local" && process.env.CI === "true");
assertVerificationMutationAuthorized();
const url = assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL, url); assert.equal(process.env.DIRECT_URL, url);
const pool = new Pool({connectionString:url});
const db = new PrismaClient({adapter:new PrismaPg(pool)});
const id = "communication-qa-team", season = "communication-qa-season", docId = "communication-qa-doc";
const reader = "communication-qa-reader", sender = "communication-qa-sender", recipient = "communication-qa-recipient", trainer = "communication-qa-trainer";
const subject = "Synthetic private announcement", body = "Synthetic communication workspace draft — not a real message.";
const path = "/dashboard/teams/"+id+"/kommunikation";
async function login(page: Page, loginEmail = email) {
  const csrf = await page.request.get(base+"/api/auth/csrf"); assert(csrf.ok());
  assert((await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:(await csrf.json()).csrfToken,email:loginEmail,password:password!,json:"true"}})).ok());
  assert.equal((await(await page.request.get(base+"/api/auth/session")).json()).user.email,loginEmail);
}
async function actor(id: string, keys: string[]) {
  const role = await db.role.create({data:{key:id,name:"Synthetic "+id,scope:"TENANT",tenantId}});
  for (const key of new Set(["workspace.view",...workflowRolePrerequisites.rosterRead.keys,...keys])) {
    const permission = await db.permission.findUniqueOrThrow({where:{key}});
    await db.rolePermission.create({data:{roleId:role.id,permissionId:permission.id}});
  }
  await db.user.create({data:{id,tenantId,email:id+"@example.test",firstName:"Synthetic",lastName:id,passwordHash:await hashPassword(password!)}});
  await db.tenantMembership.create({data:{tenantId,userId:id,isActive:true}});
  await db.userRole.create({data:{tenantId,userId:id,roleId:role.id}});
}
async function main() {
  await db.season.updateMany({where:{isActive:true},data:{isActive:false}});
  await db.season.create({data:{id:season,key:season,name:"Synthetic Current Season",startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30"),isActive:true}});
  for (const team of [id,id+"-sibling"]) {
    await db.team.create({data:{id:team,tenantId,name:team===id?"Synthetic Red":"Synthetic Sibling",slug:team,category:"AKTIVE",ageGroup:"Aktive"}});
    await db.teamSeason.create({data:{id:team+"-current",teamId:team,seasonId:season,displayName:team===id?"Synthetic Red":"Synthetic Sibling",status:"ACTIVE",websiteVisible:false}});
  }
  await db.teamDocument.create({data:{id:docId,tenantId,teamId:id,title:"Synthetic private team document",storageKey:"no-external-storage",originalFilename:"synthetic.pdf",mimeType:"application/pdf",sizeBytes:100,uploadedByUserId:userId}});
  await actor(reader,[PERMISSIONS.COMMUNICATION_TEAM_VIEW]);
  await actor(sender,[PERMISSIONS.COMMUNICATION_TEAM_SEND]);
  await actor(recipient,[PERMISSIONS.COMMUNICATION_TEAM_VIEW]);
  await db.person.create({data:{id:recipient+"-person",tenantId,userId:recipient,firstName:"Synthetic",lastName:"Adult",isPlayer:true,isActive:true,dateOfBirth:new Date("1990-01-01")}});
  await db.playerSquadMember.create({data:{teamSeasonId:id+"-current",personId:recipient+"-person",status:"ACTIVE"}});
  await actor(trainer,[PERMISSIONS.COMMUNICATION_TEAM_VIEW]);
  await db.person.create({data:{id:trainer+"-person",tenantId,userId:trainer,firstName:"Synthetic",lastName:"Trainer",isTrainer:true,isActive:true,dateOfBirth:new Date("1990-01-01")}});
  await db.trainerTeamMember.create({data:{teamSeasonId:id+"-current",personId:trainer+"-person",status:"ACTIVE"}});
  mkdirSync(out,{recursive:true});
  const browser=await chromium.launch({headless:true});
  try {
    async function newPage(loginEmail: string) {
      const page=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH",timezoneId:"Europe/Zurich"});
      page.setDefaultTimeout(30000);
      await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
      await login(page,loginEmail);
      await page.goto(base+path);
      return page;
    }
    const page=await newPage(email);
    const mode=page.getByTestId("team-comm-mode-announcement");
    await mode.click();
    await page.getByTestId("team-workspace-subject").fill(subject);
    await page.getByTestId("team-workspace-body").fill(body);
    await page.getByTestId("team-workspace-audience-select").selectOption("PLAYERS");
    await page.getByRole("switch",{name:"Bestätigung erforderlich"}).click();
    await page.getByTestId("team-workspace-save").click();
    await page.getByTestId("team-workspace-save-result").waitFor();
    const draft=await db.platformCommunication.findFirstOrThrow({where:{tenantId,createdByUserId:userId,subject,status:"DRAFT"}});
    assert.equal(draft.bodyText,body);assert(draft.acknowledgementRequired);
    assert.equal(await db.platformCommunicationRecipientSnapshot.count({where:{communicationId:draft.id}}),0);
    const shared=await page.request.get(base+"/api/teams/"+id+"/communications");assert(shared.ok());
    assert(!(await shared.text()).includes(subject),"Draft leaked through shared API");
    await page.reload();
    await mode.click();
    await page.getByTestId("team-workspace-draft-"+draft.id).click();
    assert.equal(await page.getByTestId("team-workspace-body").inputValue(),body);
    assert.equal(await page.getByTestId("team-workspace-audience-select").inputValue(),"PLAYERS");
    const publish=page.getByTestId("team-workspace-publish");
    assert(await publish.isDisabled());
    async function preview(preset: string, expected: number) {
      await page.getByTestId("team-workspace-audience-select").selectOption(preset);
      await page.getByTestId("team-workspace-preview").click();
      await page.waitForFunction(()=> {
        const count=document.querySelector('[data-testid="team-workspace-audience-count"]')?.textContent;
        return !!count && /^\d+$/.test(count) || !!document.querySelector('[data-testid="team-workspace-formal-composer"] [role="alert"]');
      });
      const count=await page.getByTestId("team-workspace-audience-count").textContent();
      const error=await page.getByTestId("team-workspace-formal-composer").getByRole("alert").allTextContents();
      assert.equal(count,String(expected),preset+" preview: "+JSON.stringify(error));
    }
    await preview("TRAINERS_STAFF",1);
    await preview("ALL",2);
    await preview("PLAYERS",1);
    assert(await publish.isEnabled());
    for(const width of [1920,1440,1280,430,390,360]){
      await page.setViewportSize({width,height:900});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Overflow "+width);
      await page.screenshot({path:out+"/communication-"+width+".png",fullPage:true});
    }
    await page.setViewportSize({width:1440,height:900});
    await page.getByTestId("team-workspace-document-"+docId).click();
    await page.getByTestId("team-document-details-title").filter({hasText:"Synthetic private team document"}).first().waitFor();
    await page.goto(base+path);
    await mode.click();
    await page.getByTestId("team-workspace-draft-"+draft.id).click();
    const read=await newPage(reader+"@example.test");
    await read.getByTestId("team-workspace-formal-composer").waitFor({state:"detached"});
    assert.equal(await read.getByTestId("team-workspace-documents").count(),0);
    assert(!(await read.locator("body").innerText()).includes(subject));
    const readShared=await read.request.get(base+"/api/teams/"+id+"/communications");assert(readShared.ok());
    assert(!(await readShared.text()).includes(subject));
    await read.goto(base+"/dashboard/teams/"+id+"/dokumente?documentId="+docId);
    assert.equal(await read.getByTestId("team-document-details-title").count(),0);
    await read.close();
    const other=await newPage(sender+"@example.test");
    await other.getByTestId("team-comm-mode-announcement").click();
    await other.getByTestId("team-workspace-formal-composer").waitFor();
    assert.equal(await other.getByTestId("team-workspace-draft-"+draft.id).count(),0);
    assert.equal(await other.getByTestId("team-workspace-documents").count(),0);
    await other.close();
    await preview("PLAYERS",1);
    await publish.click();
    await page.waitForTimeout(1500);
    const published=await db.platformCommunication.findUniqueOrThrow({where:{id:draft.id}});
    assert.equal(published.status,"PUBLISHED");
    const snapshots=await db.platformCommunicationRecipientSnapshot.findMany({where:{communicationId:draft.id}});
    assert.deepEqual([...new Set(snapshots.map(row=>row.deliveryUserId))],[recipient]);
    await page.close();
    console.log("PASS: persisted private drafts, real audience preview, protected documents, sender isolation, local-only publish and six widths.");
  } finally { await browser.close(); }
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end();});
