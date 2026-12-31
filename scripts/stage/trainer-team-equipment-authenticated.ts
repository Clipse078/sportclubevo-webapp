// Exact-candidate, signed-in browser verification. No operational DB or credentials.
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { chromium, type Page } from "playwright";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import type { Inventory } from "@/lib/club-operations/inventory";
import {hashPassword} from "@/lib/auth/password";
import {
  SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId,
} from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const base="http://127.0.0.1:3000";
const path="/dashboard/teams/eq-team/material";

const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV==="local" && process.env.CI==="true");
assertVerificationMutationAuthorized();
const dbUrl=assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL,dbUrl);
assert.equal(process.env.DIRECT_URL,dbUrl);
const pool=new Pool({connectionString:dbUrl});
const db=new PrismaClient({adapter:new PrismaPg(pool)});

async function login(page:Page, account:string){
  const csrf=await page.request.get(base+"/api/auth/csrf");
  assert(csrf.ok());
  const token=(await csrf.json()).csrfToken;
  const response=await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:token,email:account,password:password!,json:"true"}});
  assert(response.ok());
  const session=await page.request.get(base+"/api/auth/session");
  const body=await session.json();
  assert(body?.user?.email===account,"Expected real signed-in fixture account");
}
async function fit(page:Page,width:number){
  await page.setViewportSize({width,height:900});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"Horizontal overflow at "+width);
}

async function main(){
  const trainer="eq-trainer",email="eq-trainer@example.test",person="eq-person";
  const second="eq-other-trainer",secondEmail="eq-other@example.test",secondPerson="eq-other-person";
  const role=await db.role.create({data:{id:"eq-role",key:"eq-role",name:"Synthetic trainer",scope:"TENANT",tenantId}});
  const teamView=await db.permission.findUniqueOrThrow({where:{key:"teams.view"}});
  await db.rolePermission.create({data:{roleId:role.id,permissionId:teamView.id}});
  for(const [id,address,pid] of [[trainer,email,person],[second,secondEmail,secondPerson]]){
    await db.user.create({data:{id,email:address,firstName:"Synthetic",lastName:"Trainer",passwordHash:await hashPassword(password!),tenantId}});
    await db.tenantMembership.create({data:{tenantId,userId:id,isActive:true}});
    await db.userRole.create({data:{tenantId,userId:id,roleId:role.id}});
    await db.person.create({data:{id:pid,tenantId,userId:id,firstName:"Synthetic",lastName:"Trainer",isActive:true}});
  }
  await db.season.updateMany({where:{isActive:true},data:{isActive:false}});
  await db.season.create({data:{id:"eq-season",key:"eq-season",name:"Synthetic Equipment Season",isActive:true,startDate:new Date("2026-07-01"),endDate:new Date("2027-06-30")}});
  await db.season.create({data:{id:"eq-past",key:"eq-past",name:"Synthetic Previous Season",isActive:false,startDate:new Date("2025-07-01"),endDate:new Date("2026-06-30")}});
  for(const [id,name] of [["eq-team","Synthetic Own Team"],["eq-other-team","Synthetic Other Team"],["eq-empty-team","Synthetic Empty Team"]]){
    await db.team.create({data:{id,tenantId,slug:id,name,category:"JUNIOREN",isActive:true}});
    await db.teamSeason.create({data:{id:id+"-season",teamId:id,seasonId:"eq-season",displayName:"Synthetic Equipment Season"}});
  }
  await db.teamSeason.create({data:{id:"eq-team-past",teamId:"eq-team",seasonId:"eq-past",displayName:"Previous Season",status:"ARCHIVED"}});
  const allocation=await db.trainerTeamMember.create({data:{teamSeasonId:"eq-team-season",personId:person,status:"ACTIVE"}});
  await db.trainerTeamMember.create({data:{teamSeasonId:"eq-other-team-season",personId:secondPerson,status:"ACTIVE"}});
  await db.trainerTeamMember.create({data:{teamSeasonId:"eq-empty-team-season",personId:person,status:"ACTIVE"}});
  const stockBase={category:"Training",location:"PRIVATE STOCK LOCATION",note:"PRIVATE INTERNAL NOTE",minimum:0,archived:false,detail:"PRIVATE DETAIL"};
  const make=(title:string,holder:string,season:string,qty:number):Inventory=>({...stockBase,title,stock:{total:qty,repair:0,loans:{[holder]:qty}},lots:[{holder,quantity:qty,due:"2027-06-30",custody:{id:"custody-"+title.replace(/ /g,"-"),teamSeasonId:season,personId:person}}]});
  const mixed:Inventory={...stockBase,title:"Synthetic Training Balls",variant:"Size 4",stock:{total:20,repair:0,loans:{"team:eq-team":9,"team:eq-other-team":4,"person:private":1}},lots:[
    {holder:"team:eq-team",quantity:2,due:"2027-06-30",custody:{id:"eq-a",teamSeasonId:"eq-team-season",personId:person}},
    {holder:"team:eq-team",quantity:1,due:"2027-06-30",custody:{id:"eq-b",teamSeasonId:"eq-team-season",personId:person}},
    {holder:"team:eq-team",quantity:1,due:"",custody:{id:"eq-c",teamSeasonId:"eq-team-season",personId:person}},
    {holder:"team:eq-team",quantity:3,due:"2026-06-30",custody:{id:"eq-d",teamSeasonId:"eq-team-past",personId:person}},
    {holder:"team:eq-team",quantity:2,due:""},
    {holder:"team:eq-other-team",quantity:4,due:"2027-05-01",custody:{id:"eq-e",teamSeasonId:"eq-other-team-season",personId:secondPerson}},
    {holder:"person:private",quantity:1,due:"2027-06-30"}
  ]};
  const entries:[string,Inventory][]=[["eq-ball",mixed],["eq-other-private",make("PRIVATE OTHER EQUIPMENT","team:eq-other-team","eq-other-team-season",3)],["eq-past-private",make("PRIVATE PAST EQUIPMENT","team:eq-team","eq-team-past",2)],["eq-bib",make("Synthetic Own Bib","team:eq-team","eq-team-season",1)],["eq-sample",{...make("PRIVATE SAMPLE EQUIPMENT","team:eq-team","eq-team-season",1),sample:true}]];
  for(let n=1;n<=20;n++){const label=String(n).padStart(2,"0");entries.push(["eq-extra-"+label,make("Z Synthetic Extra "+label,"team:eq-team","eq-team-season",1)]);}
  for(const [id,body] of entries)await db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${tenantId},${id},'stock',1,${JSON.stringify(body)}::jsonb,${trainer},'Synthetic exact custody')`;
  const foreign="eq-foreign";
  await db.tenant.create({data:{id:foreign,key:foreign,name:"Synthetic foreign club"}});
  const foreignBody=make("PRIVATE FOREIGN EQUIPMENT","team:eq-team","eq-team-season",5);
  await db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${foreign},'eq-foreign-stock','stock',1,${JSON.stringify(foreignBody)}::jsonb,${trainer},'Synthetic foreign collision')`;
  const ledger=()=>db.$queryRaw`SELECT tenant,id,revision,kind,body FROM "ClubOperation" WHERE tenant IN (${tenantId},${foreign}) ORDER BY tenant,id,revision`;
  const before=await ledger();
  mkdirSync(".tmp/trainer-equipment-auth",{recursive:true});
  const browser=await chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH"});
    await page.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(page,email);await page.goto(base+path);
    const equipment=page.getByRole("region",{name:"Teambestand dieser Saison"});
    await equipment.waitFor();
    const balls=equipment.getByRole("listitem").filter({hasText:"Synthetic Training Balls"});
    await balls.getByText("4 Stück",{exact:true}).waitFor();
    await balls.getByText("3 · 30.06.2027",{exact:true}).waitFor();
    await balls.getByText("1 · Ohne Frist",{exact:true}).waitFor();
    await equipment.getByText("Synthetic Own Bib",{exact:true}).waitFor();
    assert.doesNotMatch(await page.content(),/PRIVATE (?:STOCK LOCATION|INTERNAL NOTE|DETAIL|OTHER EQUIPMENT|PAST EQUIPMENT|SAMPLE EQUIPMENT|FOREIGN EQUIPMENT)/);
    await equipment.getByLabel("Teambestand durchsuchen").fill("Own Bib");
    assert.equal(await equipment.getByRole("listitem").count(),1);
    await equipment.getByLabel("Teambestand durchsuchen").fill("");
    assert.equal(await equipment.getByRole("listitem").count(),20);
    await equipment.getByText("22 Artikel",{exact:true}).waitFor();
    await equipment.getByRole("button",{name:"Weiter",exact:true}).click();
    await equipment.getByText("Seite 2 von 2",{exact:true}).waitFor();
    assert.equal(await equipment.getByRole("listitem").count(),2);
    await equipment.getByText("Z Synthetic Extra 20",{exact:true}).waitFor();
    await equipment.getByRole("button",{name:"Zurück",exact:true}).click();
    await balls.getByText("4 Stück",{exact:true}).waitFor();
    for(const width of [1440,390]){await fit(page,width);await equipment.screenshot({path:".tmp/trainer-equipment-auth/own-"+width+".png"});}
    const other=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH"});
    await other.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(other,secondEmail);await other.goto(base+path);
    assert.equal(await other.getByRole("region",{name:"Teambestand dieser Saison"}).count(),0);
    await other.goto(base+"/dashboard/teams/eq-other-team/material");
    const otherRegion=other.getByRole("region",{name:"Teambestand dieser Saison"});
    await otherRegion.getByText("PRIVATE OTHER EQUIPMENT",{exact:true}).waitFor();
    await otherRegion.getByRole("listitem").filter({hasText:"Synthetic Training Balls"}).getByText("4 Stück",{exact:true}).waitFor();
    assert.equal(await otherRegion.getByText("Synthetic Own Bib",{exact:true}).count(),0);
    await page.goto(base+"/dashboard/teams/eq-empty-team/material");
    await equipment.getByText("Für diese Team-Saison ist kein Material mit eindeutiger Saisonzuordnung ausgegeben.",{exact:true}).waitFor();
    await page.goto(base+path);
    await equipment.getByText("Synthetic Own Bib",{exact:true}).waitFor();
    const corrupt={...entries.find(([id])=>id==="eq-bib")![1],archived:true};
    await db.$executeRaw`INSERT INTO "ClubOperation"(tenant,id,kind,revision,body,actor,action) VALUES(${tenantId},'eq-bib','stock',2,${JSON.stringify(corrupt)}::jsonb,${trainer},'Synthetic invalid fixture')`;
    await page.reload();await equipment.getByRole("alert").getByText(/Teambestand nicht verfügbar/).waitFor();
    await db.$executeRaw`DELETE FROM "ClubOperation" WHERE tenant=${tenantId} AND id='eq-bib' AND kind='stock' AND revision=2`;
    const override={tenantId,userId:trainer,permissionId:teamView.id};
    await db.userPermissionOverride.upsert({where:{tenantId_userId_permissionId:override},create:{...override,effect:"DENY"},update:{effect:"DENY"}});
    // A denied route may stream its redirect after the initial document loads.
    // Keep DENY active until the browser has actually left the team page.
    await Promise.all([
      page.waitForURL(url=>url.origin===base&&url.pathname==="/dashboard",{waitUntil:"load"}),
      page.reload(),
    ]);
    assert.equal(await equipment.count(),0);
    await db.userPermissionOverride.delete({where:{tenantId_userId_permissionId:override}});
    await page.goto(base+path);await equipment.getByText("Synthetic Own Bib",{exact:true}).waitFor();
    await db.trainerTeamMember.update({where:{id:allocation.id},data:{status:"INACTIVE"}});
    await page.reload();
    assert.equal(await equipment.count(),0);
    assert.deepEqual(await ledger(),before);
    console.log("PASS signed-in trainer own exact season equipment, current mixed lots and due dates, invalid archived custody fail closed and legacy/private/foreign exclusion, other trainer and fresh revoked assignment, read-only ledgers, desktop/mobile");
  }finally{await browser.close();}
}
main().catch(error=>{console.error(error);process.exitCode=1;}).finally(async()=>{await db.$disconnect();await pool.end();});
