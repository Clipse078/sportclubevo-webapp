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
 const db={consentInvitationDelivery:{findMany:async({where})=>where.tenantId==="club"&&where.campaignKey===key?[row]:[]},personConsentAuthorityDeclaration:{findMany:async()=>[]},guardianRelationship:{findFirst:async()=>({id:"relationship"})}};
 db.consentCampaignAuditEvent={findMany:async()=>[{actorPersonId:row.reviewedByPersonId,createdAt:row.reviewedAt,validUntil:new Date(now.getTime()+1800000),deliveryIdsJson:[row.id]}]};
 return {row,db,config,now};
}
test("queue review exposes authorized identities and email but no invitation tokens or message body",async()=>{const f=fixture(),r=await load("club",key,f.config,f.db,f.now);assert.equal(r.items[0].email,"alex@example.invalid");assert.equal(r.items[0].subject.name,"Sam Beispiel");assert.equal(r.items[0].reviewed,false);assert.ok(!JSON.stringify(r).includes("secret"));assert.ok(!JSON.stringify(r).includes("envelope"));await assert.rejects(load("foreign",key,f.config,f.db,f.now));});
test("changed addresses policy origin associations and new objections invalidate queue approval",async()=>{for(const kind of ["email","origin","policy","relationship","objection"]){const f=fixture();if(kind==="email")f.row.invitation.responder.email="changed@example.invalid";if(kind==="origin")f.config.origin="https://other.example";if(kind==="policy")f.config.templateWordingHash="b".repeat(64);if(kind==="relationship")f.db.guardianRelationship.findFirst=async()=>null;if(kind==="objection")f.db.personConsentAuthorityDeclaration.findMany=async()=>[{reviews:[]}];await assert.rejects(load("club",key,f.config,f.db,f.now));}});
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
