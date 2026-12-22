import {test} from "node:test";import assert from "node:assert/strict";import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {consentCampaignQueueFingerprint:hash,validateConsentCampaignKey:validate}=await import("./campaign-queue-review.ts");
const key="ad14d8c2-3523-45eb-91fc-8bc44cb113ba",a={id:"a",dedupeKey:"a".repeat(64),expiresAt:new Date("2026-12-22T12:00:00Z")},b={...a,id:"b",dedupeKey:"b".repeat(64)};
test("queue approval fingerprint is order independent but binds exact tenant campaign invitation content and expiry",()=>{
 assert.equal(hash("club",key,[a,b]),hash("club",key,[b,a]));
 for(const changed of [hash("foreign",key,[a,b]),hash("club","other",[a,b]),hash("club",key,[a]),hash("club",key,[a,{...b,dedupeKey:"c".repeat(64)}]),hash("club",key,[a,{...b,expiresAt:new Date("2026-12-23T12:00:00Z")}])])assert.notEqual(changed,hash("club",key,[a,b]));
});
test("empty or oversized queues cannot be approved",()=>{assert.throws(()=>hash("club",key,[]));assert.throws(()=>hash("club",key,Array(26).fill(a)));});
test("campaign keys require bounded UUID form",()=>{assert.equal(validate(key),key);for(const v of [null,"","../../tenant","other","-".repeat(36)])assert.throws(()=>validate(v));});

const {loadConsentCampaignQueue:load}=await import("./campaign-queue-review.ts");
const {consentCampaignPreparationFingerprint:preparationHash}=await import("./campaign-preparation-binding.ts");
const {encryptInvitationMail:encrypt}=await import("./invitation-outbox-crypto.ts");
const {consentInvitationDeliveryFingerprint:dedupe}=await import("./invitation-outbox.ts");
function fixture(){
 const now=new Date("2026-12-15T12:00:00Z"),expiresAt=new Date("2026-12-22T12:00:00Z"),secret=Buffer.alloc(32,19),config={origin:"https://club.example",from:"Club <club@example.invalid>",templateVersionId:"policy",templateWordingHash:"a".repeat(64),encryptionKey:()=>secret};
 const row={id:"delivery",tenantId:"club",campaignKey:key,invitationId:"invitation",expiresAt,state:"PREPARED",reviewFingerprint:null,reviewedAt:null,invitation:{subjectPersonId:"child",responderPersonId:"parent",templateVersionId:"policy",wordingHash:"a".repeat(64),revokedAt:null,expiresAt,subject:{id:"child",firstName:"Sam",lastName:"Beispiel",displayName:null,imageUrl:null,isActive:true},responder:{id:"parent",firstName:"Alex",lastName:"Beispiel",displayName:null,imageUrl:null,isActive:true,email:"alex@example.invalid"}}};
 row.dedupeKey=dedupe({tenantId:"club",campaignKey:key,subjectPersonId:"child",responderPersonId:"parent",templateVersionId:"policy",wordingHash:config.templateWordingHash,origin:config.origin,from:config.from},"alex@example.invalid");
 row.preparationSize=1;row.preparationFingerprint=preparationHash("club",key,[row.dedupeKey]);
 row.envelopeJson=encrypt({tenantId:"club",deliveryId:row.id,invitationId:row.invitationId,expiresAt:expiresAt.toISOString()},{from:config.from,to:"alex@example.invalid",subject:"Synthetic",text:"private #token=secret",html:"<p>private</p>"},secret,"active");
 const db={consentInvitationDelivery:{findMany:async({where})=>where.tenantId==="club"&&where.campaignKey===key?[row]:[]},personConsentAuthorityDeclaration:{findMany:async()=>[]},guardianRelationship:{findFirst:async()=>({id:"relationship"}),findMany:async({where})=>where.tenantId==="club"?where.OR.map(pair=>({tenantId:"club",...pair})):[]}};
 db.consentCampaignAuditEvent={findMany:async()=>[{actorPersonId:row.reviewedByPersonId,createdAt:row.reviewedAt,validUntil:new Date(now.getTime()+1800000),deliveryIdsJson:[row.id]}]};
 return {row,db,config,now};
}
test("queue review exposes authorized identities and email but no invitation tokens or message body",async()=>{const f=fixture(),r=await load("club",key,f.config,f.db,f.now);assert.equal(r.items[0].email,"alex@example.invalid");assert.equal(r.items[0].subject.name,"Sam Beispiel");assert.equal(r.items[0].reviewed,false);assert.ok(!JSON.stringify(r).includes("secret"));assert.ok(!JSON.stringify(r).includes("envelope"));await assert.rejects(load("foreign",key,f.config,f.db,f.now));});
test("changed addresses policy origin associations and new objections invalidate queue approval",async()=>{for(const kind of ["email","origin","policy","relationship","objection"]){const f=fixture();if(kind==="email")f.row.invitation.responder.email="changed@example.invalid";if(kind==="origin")f.config.origin="https://other.example";if(kind==="policy")f.config.templateWordingHash="b".repeat(64);if(kind==="relationship"){f.db.guardianRelationship.findFirst=async()=>null;f.db.guardianRelationship.findMany=async()=>[];}if(kind==="objection")f.db.personConsentAuthorityDeclaration.findMany=async()=>[{invitation:{subjectPersonId:"child"},reviews:[]}];await assert.rejects(load("club",key,f.config,f.db,f.now));}});
test("queue reviews expire after 30 minutes and sent messages do not expose a reconstructed recipient",async()=>{const f=fixture();const initial=await load("club",key,f.config,f.db,f.now);f.row.reviewFingerprint=initial.fingerprint;f.row.reviewedAt=f.now;f.row.reviewedByPersonId="staff";assert.equal((await load("club",key,f.config,f.db,f.now)).items[0].reviewed,true);assert.equal((await load("club",key,f.config,f.db,new Date(f.now.getTime()+1800001))).items[0].reviewed,false);f.row.state="SENT";f.row.envelopeJson={};assert.equal((await load("club",key,f.config,f.db,f.now)).items[0].email,null);});

test("approval without an accountable reviewer is not usable",async()=>{const f=fixture();f.row.reviewFingerprint=(await load("club",key,f.config,f.db,f.now)).fingerprint;f.row.reviewedAt=f.now;assert.equal((await load("club",key,f.config,f.db,f.now)).items[0].reviewed,false);});
test("review metadata without the corresponding immutable event is not shown as approved",async()=>{const f=fixture();f.row.reviewFingerprint=(await load("club",key,f.config,f.db,f.now)).fingerprint;f.row.reviewedAt=f.now;f.row.reviewedByPersonId="staff";f.db.consentCampaignAuditEvent.findMany=async()=>[];assert.equal((await load("club",key,f.config,f.db,f.now)).items[0].reviewed,false);});
test("incomplete and legacy queues cannot reach recipient approval",async()=>{for(const patch of [{preparationFingerprint:null,preparationSize:null},{preparationSize:2},{preparationFingerprint:"a".repeat(64)}]){const f=fixture();Object.assign(f.row,patch);await assert.rejects(load("club",key,f.config,f.db,f.now),/preparation incomplete/);}});

test("expired or missing sending leases are recoverable without changing durable delivery state",async()=>{for(const leaseUntil of [null,new Date("2026-12-15T11:59:59Z"),new Date("2026-12-15T12:00:00Z")]){const f=fixture();Object.assign(f.row,{state:"SENDING",leaseUntil,attempts:1});const initial=await load("club",key,f.config,f.db,f.now);assert.equal(initial.items[0].state,"UNCERTAIN");assert.equal(initial.items[0].reviewed,false);assert.equal(f.row.state,"SENDING");assert.equal(f.row.attempts,1);assert.equal(f.row.leaseUntil,leaseUntil);}});

test("a live sending lease remains busy until its exact expiry",async()=>{const f=fixture();Object.assign(f.row,{state:"SENDING",leaseUntil:new Date(f.now.getTime()+1)});assert.equal((await load("club",key,f.config,f.db,f.now)).items[0].state,"SENDING");assert.equal((await load("club",key,f.config,f.db,new Date(f.now.getTime()+1))).items[0].state,"UNCERTAIN");});

test("cancelled and expired queue entries remain visible after ciphertext purge without exposing addresses",async()=>{for(const state of ["CANCELLED","EXPIRED"]){const f=fixture();f.row.state=state;f.row.envelopeJson={};f.row.invitation.revokedAt=f.now;const result=await load("club",key,f.config,f.db,f.now);assert.equal(result.items[0].state,state);assert.equal(result.items[0].email,null);}});

function addSharedMailboxPeer(f,{sameSubject=true,email="alex@example.invalid"}={}){
 const peer=structuredClone(f.row);peer.id="second-delivery";peer.invitationId="second-invitation";
 peer.invitation.responderPersonId="second-parent";peer.invitation.responder.id="second-parent";peer.invitation.responder.email=email;
 if(!sameSubject){peer.invitation.subjectPersonId="sibling";peer.invitation.subject.id="sibling";}
 peer.dedupeKey=dedupe({tenantId:"club",campaignKey:key,subjectPersonId:peer.invitation.subjectPersonId,responderPersonId:peer.invitation.responderPersonId,templateVersionId:"policy",wordingHash:f.config.templateWordingHash,origin:f.config.origin,from:f.config.from},email);
 peer.envelopeJson=encrypt({tenantId:"club",deliveryId:peer.id,invitationId:peer.invitationId,expiresAt:peer.expiresAt.toISOString()},{from:f.config.from,to:email,subject:"Synthetic",text:"private #token=secret",html:"<p>private</p>"},f.config.encryptionKey("active"),"active");
 for(const row of [f.row,peer]){row.preparationSize=2;row.preparationFingerprint=preparationHash("club",key,[f.row.dedupeKey,peer.dedupeKey]);}
 f.db.consentInvitationDelivery.findMany=async({where})=>where.tenantId==="club"&&where.campaignKey===key?[f.row,peer]:[];
 return peer;
}
test("previously prepared duplicate subject mailboxes require review before approval or batch delivery",async()=>{const f=fixture();addSharedMailboxPeer(f);await assert.rejects(load("club",key,f.config,f.db,f.now),/duplicate subject mailbox/);});
test("an earlier sent copy with a cleared envelope and changed contact still conflicts with the pending mailbox",async()=>{const f=fixture();addSharedMailboxPeer(f);f.row.state="SENT";f.row.envelopeJson={};f.row.invitation.responder.email="changed@example.invalid";await assert.rejects(load("club",key,f.config,f.db,f.now),/duplicate subject mailbox/);});
test("queue review keeps different subjects in a shared inbox and different mailboxes for one subject",async()=>{for(const options of [{sameSubject:false},{email:"other@example.invalid"}]){const f=fixture();addSharedMailboxPeer(f,options);assert.equal((await load("club",key,f.config,f.db,f.now)).items.length,2);}});
test("a sent invitation to a different mailbox does not block a separate pending address for the same subject",async()=>{const f=fixture();addSharedMailboxPeer(f,{email:"other@example.invalid"});f.row.state="SENT";f.row.envelopeJson={};const result=await load("club",key,f.config,f.db,f.now);assert.equal(result.items[0].email,null);assert.equal(result.items[1].email,"other@example.invalid");});

function batchFixture(size=25,terminal=0){
 const f=fixture(),reads=[];
 const rows=Array.from({length:size},(_,i)=>{
  const row=structuredClone(f.row),subjectPersonId="child"+i,responderPersonId="parent"+i,email="family"+(i%5)+"@example.invalid";
  row.id="delivery"+i;row.invitationId="invitation"+i;row.invitation.subjectPersonId=subjectPersonId;row.invitation.responderPersonId=responderPersonId;
  row.invitation.subject.id=subjectPersonId;row.invitation.responder.id=responderPersonId;row.invitation.responder.email=email;
  row.dedupeKey=dedupe({tenantId:"club",campaignKey:key,subjectPersonId,responderPersonId,templateVersionId:"policy",wordingHash:f.config.templateWordingHash,origin:f.config.origin,from:f.config.from},email);
  if(i<terminal){row.state=["SENT","CANCELLED","EXPIRED"][i%3];row.envelopeJson={};}
  else row.envelopeJson=encrypt({tenantId:"club",deliveryId:row.id,invitationId:row.invitationId,expiresAt:row.expiresAt.toISOString()},{from:f.config.from,to:email,subject:"Synthetic",text:"private #token=secret",html:"<p>private</p>"},f.config.encryptionKey("active"),"active");
  return row;
 });
 const fingerprint=preparationHash("club",key,rows.map(row=>row.dedupeKey));
 rows.forEach(row=>{row.preparationSize=rows.length;row.preparationFingerprint=fingerprint;});
 f.db.consentInvitationDelivery.findMany=async args=>{reads.push({type:"queue",args});return args.where.tenantId==="club"&&args.where.campaignKey===key?rows:[];};
 f.db.personConsentAuthorityDeclaration.findMany=async args=>{reads.push({type:"authority",args});return [];};
 f.db.guardianRelationship.findFirst=async args=>{reads.push({type:"guardian-single",args});return {id:"relationship"};};
 f.db.guardianRelationship.findMany=async args=>{reads.push({type:"guardian-batch",args});return args.where.OR.map(pair=>({tenantId:"club",...pair}));};
 return {...f,rows,reads};
}
test("maximum pending queue reads authority and exact tenant guardian associations once",async()=>{
 const f=batchFixture(),r=await load("club",key,f.config,f.db,f.now);
 assert.equal(r.items.length,25);assert.deepEqual(f.reads.map(r=>r.type),["queue","authority","guardian-batch"]);
 const subjects=f.rows.map(row=>row.invitation.subjectPersonId),holds=f.reads[1].args,links=f.reads[2].args;
 assert.equal(holds.where.tenantId,"club");assert.deepEqual(holds.where.invitation,{tenantId:"club",subjectPersonId:{in:subjects}});assert.equal(holds.take,2501);
 assert.deepEqual(links.where,{tenantId:"club",childPerson:{tenantId:"club"},guardianPerson:{tenantId:"club"},OR:f.rows.map(row=>({childPersonId:row.invitation.subjectPersonId,guardianPersonId:row.invitation.responderPersonId}))});assert.equal(links.take,26);
 assert.deepEqual(links.select,{tenantId:true,childPersonId:true,guardianPersonId:true,notes:true});
});
test("terminal rows are not rechecked or disclosed, including a fully terminal queue",async()=>{
 for(const terminal of [12,25]){
  const f=batchFixture(25,terminal),r=await load("club",key,f.config,f.db,f.now);
  assert.equal(r.items.length,25);assert.ok(r.items.slice(0,terminal).every(row=>row.email===null));
  if(terminal===25){assert.deepEqual(f.reads.map(r=>r.type),["queue"]);continue;}
  assert.deepEqual(f.reads.map(r=>r.type),["queue","authority","guardian-batch"]);
  assert.deepEqual(f.reads[1].args.where.invitation.subjectPersonId.in,f.rows.slice(terminal).map(row=>row.invitation.subjectPersonId));
  assert.equal(f.reads[2].args.where.OR.length,25-terminal);assert.equal(f.reads[2].args.take,26-terminal);
 }
});
test("missing crossed duplicate or foreign guardian pairs fail closed",async()=>{
 for(const mode of ["missing","crossed","duplicate","foreign"]){
  const f=batchFixture(2);
  f.db.guardianRelationship.findMany=async({where})=>{const records=where.OR.map(pair=>({tenantId:"club",...pair}));if(mode==="missing")return records.slice(0,1);if(mode==="crossed")return records.map((r,i)=>({...r,guardianPersonId:records[1-i].guardianPersonId}));if(mode==="duplicate")return [records[0],records[0]];return [{...records[0],tenantId:"foreign"},records[1]];};
  await assert.rejects(load("club",key,f.config,f.db,f.now),/Campaign relationship changed/);
 }
});
test("one held or over-cap subject prevents whole queue approval before association reads",async()=>{
 for(const mode of ["unresolved","rejected","subject-overflow","global-overflow","foreign-subject"]){
  const f=batchFixture(2);
  const entry={invitation:{subjectPersonId:"child1"},reviews:[{decision:"APPROVED"}]};
  f.db.personConsentAuthorityDeclaration.findMany=async()=>mode==="subject-overflow"?Array.from({length:101},()=>entry):mode==="global-overflow"?Array.from({length:2501},()=>entry):mode==="foreign-subject"?[{...entry,invitation:{subjectPersonId:"foreign"}}]:[{...entry,reviews:mode==="rejected"?[{decision:"REJECTED"}]:[]}];
  await assert.rejects(load("club",key,f.config,f.db,f.now),/authority review required|Authority review scope mismatch/);
  assert.ok(!f.reads.some(r=>r.type.startsWith("guardian")));
 }
 const f=batchFixture(2);f.db.personConsentAuthorityDeclaration.findMany=async()=>[{invitation:{subjectPersonId:"child1"},reviews:[{decision:"APPROVED"}]}];
 assert.equal((await load("club",key,f.config,f.db,f.now)).items.length,2);
});
test("expired or revoked pending links stop before batched authority and relationship reads",async()=>{
 for(const mode of ["expired","revoked"]){
  const f=batchFixture(2);if(mode==="expired")f.rows[1].invitation.expiresAt=f.now;else f.rows[1].invitation.revokedAt=f.now;
  await assert.rejects(load("club",key,f.config,f.db,f.now),/Campaign invitation changed/);assert.deepEqual(f.reads.map(r=>r.type),["queue"]);
 }
});
test("an unavailable self route cannot fall back to a guardian relationship",async()=>{
 const f=batchFixture(1);const row=f.rows[0];row.invitation.responderPersonId=row.invitation.subjectPersonId;row.invitation.responder.id=row.invitation.subjectPersonId;
 f.db.consentSelfRecipientRoute={findMany:async()=>[]};
 await assert.rejects(load("club",key,f.config,f.db,f.now),/Self recipient review unavailable/);
 assert.ok(!f.reads.some(r=>r.type.startsWith("guardian")));
});


test("response-held projection is one exact grouped lookup for 24 held subjects, never a mailbox grant",async()=>{
 const f=batchFixture(25),held=f.rows.slice(0,24);
 for(const row of held)row.state="HELD";
 const heldIds=held.map(r=>r.invitation.subjectPersonId),answers=heldIds.slice(0,12);
 f.db.personConsentDecision={groupBy:async args=>{
  f.reads.push({type:"response-group",args});
  assert.deepEqual(args.by,["personId"]);
  assert.equal(args.where.tenantId,"club");assert.deepEqual(args.where.personId.in,heldIds);
  assert.equal(args.where.templateVersionId,"policy");assert.equal(args.where.wordingHash,f.config.templateWordingHash);
  assert.ok(args.where.category.in.includes("WEBSITE_GROUP_PHOTOS"));assert.equal(args.take,25);
  return answers.map(personId=>({personId}));
 }};
 const queue=await load("club",key,f.config,f.db,f.now);
 assert.deepEqual(f.reads.map(r=>r.type),["queue","authority","guardian-batch","response-group"]);
 assert.equal(queue.items.filter(r=>r.state==="ANSWERED").length,12);
 assert.equal(queue.items.filter(r=>r.state==="HELD").length,12);
 assert.equal(queue.items[24].state,"PREPARED");
 assert.ok(held.every(r=>r.state==="HELD"));
});

 test("a marked CSV association fails closed if current source evidence is lost",async()=>{const f=fixture();f.db.guardianRelationship.findMany=async({where})=>where.OR.map(pair=>({tenantId:"club",...pair,notes:"sce-csv-consent-route-v1:"+"a".repeat(64)}));f.db.person={findMany:async()=>[]};f.db.personImportContactSnapshot={findMany:async()=>[]};await assert.rejects(load("club",key,f.config,f.db,f.now),/CSV recipient binding changed/);});
