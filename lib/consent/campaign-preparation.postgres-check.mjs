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
const {withSyntheticCampaignRollback}=await import("./campaign-preparation-test-retry.mjs");
const raw=process.env.CLUBCORNER_TEST_DATABASE_URL;
if(!raw)throw Error("Explicit disposable database required");
const url=new URL(raw);
if(!["localhost","127.0.0.1"].includes(url.hostname)||url.pathname!=="/clubcorner_test")throw Error("Local clubcorner_test only");
test("atomic preparation rolls back and concurrent same-key requests never produce a partial or duplicate campaign",async t=>{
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
  // Force one genuine PostgreSQL serialization abort after both unsent rows
  // and links were created, then require a fresh transaction to reconstruct them.
  const retryKey=randomUUID(),retryCommands=commands.map(command=>({...command,campaignKey:retryKey}));
  let retryAttempts=0,injected=false;
  const retryDb={$transaction:(work,options)=>db.$transaction(async tx=>{
   retryAttempts++;
   assert.equal(await tx.consentInvitationDelivery.count({where:{tenantId,campaignKey:retryKey}}),0);
   const result=await work(tx);
   assert.equal(await tx.consentInvitationDelivery.count({where:{tenantId,campaignKey:retryKey}}),2);
   if(!injected){
    injected=true;
    await tx.$executeRaw`DO $$ BEGIN RAISE EXCEPTION 'Synthetic campaign serialization abort' USING ERRCODE = '40001'; END $$`;
   }
   return result;
  },options)};
  assert.deepEqual(await prepare(retryCommands,{...deps,db:retryDb}),{campaignKey:retryKey,prepared:2,replayed:false});
  assert.ok(injected&&retryAttempts>=2&&retryAttempts<=3);
  const retried=await db.consentInvitationDelivery.findMany({where:{tenantId,campaignKey:retryKey},select:{invitationId:true,attempts:true,state:true}});
  assert.equal(retried.length,2);assert.ok(retried.every(row=>row.attempts===0&&row.state==="PREPARED"));
  assert.equal(await db.personConsentInvitationLink.count({where:{tenantId}}),2);
  assert.equal((await prepare(retryCommands,deps)).replayed,true);
  await db.consentInvitationDelivery.deleteMany({where:{tenantId,campaignKey:retryKey}});
  await db.personConsentInvitationLink.deleteMany({where:{tenantId,id:{in:retried.map(row=>row.invitationId)}}});
  assert.equal(await db.personConsentInvitationLink.count({where:{tenantId}}),0);
  t.diagnostic("Unsent preparation rebuilt after genuine PostgreSQL serialization abort: "+retryAttempts+" attempts");
  const results=await Promise.allSettled([prepare(commands,deps),prepare([...commands].reverse(),deps)]);
  assert.ok(results.some(result=>result.status==="fulfilled"));
  assert.equal((await prepare(commands,deps)).replayed,true);
  const rows=await db.consentInvitationDelivery.findMany({where:{tenantId}});
  assert.equal(rows.length,2);assert.equal(await db.personConsentInvitationLink.count({where:{tenantId}}),2);
  assert.ok(rows.every(row=>row.preparationSize===2&&row.preparationFingerprint===rows[0].preparationFingerprint&&row.attempts===0&&row.reviewedAt===null));
  await assert.rejects(prepare(commands.slice(0,1),deps));
  assert.equal(await db.consentInvitationDelivery.count({where:{tenantId}}),2);

  // Roll back the entire lifecycle so immutable approval history never needs deleting.
  const {loadConsentCampaignQueue:load}=await import("./campaign-queue-review.ts");
  const {approveConsentInvitationCampaign:approve}=await import("./campaign-approval.ts");
  const {cancelConsentInvitationCampaign:cancel}=await import("./campaign-cancellation.ts");
  const approvalAttempts=await withSyntheticCampaignRollback(db,async(tx,_markHandoff,scope)=>{
   let now=new Date();
   const config={origin:commands[0].origin,from:commands[0].from,templateVersionId:policy,templateWordingHash:template.wordingHash,encryptionKey:deps.encryptionKey};
   const queue=()=>load(tenantId,campaignKey,config,tx,now);
   const state=await queue();
   const action={tenantId,campaignKey,expectedFingerprint:state.fingerprint,requestKey:randomUUID()};
   const scoped={...deps,db:scope.db,now:()=>now};
   await assert.rejects(approve(action,config,{...scoped,authorize:async()=>null}),/denied/);
   assert.ok(state.items.every(item=>!item.reviewed));
   const first=await approve(action,config,scoped);
   assert.equal(first.replayed,false);
   assert.equal(first.approvedUntil.getTime(),now.getTime()+1800000);
   now=new Date(first.approvedUntil.getTime()-1);
   assert.ok((await queue()).items.every(item=>item.reviewed));
   now=new Date(first.approvedUntil);
   assert.ok((await queue()).items.every(item=>!item.reviewed));
   const retry=await approve(action,config,scoped);
   assert.equal(retry.replayed,true);
   assert.deepEqual(retry.approvedUntil,first.approvedUntil);
   assert.ok((await queue()).items.every(item=>!item.reviewed));
   const renewal=await approve({...action,requestKey:randomUUID()},config,scoped);
   assert.equal(renewal.replayed,false);
   assert.ok((await queue()).items.every(item=>item.reviewed));
   assert.equal((await cancel(action,scoped)).cancelled,2);
   assert.equal((await cancel(action,scoped)).replayed,true);
   const events=await tx.consentCampaignAuditEvent.findMany({where:{tenantId,campaignKey}});
   assert.deepEqual(events.map(e=>e.kind).sort(),["APPROVED","APPROVED","CANCELLED"]);
   assert.ok(events.every(e=>e.actorPersonId===actor&&e.deliveryCount===2));
   const cancelled=await tx.consentInvitationDelivery.findMany({where:{tenantId,campaignKey}});
   assert.equal(cancelled.length,2);
   for(const row of cancelled){
    assert.equal(row.state,"CANCELLED");assert.equal(row.attempts,0);
    assert.deepEqual(row.envelopeJson,{});assert.equal(row.reviewedAt,null);
   }
   assert.equal(await tx.personConsentInvitationLink.count({where:{tenantId,revokedAt:{not:null}}}),2);
  });
  if(approvalAttempts>1)t.diagnostic("Approval lifecycle restarted after confirmed rollback: "+approvalAttempts+" attempts");
  assert.equal(await db.consentCampaignAuditEvent.count({where:{tenantId}}),0);
  assert.equal(await db.consentInvitationDelivery.count({where:{tenantId,state:"PREPARED",attempts:0}}),2);

  // Two fictional subjects share a mailbox. Only the unanswered subject may reach the fake handoff.
  const {sendConsentInvitationDelivery:send}=await import("./invitation-outbox.ts");
  const {recordConsentSubmission:submit}=await import("./write-service.ts");
  const {clubImageSelections}=await import("./club-images.ts");
  const responseAttempts=await withSyntheticCampaignRollback(db,async(tx,markHandoff,scope)=>{
   let now=new Date();
   const config={origin:commands[0].origin,from:commands[0].from,templateVersionId:policy,templateWordingHash:template.wordingHash,encryptionKey:deps.encryptionKey};
   const state=await load(tenantId,campaignKey,config,tx,now);
   const scoped={...deps,db:scope.db,now:()=>now};
   await approve({tenantId,campaignKey,expectedFingerprint:state.fingerprint,requestKey:randomUUID()},config,scoped);
   // Explicit fictional verified evidence, never a public verification bypass.
   const proof=await tx.personConsentAuthorityEvidence.create({data:{id:randomUUID(),tenantId,subjectPersonId:children[0],actorPersonId:parent,templateVersionId:policy,wordingHash:template.wordingHash,authorityPolicyId:"synthetic-ci",verificationMethod:"synthetic-ci",verificationReferenceHash:"b".repeat(64),verifiedAt:now,validUntil:new Date(now.getTime()+600000),verifiedByPersonId:actor}});
   await submit({tenantId,personId:children[0],templateVersionId:policy,wordingHash:template.wordingHash,authorityEvidenceId:proof.id,requestKey:randomUUID(),selections:clubImageSelections("DENIED")},{...scoped,authorize:async()=>({tenantId,actorPersonId:parent})});
   let handoffs=0;
   const fake={...scoped,deliveryEnabled:true,reviewFingerprint:state.fingerprint,deliver:async mail=>{
    markHandoff();handoffs++;assert.equal(mail.to,"synthetic@example.invalid");return {providerMessageId:"synthetic-no-provider"};
   }};
   const answered=state.items.find(item=>item.subject.id===children[0]),unanswered=state.items.find(item=>item.subject.id===children[1]);
   assert.ok(answered&&unanswered);
   assert.equal((await send(tenantId,answered.id,fake)).state,"HELD");
   assert.equal(handoffs,0);
   const held=await tx.consentInvitationDelivery.findUnique({where:{id:answered.id}});
   assert.equal(held.state,"HELD");assert.equal(held.attempts,0);assert.equal(held.leaseToken,null);
   // After review expiry, the durable response-held row remains excluded from the
   // renewed audit, without weakening the existing same-subject send guard.
   now=new Date(now.getTime()+31*60000);
   const stale=await load(tenantId,campaignKey,config,tx,now);
   assert.equal(stale.items.find(item=>item.id===answered.id).state,"ANSWERED");
   assert.equal(stale.items.find(item=>item.id===unanswered.id).reviewed,false);
   const renewalKey=randomUUID();
   await approve({tenantId,campaignKey,expectedFingerprint:state.fingerprint,requestKey:renewalKey},config,scoped);
   const renewal=await tx.consentCampaignAuditEvent.findUnique({where:{tenantId_campaignKey_requestKey:{tenantId,campaignKey,requestKey:renewalKey}}});
   assert.deepEqual(renewal.deliveryIdsJson,[unanswered.id]);assert.equal(renewal.deliveryCount,1);
   const unchanged=await tx.consentInvitationDelivery.findUnique({where:{id:answered.id}});
   assert.equal(unchanged.state,"HELD");assert.equal(unchanged.attempts,0);assert.deepEqual(unchanged.reviewedAt,held.reviewedAt);
   assert.equal((await send(tenantId,answered.id,fake)).state,"HELD");assert.equal(handoffs,0);
   assert.equal((await send(tenantId,unanswered.id,fake)).state,"SENT");
   assert.equal(handoffs,1);
  });
  if(responseAttempts>1)t.diagnostic("Response lifecycle restarted after confirmed pre-handoff rollback: "+responseAttempts+" attempts");
  assert.equal(await db.consentCampaignAuditEvent.count({where:{tenantId}}),0);
  assert.equal(await db.personConsentAuthorityEvidence.count({where:{tenantId}}),0);
  assert.equal(await db.personConsentDecision.count({where:{tenantId}}),0);
  assert.equal(await db.consentInvitationDelivery.count({where:{tenantId,state:"PREPARED",attempts:0}}),2);

  // Real disposable rows, no network: mutate the live recipient/association after the
  // original delivery claim and before the handoff recheck. Roll back all test data.
  for(const cause of ["mailbox","association"]){
   const driftAttempts=await withSyntheticCampaignRollback(db,async(tx,markHandoff,scope)=>{
    const now=new Date();
    const config={origin:commands[0].origin,from:commands[0].from,templateVersionId:policy,templateWordingHash:template.wordingHash,encryptionKey:deps.encryptionKey};
    const state=await load(tenantId,campaignKey,config,tx,now);
    const selected=state.items.find(item=>item.subject.id===children[0]);assert.ok(selected);
    const scoped={...deps,db:scope.db,now:()=>now};
    await approve({tenantId,campaignKey,expectedFingerprint:state.fingerprint,requestKey:randomUUID()},config,scoped);
    let authorizations=0,handoffs=0;
    const fake={...scoped,deliveryEnabled:true,reviewFingerprint:state.fingerprint,
     authorize:async()=>{
      if(++authorizations===2){
       if(cause==="mailbox")await scope.run(()=>tx.person.update({where:{id:parent},data:{email:"changed@example.invalid"}}));
       else await scope.run(()=>tx.guardianRelationship.deleteMany({where:{tenantId,childPersonId:children[0],guardianPersonId:parent}}));
      }
      return {tenantId,actorPersonId:actor};
     },
     deliver:async()=>{markHandoff();handoffs++;throw Error("Unexpected fictional handoff");}};
    assert.equal((await send(tenantId,selected.id,fake)).state,"HELD",cause);
    assert.equal(authorizations,2);assert.equal(handoffs,0);
    const held=await tx.consentInvitationDelivery.findUniqueOrThrow({where:{id:selected.id}});
    assert.equal(held.attempts,0);assert.equal(held.firstAttemptAt,null);assert.equal(held.leaseToken,null);
   });
   if(driftAttempts>1)t.diagnostic("Recipient "+cause+" drift lifecycle restarted after confirmed pre-handoff rollback: "+driftAttempts+" attempts");
  }
  assert.equal(await db.consentCampaignAuditEvent.count({where:{tenantId}}),0);
  assert.equal(await db.consentInvitationDelivery.count({where:{tenantId,state:"PREPARED",attempts:0}}),2);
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
