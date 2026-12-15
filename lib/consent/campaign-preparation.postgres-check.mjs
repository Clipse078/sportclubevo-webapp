import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {randomUUID} from "node:crypto";
import {PrismaClient} from "@prisma/client";
import {PrismaPg} from "@prisma/adapter-pg";
import pg from "pg";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {prepareConsentInvitationCampaign:prepare}=await import("./campaign-preparation.ts");
const {createClubImageTemplate:create}=await import("./club-image-template.ts");
const raw=process.env.CLUBCORNER_TEST_DATABASE_URL;
if(!raw)throw Error("Explicit disposable database required");
const url=new URL(raw);
if(!["localhost","127.0.0.1"].includes(url.hostname)||url.pathname!=="/clubcorner_test")throw Error("Local clubcorner_test only");
test("atomic preparation rolls back and concurrent same-key requests never produce a partial or duplicate campaign",async()=>{
 const pool=new pg.Pool({connectionString:raw}),db=new PrismaClient({adapter:new PrismaPg(pool)}),tenantId="campaign-ci-"+randomUUID();
 const actor=tenantId+"-staff",policy=tenantId+"-policy",parent=tenantId+"-parent",children=[tenantId+"-one",tenantId+"-two"];
 try{
  await db.tenant.create({data:{id:tenantId,key:tenantId,name:"Synthetic campaign CI"}});
  await db.person.createMany({data:[actor,parent,...children].map(id=>({id,tenantId,firstName:"Synthetic",lastName:"CI",email:id===parent?"synthetic@example.invalid":null}))});
  await db.guardianRelationship.createMany({data:children.map(childPersonId=>({tenantId,childPersonId,guardianPersonId:parent}))});
  const template=create({tenantId,versionId:policy},{clubName:"Synthetic",controller:"Synthetic",privacyNotice:"Synthetic",withdrawalInstructions:"Synthetic",officialChannels:"https://club.example"});
  await db.personConsentTemplateVersion.create({data:{id:policy,tenantId,locale:template.wording.locale,wordingJson:template.wording,wordingHash:template.wordingHash,status:"APPROVED",approvedByPersonId:actor,approvedAt:new Date()}});
  const campaignKey=randomUUID(),commands=children.map(subjectPersonId=>({tenantId,campaignKey,subjectPersonId,responderPersonId:parent,templateVersionId:policy,wordingHash:template.wordingHash,origin:"https://club.example",from:"Club <club@example.invalid>",expectedEmail:"synthetic@example.invalid"}));
  const deps={db,authorize:async()=>({tenantId,actorPersonId:actor}),now:()=>new Date(),encryptionKeyId:"ci",encryptionKey:()=>Buffer.alloc(32,29),deliveryEnabled:false,deliver:async()=>{throw Error("No mail allowed");}};
  await assert.rejects(prepare([commands[0],{...commands[1],expectedEmail:"wrong@example.invalid"}],deps),/recipient changed/);
  assert.equal(await db.consentInvitationDelivery.count({where:{tenantId}}),0);
  assert.equal(await db.personConsentInvitationLink.count({where:{tenantId}}),0);
  const results=await Promise.allSettled([prepare(commands,deps),prepare([...commands].reverse(),deps)]);
  assert.ok(results.some(result=>result.status==="fulfilled"));
  assert.equal((await prepare(commands,deps)).replayed,true);
  const rows=await db.consentInvitationDelivery.findMany({where:{tenantId}});
  assert.equal(rows.length,2);assert.equal(await db.personConsentInvitationLink.count({where:{tenantId}}),2);
  assert.ok(rows.every(row=>row.preparationSize===2&&row.preparationFingerprint===rows[0].preparationFingerprint&&row.attempts===0&&row.reviewedAt===null));
  await assert.rejects(prepare(commands.slice(0,1),deps));
  assert.equal(await db.consentInvitationDelivery.count({where:{tenantId}}),2);
 }finally{
  await db.consentInvitationDelivery.deleteMany({where:{tenantId}});
  await db.personConsentInvitationLink.deleteMany({where:{tenantId}});
  await db.guardianRelationship.deleteMany({where:{tenantId}});
  await db.personConsentTemplateVersion.deleteMany({where:{tenantId}});
  await db.person.deleteMany({where:{tenantId}});
  await db.tenant.deleteMany({where:{id:tenantId}});
  await db.$disconnect();await pool.end();
 }
});
