// Real signed-in CR080 verification using the existing isolated PostgreSQL fixture.
import {mkdirSync,readdirSync,readFileSync} from "node:fs";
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
const reader="cr080-fixture-reader", other="cr080-fixture-other";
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
  const role=await db.role.create({data:{key:"cr080-fixture-role",name:"Synthetic notification reader",scope:"TENANT",tenantId}});
  const permission=await db.permission.findUniqueOrThrow({where:{key:"workspace.view"}});
  await db.rolePermission.create({data:{roleId:role.id,permissionId:permission.id}});
  const taskView=await db.permission.findUniqueOrThrow({where:{key:"tasks.view"}});
  await db.rolePermission.create({data:{roleId:role.id,permissionId:taskView.id}});
  for(const id of [reader,other]){
    await db.user.create({data:{id,email:account(id),firstName:"Synthetic",lastName:"Notification reader",passwordHash:await hashPassword(password!),tenantId}});
    await db.tenantMembership.create({data:{tenantId,userId:id,isActive:true}});
    await db.userRole.create({data:{tenantId,userId:id,roleId:role.id}});
    await db.person.create({data:{id:id+"-person",tenantId,userId:id,firstName:"Synthetic",lastName:"Reader"}});
  }
  for(const [id,type,title,recipientUserId] of [
    ["cr080-assigned","TASK_ASSIGNED","Synthetic assignment",reader],
    ["cr080-mention","TASK_MENTION","Synthetic mention",reader],
    ["cr080-deadline","TASK_DUE_SOON","Synthetic deadline",reader],
    ["cr080-private","TASK_ASSIGNED","Synthetic other account",other],
  ] as const){
    const taskId=id+"-task";
    await db.task.create({data:{id:taskId,tenantId,title,visibilityScope:"ASSIGNEES_ONLY"}});
    await db.taskAssignee.create({data:{taskId,tenantId,userId:recipientUserId}});
    await db.notification.create({data:{id,tenantId,recipientUserId,type,category:"TASK",title,entityType:"TASK",entityId:taskId,taskNoticeTaskId:taskId,body:"Synthetic QA record",href:"/dashboard",deduplicationKey:id}});
    await db.notificationDelivery.create({data:{tenantId,notificationId:id,channel:"IN_APP",status:"SENT"}});
  }
  mkdirSync(".tmp/notification-inbox-auth",{recursive:true});
  const browser=await chromium.launch({headless:true});
  try{
    const readerContext=await browser.newContext({viewport:{width:1440,height:900},locale:"de-CH",timezoneId:"Europe/Zurich"});
    const page=await readerContext.newPage();
    page.setDefaultTimeout(30000);
    await page.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(page,reader);
    await page.goto(base+path);
    await page.getByRole("link",{name:"Synthetic assignment",exact:true}).waitFor();
    assert.equal(await count(page),3);
    await page.getByRole("status").filter({hasText:"3 ungelesen"}).waitFor();
    const sibling=await page.context().newPage();
    await sibling.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await sibling.goto(base+path);
    await sibling.getByRole("button",{name:"Als gelesen · Synthetic assignment",exact:true}).waitFor();
    await page.bringToFront();
    await page.getByRole("button",{name:"Als gelesen · Synthetic assignment",exact:true}).click();
    await page.getByRole("button",{name:"Als ungelesen · Synthetic assignment",exact:true}).waitFor();
    assert((await db.notification.findUniqueOrThrow({where:{id:"cr080-assigned"}})).readAt);
    assert.equal(await count(page),2);
    await sibling.bringToFront();
    await sibling.getByRole("button",{name:"Als ungelesen · Synthetic assignment",exact:true}).waitFor();
    await sibling.getByRole("status").filter({hasText:"2 ungelesen"}).waitFor();
    await page.bringToFront();
    await page.getByRole("button",{name:"Als ungelesen · Synthetic assignment",exact:true}).click();
    await page.getByRole("button",{name:"Als gelesen · Synthetic assignment",exact:true}).waitFor();
    assert.equal((await db.notification.findUniqueOrThrow({where:{id:"cr080-assigned"}})).readAt,null);
    assert.equal(await count(page),3);
    await sibling.bringToFront();
    await sibling.getByRole("button",{name:"Als gelesen · Synthetic assignment",exact:true}).waitFor();
    await sibling.getByRole("status").filter({hasText:"3 ungelesen"}).waitFor();
    await page.bringToFront();
    await page.getByRole("button",{name:"Aufgabe folgen · Synthetic assignment",exact:true}).click();
    await page.getByRole("button",{name:"Aufgabe nicht mehr folgen · Synthetic assignment",exact:true}).waitFor();
    assert.equal(await db.taskFollower.count({where:{tenantId,userId:reader,taskId:"cr080-assigned-task"}}),1);
    assert.equal(await count(page),3);
    await sibling.bringToFront();
    await sibling.getByRole("button",{name:"Aufgabe nicht mehr folgen · Synthetic assignment",exact:true}).waitFor();
    await page.bringToFront();
    await page.getByRole("button",{name:"Aufgabe nicht mehr folgen · Synthetic assignment",exact:true}).click();
    await page.getByRole("button",{name:"Aufgabe folgen · Synthetic assignment",exact:true}).waitFor();
    assert.equal(await db.taskFollower.count({where:{tenantId,userId:reader,taskId:"cr080-assigned-task"}}),0);
    await sibling.bringToFront();
    await sibling.getByRole("button",{name:"Aufgabe folgen · Synthetic assignment",exact:true}).waitFor();
    await sibling.close();
    await page.bringToFront();
    for(const width of [320,3440]){
      await page.setViewportSize({width,height:900});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"Horizontal overflow at "+width);
      assert(await page.getByRole("button",{name:"Aufgabe folgen · Synthetic assignment",exact:true}).isVisible());
    }
    await page.setViewportSize({width:1440,height:900});
    const filter=page.getByRole("navigation",{name:"Benachrichtigungen filtern"});
    const samples:number[]=[];
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:900});
      for(let repeat=0;repeat<5;repeat++){
        const start=performance.now();
        await filter.getByRole("link",{name:"Mir zugewiesen",exact:true}).click();
        await page.waitForURL(/view=assigned/);
        await page.getByRole("link",{name:"Synthetic assignment",exact:true}).waitFor();
        await filter.getByRole("link",{name:"Mir zugewiesen",exact:true}).getAttribute("aria-current").then(value=>assert.equal(value,"page"));
        assert.equal(await page.getByRole("link",{name:"Synthetic mention",exact:true}).count(),0);
        samples.push(performance.now()-start);
        await filter.getByRole("link",{name:"Erwähnungen",exact:true}).click();
        await page.waitForURL(/view=mentions/);
        await page.getByRole("link",{name:"Synthetic mention",exact:true}).waitFor();
      }
      assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"Horizontal overflow at "+width);
      await page.screenshot({path:".tmp/notification-inbox-auth/mentions-"+width+".png",fullPage:true});
      await filter.getByRole("link",{name:"Mir zugewiesen",exact:true}).click();
      await page.getByRole("link",{name:"Synthetic assignment",exact:true}).waitFor();
      await page.screenshot({path:".tmp/notification-inbox-auth/assigned-"+width+".png",fullPage:true});
    }
    await page.locator("#notification-list summary").click();
    await page.getByRole("button",{name:"1 Stunde · Synthetic assignment"}).click();
    await page.getByText("Keine Zuweisungsbenachrichtigungen vorhanden.").waitFor();
    assert.equal(await count(page),2);
    await filter.getByRole("link",{name:"Später",exact:true}).click();
    await page.getByRole("button",{name:"Jetzt anzeigen · Synthetic assignment"}).waitFor();
    await page.screenshot({path:".tmp/notification-inbox-auth/later-390.png",fullPage:true});
    await page.getByRole("button",{name:"Jetzt anzeigen · Synthetic assignment"}).click();
    await page.getByText("Keine zurückgestellten Benachrichtigungen.").waitFor();
    assert.equal(await count(page),3);
    await filter.getByRole("link",{name:"Alle",exact:true}).click();
    await page.getByRole("link",{name:"Synthetic deadline",exact:true}).waitFor();
    const readResponse=page.waitForResponse(response=>response.url().endsWith("/api/notifications/cr080-deadline/read") && response.request().method()==="PATCH");
    await page.getByRole("link",{name:"Synthetic deadline",exact:true}).click();
    assert((await readResponse).ok());
    await page.waitForURL(base+"/dashboard");
    assert.equal(await count(page),2);
    await page.goto(base+path);
    await page.getByRole("status").filter({hasText:"2 ungelesen"}).waitFor();
    // Direct settings entry from the inbox, using the same own-account permissions.
    await page.getByRole("link",{name:"Benachrichtigungseinstellungen",exact:true}).click();
    await page.waitForURL(url=>url.pathname==="/dashboard/account"&&url.searchParams.get("bereich")==="mitteilungen");
    await page.locator("#notification-preferences").waitFor({state:"visible"});
    await page.getByRole("switch",{name:"In-App für Anforderung geändert",exact:true}).waitFor();
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"Settings horizontal overflow");
    await page.screenshot({path:".tmp/notification-inbox-auth/settings-390.png",fullPage:true});
    await page.goto(base+path);
    await page.getByRole("status").filter({hasText:"2 ungelesen"}).waitFor();
    const second=await browser.newPage({viewport:{width:390,height:900},locale:"de-CH"});
    await second.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(second,other);
    await second.goto(base+path);
    await second.getByRole("link",{name:"Synthetic other account",exact:true}).waitFor();
    assert.equal(await second.getByRole("link",{name:"Synthetic assignment",exact:true}).count(),0);
    assert.equal((await second.request.patch(base+"/api/notifications/cr080-assigned/snooze",{data:{duration:"hour"}})).status(),404);
    assert.equal(await count(second),1);
    await db.taskAssignee.deleteMany({where:{tenantId,taskId:"cr080-assigned-task",userId:reader}});
    await page.reload();
    await page.getByRole("link",{name:"Synthetic mention",exact:true}).waitFor();
    assert.equal(await page.getByRole("link",{name:"Synthetic assignment",exact:true}).count(),0);
    assert.equal(await count(page),1);
    assert.equal((await page.request.patch(base+"/api/notifications/cr080-assigned/read",{data:{read:true}})).status(),404);
    assert.equal((await page.request.patch(base+"/api/notifications/cr080-assigned/snooze",{data:{duration:"hour"}})).status(),404);
    const sorted=samples.sort((a,b)=>a-b);
    console.log(JSON.stringify({label:"candidate only; local signed-in lab; not a release score",n:sorted.length,p75Ms:sorted[Math.ceil(sorted.length*.75)-1],maxMs:sorted.at(-1)}));
    console.log("Authenticated desktop/mobile filters, snooze 3→2→3, read-on-open, foreign recipient and live task unassignment denial passed.");
    // Synthetic-only screenshot transport for independent review if the local executor is disconnected.
    for(const name of readdirSync(".tmp/notification-inbox-auth").filter(name=>name.endsWith(".png"))){
      const encoded=readFileSync(".tmp/notification-inbox-auth/"+name).toString("base64");
      for(let offset=0;offset<encoded.length;offset+=8000) console.log("CR080_SCREENSHOT:"+name+":"+offset+":"+encoded.slice(offset,offset+8000));
    }
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end()});
