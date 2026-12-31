// Real Auth.js and PostgreSQL contract verification: only isolated local fixture.
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { chromium, type Page } from "playwright";
import { hashPassword } from "@/lib/auth/password";
import { client } from "../../apps/mobile/client.js";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId } from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const base="http://127.0.0.1:3000";
const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV==="local" && process.env.CI==="true");
assertVerificationMutationAuthorized();
const url=assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL,url);assert.equal(process.env.DIRECT_URL,url);
const pool=new Pool({connectionString:url});
const db=new PrismaClient({adapter:new PrismaPg(pool)});
async function actor(id:string,keys:string[],isPlayer=false){
  const role=await db.role.create({data:{key:id,name:"Synthetic "+id,scope:"TENANT",tenantId}});
  for(const key of new Set(["workspace.view",...keys])){
    const perm=await db.permission.findUniqueOrThrow({where:{key}});
    await db.rolePermission.create({data:{roleId:role.id,permissionId:perm.id}});
  }
  await db.user.create({data:{id,tenantId,email:id+"@example.test",firstName:"Synthetic",lastName:id,passwordHash:await hashPassword(password!)}});
  const membership=await db.tenantMembership.create({data:{tenantId,userId:id,isActive:true}});
  await db.userRole.create({data:{tenantId,userId:id,roleId:role.id}});
  const person=await db.person.create({data:{tenantId,userId:id,firstName:"Synthetic",lastName:id,isPlayer,isTrainer:!isPlayer,notes:"NEVER_DISCLOSE_PERSON_NOTE",phone:"private-phone"}});
  return {person,membership,role};
}
async function login(page:Page,id:string){
  const csrf=await page.request.get(base+"/api/auth/csrf");assert(csrf.ok());
  assert((await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:(await csrf.json()).csrfToken,email:id+"@example.test",password:password!,json:"true"}})).ok());
  const session=await(await page.request.get(base+"/api/auth/session")).json();
  assert.equal(session.user.id,id);assert.equal(session.user.activeTenantId,tenantId);
}
async function main(){
  const player="mobile-qa-player",coach="mobile-qa-coach",parent="mobile-qa-parent",ungranted="mobile-qa-ungranted",foreign="mobile-qa-foreign";
  const now=Date.now(),start=new Date(now+86400000*3),end=new Date(start.getTime()+3600000),date=new Date(start.toISOString().slice(0,10));
  await db.season.updateMany({where:{isActive:true},data:{isActive:false}});
  const season=await db.season.create({data:{key:"mobile-qa-current",name:"Synthetic Mobile Season",startDate:new Date(now-86400000*100),endDate:new Date(now+86400000*100),isActive:true}});
  const oldSeason=await db.season.create({data:{key:"mobile-qa-old",name:"Synthetic Old Season",startDate:new Date(now-86400000*400),endDate:new Date(now-86400000*101),isActive:false}});
  const [a,b,c,d]=await Promise.all([actor(player,["tasks.view"],true),actor(coach,["teams.view","trainings.view"]),actor(parent,[]),actor(ungranted,["teams.view"])]);
  await db.tenant.create({data:{id:foreign,key:foreign,name:"Synthetic Foreign Club"}});
  async function team(slug:string,owner=tenantId,seasonId=season.id){
    const t=await db.team.create({data:{tenantId:owner,name:slug,slug,category:"AKTIVE"}});
    const ts=await db.teamSeason.create({data:{teamId:t.id,seasonId,displayName:slug}});
    return {t,ts};
  }
  const t=await team("mobile-own-team"), sibling=await team("mobile-sibling-team"), old=await team("mobile-stale-team",tenantId,oldSeason.id), other=await team("mobile-foreign-team",foreign);
  const org=await db.orgUnit.create({data:{tenantId,key:"mobile-qa-org",name:"Synthetic Mobile Organisation"}});
  await db.teamSeasonOrgUnit.create({data:{tenantId,teamSeasonId:t.ts.id,orgUnitId:org.id,isPrimary:true}});
  for(const target of [t,old,other])await db.playerSquadMember.create({data:{teamSeasonId:target.ts.id,personId:a.person.id}});
  for(const personId of [b.person.id,d.person.id])await db.trainerTeamMember.create({data:{teamSeasonId:t.ts.id,personId}});
  await db.guardianRelationship.create({data:{tenantId,guardianPersonId:c.person.id,childPersonId:a.person.id,relationshipType:"FATHER"}});
  async function event(target:typeof t,title:string,owner=tenantId,reviewStage:"APPROVED"|"DRAFT"="APPROVED"){
    return db.event.create({data:{tenantId:owner,teamId:target.t.id,teamSeasonId:target.ts.id,seasonId:target.ts.seasonId,type:"MATCH",source:"MANUAL",reviewStage,title,startAt:start,endAt:end,remarks:"NEVER_DISCLOSE_EVENT_NOTE",location:"NEVER_DISCLOSE_ROOM"}});
  }
  const ownEvent=await event(t,"Own published match");
  await event(t,"Draft private",tenantId,"DRAFT");await event(sibling,"Sibling private");await event(old,"Stale private");await event(other,"Foreign private",foreign);
  await event(t,"Wrong tenant event",foreign);
  const series=await db.trainingSeries.create({data:{tenantId,teamSeasonId:t.ts.id,title:"Own approved training",startsAt:"10:00",endsAt:"11:00",timezone:"UTC",planningStage:"APPROVED"}});
  await db.trainingSession.create({data:{tenantId,teamSeasonId:t.ts.id,trainingSeriesId:series.id,date,weekday:"MONDAY",startAt:start,endAt:end,timezone:"UTC",overrideStartAt:new Date(start.getTime()+86400000),overrideEndAt:new Date(end.getTime()+86400000)}});
  const personal=await db.task.create({data:{tenantId,title:"Own assigned task",description:"NEVER_DISCLOSE_TASK_NOTE",visibilityScope:"ASSIGNEES_ONLY"}});
  const siblingTask=await db.task.create({data:{tenantId,title:"Sibling task",visibilityScope:"ASSIGNEES_ONLY"}});
  const contextual=await db.task.create({data:{tenantId,title:"Sensitive contextual task",contextType:"TARGET",contextId:"private",visibilityScope:"ASSIGNEES_ONLY"}});
  for(const [userId,taskId] of [[player,personal.id],[coach,siblingTask.id],[player,contextual.id]])await db.taskAssignee.create({data:{tenantId,userId,taskId}});
  const browser=await chromium.launch({headless:true});
  try{
    const anonymous=await browser.newPage();
    for(const path of ["club","work"])assert.equal((await anonymous.request.get(base+"/api/mobile/"+path)).status(),401);
    await anonymous.close();
    async function signed(id:string,width:number){
      const page=await browser.newPage({viewport:{width,height:900}});
      await page.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():r.abort());
      await login(page,id);
      return page;
    }
    async function work(page:Page){
      const res=await page.request.get(base+"/api/mobile/work");assert.equal(res.status(),200,await res.text());
      assert.match(res.headers()["cache-control"],/private, no-store/);
      const body=await res.json();
      assert.equal(body.tenantId,tenantId);assert.equal(body.contractVersion,1);
      assert.deepEqual(body.capabilities,{guardianSchedule:false,commands:false,readOnlyTasks:true});
      assert(body.items.every((x:{actions:unknown[]})=>x.actions.length===0));
      assert(!JSON.stringify(body).includes("NEVER_DISCLOSE"));
      return body;
    }
    for(const width of [1440,390]){
      const page=await signed(player,width);
      const brand=await page.request.get(base+"/api/mobile/club");assert(brand.ok(),await brand.text());
      const branded=await brand.json();assert.equal(branded.userId,player);assert.equal(branded.membership,a.membership.id);assert.equal(branded.id,tenantId);
      const body=await work(page);
      assert.deepEqual(body.items.map((x:{title:string})=>x.title).sort(),["Own approved training","Own assigned task","Own published match"]);
      assert(body.items.some((x:{title:string;startAt:string})=>x.title==="Own approved training"&&x.startAt===new Date(start.getTime()+86400000).toISOString()));
      assert.equal((await page.request.get(base+"/api/mobile/work?tenantId="+foreign)).status(),400);
      assert.equal((await page.request.get(base+"/api/mobile/club",{headers:{"sec-fetch-site":"cross-site"}})).status(),403);
      assert.equal((await page.request.post(base+"/api/mobile/work",{data:{id:"task:"+personal.id,action:"DONE",tenantId,userId:player,membership:a.membership.id,version:"x"}})).status(),405);
      assert.equal((await db.task.findUniqueOrThrow({where:{id:personal.id}})).status,"OPEN");
      // Exercise the actual shared client against the authenticated browser's transport.
      const api=client((async (remote:RequestInfo | URL,init?:RequestInit)=>{
        const local=base+new URL(String(remote)).pathname;
        const response=await page.request.fetch(local,{method:init?.method,headers:init?.headers as Record<string,string>,data:init?.body as string|undefined});
        return {ok:response.ok(),status:response.status(),url:String(remote),json:()=>response.json()} as Response;
      }) as typeof fetch);
      const loaded=await api.load(undefined, undefined);
      assert.equal(loaded.user.id,player);assert.equal(loaded.events.length,2);assert.equal(loaded.readOnlyTasks.length,1);assert.equal(loaded.inbox.length,0);
      await page.close();
    }
    const coachPage=await signed(coach,390);
    assert.deepEqual((await work(coachPage)).items.map((x:{title:string})=>x.title).sort(),["Own approved training","Own published match"]);
    const trainerView=await db.permission.findUniqueOrThrow({where:{key:"trainings.view"}});
    await db.rolePermission.deleteMany({where:{roleId:b.role.id,permissionId:trainerView.id}});
    assert.equal((await work(coachPage)).items.length,0);await coachPage.close();
    for(const actorId of [parent,ungranted]){
      const page=await signed(actorId,390);assert.equal((await work(page)).items.length,0);
      await page.close();
    }
    const revoked=await signed(player,390);
    await db.playerSquadMember.deleteMany({where:{teamSeasonId:t.ts.id,personId:a.person.id}});
    assert.deepEqual((await work(revoked)).items.map((x:{title:string})=>x.title),["Own assigned task"]);
    await db.taskAssignee.deleteMany({where:{tenantId,taskId:personal.id,userId:player}});
    assert.equal((await work(revoked)).items.length,0);
    await db.tenantMembership.update({where:{id:a.membership.id},data:{isActive:false}});
    for(const path of ["club","work"])assert([401,403].includes((await revoked.request.get(base+"/api/mobile/"+path)).status()));
    await revoked.close();
    assert.equal((await db.event.findUniqueOrThrow({where:{id:ownEvent.id}})).title,"Own published match");
    console.log("PASS: real Auth.js own account, brand, native client work reads, current roster, approved override time, exact trainer permission & organisation, no guardian inference, cross-tenant/draft/stale isolation, task and role revocation, commands disabled. Desktop and mobile request contexts.");
  }finally{await browser.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1}).finally(async()=>{await db.$disconnect();await pool.end()});
