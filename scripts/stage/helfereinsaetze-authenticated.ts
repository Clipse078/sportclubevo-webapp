// Exact-candidate, signed-in browser verification. No operational DB or credentials.
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { chromium, type Page } from "playwright";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { hashPassword } from "@/lib/auth/password";
import {
  SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId,
  SCE_DS2_07G_VERIFICATION_USER_ID as userId,
  SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email,
  SCE_DS2_07G_VERIFICATION_FIXTURE_IDS as ids,
} from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

import { PERMISSIONS } from "@/lib/permissions/permissions";
import { workflowRolePrerequisites } from "@/lib/permissions/workflow-role-prerequisites";

const base="http://127.0.0.1:3000";
const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV==="local" && process.env.CI==="true");
assertVerificationMutationAuthorized();
const dbUrl=assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL,dbUrl);
assert.equal(process.env.DIRECT_URL,dbUrl);
const pool=new Pool({connectionString:dbUrl});
const db=new PrismaClient({adapter:new PrismaPg(pool)});
const restricted="productivity-restricted@example.test";
const season="productivity-season";
const season2="productivity-season-previous";
const alpha="productivity-team-alpha";
const beta="productivity-team-beta";
const archived="productivity-team-archived";
const org="productivity-org";
async function login(page:Page, account:string){
  const csrf=await page.request.get(base+"/api/auth/csrf");
  assert(csrf.ok());
  const response=await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:(await csrf.json()).csrfToken,email:account,password:password!,json:"true"}});
  assert(response.ok());
  const body=await (await page.request.get(base+"/api/auth/session")).json();
  assert.equal(body?.user?.email,account,"Expected real signed-in fixture account");
}
async function fit(page:Page,width:number){
  await page.setViewportSize({width,height:900});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"Horizontal overflow at "+width);
}
async function main(){
  const permissions=[...workflowRolePrerequisites.rosterRead.keys,PERMISSIONS.USERS_MANAGE_MEMBERSHIPS,PERMISSIONS.PEOPLE_VIEW,PERMISSIONS.PEOPLE_MANAGE,PERMISSIONS.TEAMS_VIEW,PERMISSIONS.TEAMS_MANAGE,PERMISSIONS.COMMUNICATION_TEAM_VIEW,PERMISSIONS.COMMUNICATION_TEAM_SEND];
  for(const key of permissions){
    const p=await db.permission.findUniqueOrThrow({where:{key}});
    await db.rolePermission.createMany({data:[{roleId:ids.clubAdminRoleId,permissionId:p.id}],skipDuplicates:true});
  }
  await db.user.create({data:{id:"productivity-restricted",email:restricted,firstName:"Synthetic",lastName:"Restricted",passwordHash:await hashPassword(password!),tenantId}});
  await db.tenantMembership.create({data:{tenantId,userId:"productivity-restricted",isActive:true}});
  const role=await db.role.create({data:{key:"productivity-fixture-team-reader",name:"Synthetic team-only reader",scope:"TENANT",tenantId}});
  const teamsView=await db.permission.findUniqueOrThrow({where:{key:PERMISSIONS.TEAMS_VIEW}});
  await db.rolePermission.create({data:{roleId:role.id,permissionId:teamsView.id}});
  await db.userRole.create({data:{tenantId,userId:"productivity-restricted",roleId:role.id}});
  await db.season.updateMany({data:{isActive:false}});
  await db.season.createMany({data:[
    {id:season,isActive:true,key:season,name:"Synthetic current season",startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30")},
    {id:season2,key:season2,name:"Synthetic previous season",startDate:new Date("2025-07-01"),endDate:new Date("2026-06-30")},
  ]});
  await db.orgUnit.create({data:{id:org,tenantId,key:org,name:"Synthetic Juniors"}});
  await db.team.createMany({data:[
    {id:alpha,tenantId,slug:alpha,name:"Synthetic Alpha",category:"JUNIOREN",websiteVisible:true,infoboardVisible:true},
    {id:beta,tenantId,slug:beta,name:"Synthetic Beta",category:"JUNIOREN",websiteVisible:true,infoboardVisible:true},
    {id:archived,tenantId,slug:archived,name:"Synthetic Archived",category:"JUNIOREN",isActive:false,websiteVisible:true,infoboardVisible:true},
  ]});
  await db.teamSeason.createMany({data:[
    {id:alpha+"-s",teamId:alpha,seasonId:season,displayName:"Synthetic Alpha",websiteVisible:true,infoboardVisible:true},
    {id:beta+"-s",teamId:beta,seasonId:season,displayName:"Synthetic Beta",websiteVisible:false,infoboardVisible:true},
    {id:archived+"-s",teamId:archived,seasonId:season,displayName:"Synthetic Archived",websiteVisible:true,infoboardVisible:true},
    {id:beta+"-old",teamId:beta,seasonId:season2,displayName:"Synthetic Beta historical",websiteVisible:true,infoboardVisible:true},
  ]});
  await db.teamSeasonOrgUnit.create({data:{tenantId,teamSeasonId:alpha+"-s",orgUnitId:org,isPrimary:true}});
  await db.playerSquadMember.create({data:{teamSeasonId:alpha+"-s",personId:ids.personId,status:"ACTIVE"}});
  const conversation=await db.platformCommunicationConversation.create({data:{tenantId,teamId:alpha,contextKind:"TEAM"}});
  const message=await db.platformCommunication.create({data:{tenantId,conversationId:conversation.id,kind:"REQUEST",status:"PUBLISHED",publishedAt:new Date(),contextRef:{},subject:"ShiftFixture",bodyText:"Synthetic helpers",audienceSpecJson:{}}});
  const communicationId=message.id;
  const request=await db.platformCommunicationRequest.create({data:{tenantId,communicationId}});
  const slot=await db.platformCommunicationRequestSlot.create({data:{requestId:request.id,tenantId,label:"Grill",sortOrder:0,requiredCapacity:2}});
  await db.platformCommunicationRecipientSnapshot.create({data:{tenantId,communicationId,deliveryUserId:userId,subjectPersonId:ids.personId,channel:"IN_APP",audienceFingerprint:"synthetic",resolvedAt:new Date()}});

  const browser=await chromium.launch({headless:true});
  try {
    const page=await browser.newPage({locale:"de-CH"});
    await login(page,email);
    const target=base+"/dashboard/helfereinsaetze?team="+alpha+"";
    page.setDefaultTimeout(12000);
    for(const width of [1440,390,320]){
      await page.setViewportSize({width,height:900});
      const response=await page.goto(target);
      assert.equal(response?.status(),200);
      await page.getByRole("heading",{name:"Helfereinsätze",exact:true}).first().waitFor();
      await fit(page,width);
      await page.getByText("ShiftFixture",{exact:true}).first().waitFor();
      const claim=page.getByTestId("team-request-claim-"+slot.id);
      await claim.click();
      const cancel=page.getByTestId("team-request-unclaim-"+slot.id);
      await cancel.waitFor();
      await page.reload();
      page.once("dialog",d=>d.accept());
      await cancel.click();
      await claim.waitFor();
      assert.equal(await db.platformCommunicationRequestClaim.count({where:{slotId:slot.id}}),0);
      await fit(page,width);
      console.log("Verified signed-in helfereinsaetze",width);
    }
    const denied=await browser.newPage();
    await login(denied,restricted);
    await denied.goto(target);
    assert(!(await denied.locator("body").innerText()).includes("ShiftFixture"));
    console.log("Restricted team reader excluded");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{await db.$disconnect();await pool.end()});
