// Real signed-in CR080 verification using the existing isolated PostgreSQL fixture.
import {mkdirSync} from "node:fs";
import assert from "node:assert/strict";
import {PrismaClient} from "@prisma/client";
import {PrismaPg} from "@prisma/adapter-pg";
import {Pool} from "pg";
import {chromium, type Page} from "playwright";
import {assertSafeVerificationDatabase, assertVerificationMutationAuthorized} from "@/lib/test/safe-verification-database";
import {hashPassword} from "@/lib/auth/password";
import {SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId} from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const base="http://127.0.0.1:3000", path="/dashboard/notifications";
const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV==="local" && process.env.CI==="true");
assertVerificationMutationAuthorized();
const url=assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL,url);
assert.equal(process.env.DIRECT_URL,url);
const pool=new Pool({connectionString:url});
const db=new PrismaClient({adapter:new PrismaPg(pool)});
const reader="req-notice-guardian", other="req-notice-other";
const account=(id:string)=>id+"@example.test";
async function login(page:Page,id:string){
  const csrf=await page.request.get(base+"/api/auth/csrf");assert(csrf.ok());
  const response=await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:(await csrf.json()).csrfToken,email:account(id),password:password!,json:"true"}});
  assert(response.ok());
  const session=await page.request.get(base+"/api/auth/session");
  assert.equal((await session.json())?.user?.email,account(id));
}
async function count(page:Page){
  const response=await page.request.get(base+"/api/notifications/summary?view=badge");
  assert(response.ok());return (await response.json()).unreadCount;
}
async function main(){
  const role=await db.role.create({data:{key:"req-notice-fixture-role",name:"Synthetic reader",scope:"TENANT",tenantId}});
  const permission=await db.permission.findUniqueOrThrow({where:{key:"workspace.view"}});
  await db.rolePermission.create({data:{roleId:role.id,permissionId:permission.id}});
  for(const id of [reader,other]){
    await db.user.create({data:{id,email:account(id),firstName:"Synthetic",lastName:"Reader",passwordHash:await hashPassword(password!),tenantId}});
    await db.tenantMembership.create({data:{tenantId,userId:id,isActive:true}});
    await db.userRole.create({data:{tenantId,userId:id,roleId:role.id}});
    await db.person.create({data:{id:id+"-person",tenantId,userId:id,firstName:"Synthetic",lastName:"Reader"}});
  }
  const child="req-notice-child";
  await db.person.create({data:{id:child,tenantId,firstName:"Synthetic",lastName:"Child",dateOfBirth:new Date("2014-01-01")}});
  await db.guardianRelationship.create({data:{tenantId,childPersonId:child,guardianPersonId:reader+"-person"}});
  for(const [id,person,status] of [["req-notice-active",child,"ACTIVE"],["req-notice-cancelled",child,"CANCELLED"],["req-notice-other-record",other+"-person","ACTIVE"]] as const){
    await db.requirement.create({data:{id,tenantId,title:"Synthetic requirement",status}});
    await db.requirementRecipient.create({data:{id:id+"-recipient",tenantId,requirementId:id,subjectPersonId:person}});
  }
  for(const [id,type,title,user,record,legacy,suffix] of [
    ["req-notice-assigned","REQUIREMENT_ASSIGNED","Synthetic assigned requirement",reader,"req-notice-active",true,""],
    ["req-notice-reminder","REQUIREMENT_REMINDER","Synthetic reminder requirement",reader,"req-notice-active",false,":2027-01-01T00:00:00.000Z"],
    ["req-notice-cancel","REQUIREMENT_CANCELLED","Synthetic cancelled requirement",reader,"req-notice-cancelled",true,""],
    ["req-notice-other-denied","REQUIREMENT_ASSIGNED","PRIVATE OTHER RECORD",reader,"req-notice-other-record",false,""],
    ["req-notice-other-owned","REQUIREMENT_ASSIGNED","Synthetic other account requirement",other,"req-notice-other-record",true,""],
  ] as const){
    const rid=record+"-recipient";
    await db.notification.create({data:{id,tenantId,recipientUserId:user,type,category:"REQUIREMENT",title,body:"Synthetic notice",entityType:"REQUIREMENT",entityId:record,requirementNoticeRecipientId:legacy?null:rid,href:"/wrong-stored-link",deduplicationKey:type+":"+rid+":"+user+suffix}});
    await db.notificationDelivery.create({data:{tenantId,notificationId:id,channel:"IN_APP",status:"SENT"}});
  }
  mkdirSync(".tmp/requirement-notice-auth",{recursive:true});
  const browser=await chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH"});
    await page.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(page,reader);await page.goto(base+path);
    const assigned=page.getByRole("link",{name:"Synthetic assigned requirement",exact:true});
    await assigned.waitFor();assert.equal(await assigned.getAttribute("href"),"/dashboard/aufgaben/anforderung/req-notice-active-recipient");
    await page.getByRole("link",{name:"Synthetic reminder requirement",exact:true}).waitFor();
    const cancel=page.getByRole("link",{name:"Synthetic cancelled requirement",exact:true});
    await cancel.waitFor();assert.equal(await cancel.getAttribute("href"),"/dashboard/aufgaben?bereich=meine");
    assert.doesNotMatch(await page.content(),/PRIVATE OTHER RECORD|wrong-stored-link/);
    assert.equal(await count(page),3);
    await page.getByRole("button",{name:"Als gelesen · Synthetic assigned requirement",exact:true}).click();
    await page.getByRole("button",{name:"Als ungelesen · Synthetic assigned requirement",exact:true}).waitFor();
    assert.equal(await count(page),2);
    await page.getByRole("button",{name:"Als ungelesen · Synthetic assigned requirement",exact:true}).click();
    await page.getByRole("button",{name:"Als gelesen · Synthetic assigned requirement",exact:true}).waitFor();
    assert.equal(await count(page),3);
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:900});assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1));
      await page.screenshot({path:".tmp/requirement-notice-auth/authorized-"+width+".png",fullPage:true});
    }
    const second=await browser.newPage({viewport:{width:390,height:900},locale:"de-CH"});
    await second.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(second,other);await second.goto(base+path);
    await second.getByRole("link",{name:"Synthetic other account requirement",exact:true}).waitFor();
    assert.equal(await count(second),1);assert.equal(await second.getByRole("link",{name:"Synthetic assigned requirement",exact:true}).count(),0);
    assert.equal((await second.request.patch(base+"/api/notifications/req-notice-assigned/read",{data:{read:true}})).status(),404);
    await db.guardianRelationship.deleteMany({where:{tenantId,guardianPersonId:reader+"-person",childPersonId:child}});
    await page.reload();assert.equal(await count(page),0);
    assert.equal(await assigned.count(),0);assert.equal(await page.getByRole("link",{name:"Synthetic reminder requirement",exact:true}).count(),0);
    assert.equal((await page.request.patch(base+"/api/notifications/req-notice-assigned/read",{data:{read:true}})).status(),404);
    assert.equal((await page.request.patch(base+"/api/notifications/req-notice-reminder/snooze",{data:{duration:"hour"}})).status(),404);
    assert.equal((await db.notification.findUniqueOrThrow({where:{id:"req-notice-assigned"}})).readAt,null);
    await page.screenshot({path:".tmp/requirement-notice-auth/revoked-390.png",fullPage:true});
    console.log("PASS signed-in requirement family: linked and legacy canonical links, exact 3→2→3→0 count, foreign account denial, current guardian revocation read/snooze denial, desktop/mobile. No outbound traffic.");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end();});
