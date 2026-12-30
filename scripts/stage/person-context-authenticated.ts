import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { hashPassword } from "@/lib/auth/password";
import { chromium, type Page } from "playwright";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId, SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email, SCE_DS2_07G_VERIFICATION_USER_ID as userId } from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const base="http://127.0.0.1:3000", out=".tmp/person-context-auth";
const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV==="local" && process.env.CI==="true");
assertVerificationMutationAuthorized();
const url=assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL,url);assert.equal(process.env.DIRECT_URL,url);
const pool=new Pool({connectionString:url});
const db=new PrismaClient({adapter:new PrismaPg(pool)});
const season="context-qa-season",unit="membership-qa-unit",team="membership-qa-team",teamSeason=team+"-season",foreign="membership-qa-foreign";
async function login(page:Page,loginEmail=email){
  const csrf=await page.request.get(base+"/api/auth/csrf");assert(csrf.ok());
  assert((await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:(await csrf.json()).csrfToken,email:loginEmail,password:password!,json:"true"}})).ok());
  assert.equal((await(await page.request.get(base+"/api/auth/session")).json()).user.email,loginEmail);
}
async function shot(page:Page,name:string){
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),"Overflow "+name);
  await page.screenshot({path:out+"/"+name+".png",fullPage:true});
}

async function main(){
 await db.tenant.create({data:{id:foreign,key:foreign,name:"Synthetic Foreign Context Club"}});
 await db.person.create({data:{id:foreign,tenantId:foreign,firstName:"Foreign",lastName:"Hidden Context",isActive:true}});
 const foreignTeam=foreign+"-team";
 await db.team.create({data:{id:foreignTeam,tenantId:foreign,name:"Private Foreign Team",slug:foreignTeam,category:"AKTIVE",ageGroup:"Aktive"}});
 await db.season.updateMany({where:{isActive:true},data:{isActive:false}});
 await db.season.create({data:{id:season,key:season,name:"Context Active Season",startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30"),isActive:true}});
 const old=season+"-old";
 await db.season.create({data:{id:old,key:old,name:"Context Historical Season",startDate:new Date("2025-07-01"),endDate:new Date("2026-06-30"),isActive:false}});
 await db.orgUnit.create({data:{id:unit,tenantId,key:unit,name:"Synthetic Context Unit"}});
 await db.team.create({data:{id:team,tenantId,name:"Synthetic Context Team",slug:team,category:"AKTIVE",ageGroup:"Aktive"}});
 await db.teamSeason.create({data:{id:teamSeason,teamId:team,seasonId:season,displayName:"Synthetic Context Team",status:"ACTIVE",websiteVisible:false,infoboardVisible:false}});
 await db.teamSeasonOrgUnit.create({data:{tenantId,teamSeasonId:teamSeason,orgUnitId:unit,isPrimary:true}});
 const person="context-fixture-person",name="Context Fixture",staff="context-fixture-staff",staffName="Context Staff";
 await db.person.createMany({data:[{id:person,tenantId,firstName:"Context",lastName:"Fixture",isActive:true,email:"private-context@example.test",phone:"0791112233"},{id:staff,tenantId,firstName:"Context",lastName:"Staff",isActive:true}]});
 await db.playerSquadMember.create({data:{teamSeasonId:teamSeason,personId:person,status:"ACTIVE",isWebsiteVisible:false}});
 await db.trainerTeamMember.create({data:{teamSeasonId:teamSeason,personId:staff,status:"ACTIVE",roleLabel:"Synthetic trainer",isWebsiteVisible:false}});
 await db.teamStaffAssignment.create({data:{teamSeasonId:teamSeason,personId:staff,role:"TRAINER",updatedBy:userId}});
 await db.personAssignment.createMany({data:[
   {tenantId,personId:person,orgUnitId:unit,seasonId:season,teamId:team,functionKey:"SPIELER"},
   {tenantId,personId:person,orgUnitId:unit,seasonId:old,teamId:team,functionKey:"FREIWILLIGER"},
   {tenantId,personId:person,orgUnitId:unit,seasonId:season,teamId:foreignTeam,functionKey:"PRAESIDENT"},
   {tenantId,personId:person,orgUnitId:unit,functionKey:"SCHIEDSRICHTER"}
 ]});
 const makeCategory=(name:string,legacyType:"ACTIVE_MEMBER"|"PASSIVE_MEMBER"|"OTHER")=>db.membershipCategory.create({data:{tenantId,name,normalizedName:name.toLowerCase(),colorHex:"#123456",legacyType}});
 const first=await makeCategory("Context Current One","ACTIVE_MEMBER"),second=await makeCategory("Context Current Two","PASSIVE_MEMBER"),future=await makeCategory("Context Future","OTHER"),ended=await makeCategory("Context History","OTHER");
 const date=(offset:number)=>{const d=new Date();d.setUTCDate(d.getUTCDate()+offset);return new Date(d.toISOString().slice(0,10))};
 await db.personMembership.createMany({data:[
   {tenantId,personId:person,categoryId:first.id,membershipType:first.legacyType,status:"ACTIVE",startsAt:date(-365),endsAt:date(365)},
   {tenantId,personId:person,categoryId:second.id,membershipType:second.legacyType,status:"ACTIVE",startsAt:date(-30)},
   {tenantId,personId:person,categoryId:future.id,membershipType:future.legacyType,status:"ACTIVE",startsAt:date(60)},
   {tenantId,personId:person,categoryId:ended.id,membershipType:ended.legacyType,status:"ENDED",startsAt:date(-730),endsAt:date(-400)}
 ]});
 const reader="context-reader",readerEmail=reader+"@example.test";
 const role=await db.role.create({data:{key:reader,name:"Synthetic Context Reader",scope:"TENANT",tenantId}});
 for(const key of ["workspace.view","teams.view"]){const perm=await db.permission.findUniqueOrThrow({where:{key}});await db.rolePermission.create({data:{roleId:role.id,permissionId:perm.id}})}
 await db.user.create({data:{id:reader,tenantId,email:readerEmail,firstName:"Context",lastName:"Reader",passwordHash:await hashPassword(password!)}});
 await db.tenantMembership.create({data:{tenantId,userId:reader,isActive:true}});await db.userRole.create({data:{tenantId,userId:reader,roleId:role.id}});
 mkdirSync(out,{recursive:true});const browser=await chromium.launch({headless:true});
 try{
  for(const width of [1440,390,360,430,1280,1920]){
   const page=await browser.newPage({viewport:{width,height:900},locale:"de-CH",timezoneId:"Europe/Zurich"});
   page.setDefaultTimeout(30000);await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());await login(page);
   await page.goto(base+"/dashboard/persons");await page.getByRole("textbox",{name:"Personen suchen"}).fill(name);
   const link=page.getByRole("link",{name:/Context Fixture/});await link.waitFor();
   const group=link.getByRole("group",{name:"Aktuelle Mitgliedschaften"});assert((await group.innerText()).includes("Context Current One"));assert((await group.innerText()).includes("Context Current Two"));
   assert.equal(await group.locator("time").count(),3);assert(!(await link.innerText()).includes("Context Future"));assert(!(await link.innerText()).includes("Context History"));assert(!(await link.innerText()).includes("Freiwillig"));assert(!(await link.innerText()).includes("Private Foreign Team"));assert(!(await link.innerText()).includes("Präsident"));
   await shot(page,"directory-"+width);
   const trigger=page.getByRole("button",{name:"Personenkarte für "+name,exact:true});
   if(width>=1280){await trigger.hover();}else{const box=await trigger.boundingBox();assert(box&&box.height>=43&&box.width>=43);await trigger.click()}
   const card=page.getByRole("dialog",{name,exact:true});await card.waitFor();
   const visible=await card.innerText();assert(visible.includes("Synthetic Context Team"));const club=await db.tenant.findUniqueOrThrow({where:{id:tenantId},select:{name:true}});assert(visible.includes(club.name));assert(!visible.includes("private-context@example.test"));assert(!visible.includes("0791112233"));assert(!visible.includes("Private Foreign Team"));await shot(page,"directory-card-"+width);
   await page.keyboard.press("Escape");await card.waitFor({state:"hidden"});
   await trigger.focus();
   await page.keyboard.press("Enter");
   await card.waitFor();

   await page.waitForFunction(() => document.activeElement?.closest('[role="dialog"]') != null);
   await page.keyboard.press("Escape");
   await card.waitFor({state:"hidden"});
   await page.waitForFunction(el => el === document.activeElement, await trigger.elementHandle());
   await page.goto(base+"/dashboard/persons/"+person);
   const memberships=page.getByRole("region",{name:"Mitgliedschaft",exact:true});await memberships.waitFor();
   for(const label of ["Context Current One","Context Current Two","Context Future","Context History"])await memberships.getByText(label,{exact:true}).waitFor();
   await shot(page,"person-"+width);
   await page.goto(base+"/dashboard/teams/"+team+"/kader");
   const playerTrigger=page.getByRole("button",{name:"Personenkarte für "+name,exact:true});await playerTrigger.click();
   const playerCard=page.getByRole("dialog",{name,exact:true});await playerCard.waitFor();assert((await playerCard.innerText()).includes("Synthetic Context Team"));assert(!(await playerCard.innerText()).includes("private-context@example.test"));await shot(page,"squad-card-"+width);
   await page.goto(base+"/dashboard/teams/"+team+"/trainerteam");
   const staffTrigger=page.getByRole("button",{name:"Personenkarte für "+staffName,exact:true});await staffTrigger.first().click();
   const staffCard=page.getByRole("dialog",{name:staffName,exact:true});await staffCard.waitFor();assert((await staffCard.innerText()).includes("Context Active Season"));assert((await staffCard.innerText()).includes("Synthetic Context Team"));await shot(page,"staff-card-"+width);
   await staffCard.getByRole("button",{name:"Personenkarte schliessen"}).click();
   if(await staffTrigger.count()>1){await staffTrigger.last().click();await staffCard.waitFor();await shot(page,"trainer-card-"+width)}
   await page.close();
  }
  const restricted=await browser.newPage({viewport:{width:390,height:900}});await restricted.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());await login(restricted,readerEmail);
  await restricted.goto(base+"/dashboard/teams/"+team+"/kader");await restricted.getByRole("button",{name:"Personenkarte für "+name,exact:true}).click();
  const box=restricted.getByRole("dialog",{name,exact:true});await box.waitFor();assert.equal(await box.getByRole("link",{name:"Profil öffnen"}).count(),0);assert(!(await box.innerText()).includes("private-context@example.test"));
  await restricted.close();
  console.log("Signed-in effective dates, current/foreign role separation, directory and roster cards, and restricted action denial PASS");
 }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{await db.$disconnect();await pool.end()});
