import {test} from "node:test";import assert from "node:assert/strict";import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {approveConsentInvitationCampaign:approve}=await import("./campaign-approval.ts");
const {loadConsentCampaignQueue:load,consentCampaignQueueFingerprint:queueHash}=await import("./campaign-queue-review.ts");
const {loadConsentCampaignRecovery:recover}=await import("./campaign-recovery.ts");
const {consentCampaignPreparationFingerprint:preparationHash}=await import("./campaign-preparation-binding.ts");
const {consentInvitationDeliveryFingerprint:dedupe}=await import("./invitation-outbox.ts");
const {encryptInvitationMail:encrypt}=await import("./invitation-outbox-crypto.ts");
const key="ad14d8c2-3523-45eb-91fc-8bc44cb113ba",requestKey="bd14d8c2-3523-45eb-91fc-8bc44cb113ba";
function fixture(){
 let now=new Date("2026-12-15T12:00:00Z");
 const expiresAt=new Date("2026-12-22T12:00:00Z"),secret=Buffer.alloc(32,19),config={origin:"https://club.example",from:"Club <club@example.invalid>",templateVersionId:"policy",templateWordingHash:"a".repeat(64),encryptionKey:()=>secret};
 const row={id:"delivery",tenantId:"club",campaignKey:key,invitationId:"invitation",expiresAt,state:"PREPARED",attempts:0,preparationSize:1,reviewFingerprint:null,reviewedAt:null,reviewedByPersonId:null,invitation:{subjectPersonId:"child",responderPersonId:"parent",templateVersionId:"policy",wordingHash:"a".repeat(64),revokedAt:null,expiresAt,subject:{id:"child",firstName:"Sam",lastName:"Synthetic",displayName:null,imageUrl:null,isActive:true},responder:{id:"parent",firstName:"Alex",lastName:"Synthetic",displayName:null,imageUrl:null,isActive:true,email:"alex@example.invalid"}}};
 row.dedupeKey=dedupe({tenantId:"club",campaignKey:key,subjectPersonId:"child",responderPersonId:"parent",templateVersionId:"policy",wordingHash:config.templateWordingHash,origin:config.origin,from:config.from},"alex@example.invalid");
 row.preparationFingerprint=preparationHash("club",key,[row.dedupeKey]);
 row.envelopeJson=encrypt({tenantId:"club",deliveryId:row.id,invitationId:row.invitationId,expiresAt:expiresAt.toISOString()},{from:config.from,to:"alex@example.invalid",subject:"Synthetic",text:"#token=private",html:"private"},secret,"active");
 const events=[];
 const tx={$queryRaw:async()=>[],consentInvitationDelivery:{findMany:async({where})=>where.tenantId==="club"&&where.campaignKey===key?[row]:[],updateMany:async({data})=>{Object.assign(row,data);return {count:1};}},personConsentAuthorityDeclaration:{findMany:async()=>[]},guardianRelationship:{findFirst:async()=>({id:"relationship"}),findMany:async({where})=>where.tenantId==="club"?where.OR.map(pair=>({tenantId:"club",...pair})):[]},consentCampaignAuditEvent:{findUnique:async({where})=>events.find(event=>event.requestKey===where.tenantId_campaignKey_requestKey.requestKey)??null,create:async({data})=>{events.push(data);return data;}}};
 const deps={db:{$transaction:async work=>{const snapshot=structuredClone({row,events});try{return await work(tx);}catch(error){Object.assign(row,snapshot.row);events.splice(0,events.length,...snapshot.events);throw error;}}},authorize:async()=>({tenantId:"club",actorPersonId:"staff"}),now:()=>new Date(now)};
 tx.consentCampaignAuditEvent.findMany=async()=>events;
 const command={tenantId:"club",campaignKey:key,expectedFingerprint:queueHash("club",key,[row]),requestKey};
 return {row,events,tx,deps,command,config,advance:ms=>{now=new Date(now.getTime()+ms);}};
}
test("approval and its immutable actor/recipient/time event commit together",async()=>{
 const f=fixture(),result=await approve(f.command,f.config,f.deps);
 assert.equal(result.replayed,false);assert.equal(f.events.length,1);assert.equal(f.events[0].kind,"APPROVED");assert.equal(f.events[0].actorPersonId,"staff");assert.deepEqual(f.events[0].deliveryIdsJson,["delivery"]);assert.equal(f.events[0].deliveryCount,1);
 assert.equal(f.events[0].validUntil.toISOString(),"2026-12-15T12:30:00.000Z");assert.equal(f.row.reviewFingerprint,f.command.expectedFingerprint);assert.equal(f.row.reviewedByPersonId,"staff");assert.equal(JSON.stringify(f.events).includes("private"),false);assert.equal(JSON.stringify(f.events).includes("alex@"),false);
});
test("a lost-response retry returns the original approval without renewing its expiry",async()=>{
 const f=fixture();await approve(f.command,f.config,f.deps);const before=structuredClone(f.events[0]);f.advance(31*60000);const replay=await approve(f.command,f.config,f.deps);
 assert.equal(replay.replayed,true);assert.deepEqual(f.events,[before]);assert.equal(f.row.reviewedAt.toISOString(),"2026-12-15T12:00:00.000Z");assert.equal((await load("club",key,f.config,f.tx,f.deps.now())).items[0].reviewed,false);
 await approve({...f.command,requestKey:"cd14d8c2-3523-45eb-91fc-8bc44cb113ba"},f.config,f.deps);assert.equal(f.events.length,2);assert.deepEqual(f.events[0],before);assert.equal(f.events[1].validUntil.toISOString(),"2026-12-15T13:01:00.000Z");
});
test("another reviewer needs a fresh request and old approval history stays unchanged",async()=>{
 const f=fixture();await approve(f.command,f.config,f.deps);const original=structuredClone(f.events[0]);f.deps.authorize=async()=>({tenantId:"club",actorPersonId:"another"});
 await assert.rejects(approve(f.command,f.config,f.deps),/already bound/);
 await approve({...f.command,requestKey:"cd14d8c2-3523-45eb-91fc-8bc44cb113ba"},f.config,f.deps);assert.deepEqual(f.events[0],original);assert.equal(f.events[1].actorPersonId,"another");
});
test("audit persistence or partial approval failure rolls back both history and metadata",async()=>{
 for(const kind of ["audit","write"]){const f=fixture();if(kind==="audit")f.tx.consentCampaignAuditEvent.create=async()=>{throw Error("audit failure");};else f.tx.consentInvitationDelivery.updateMany=async()=>({count:0});
 await assert.rejects(approve(f.command,f.config,f.deps));assert.equal(f.events.length,0);assert.equal(f.row.reviewedAt,null);}
});
test("denied scope stale review invalid requests and active workers cannot approve",async()=>{
 for(const kind of ["foreign","stale","request","clock","busy","legacy"]){const f=fixture();if(kind==="foreign")f.deps.authorize=async()=>({tenantId:"foreign",actorPersonId:"staff"});if(kind==="stale")f.command.expectedFingerprint="b".repeat(64);if(kind==="request")f.command.requestKey="bad";if(kind==="clock")f.deps.now=()=>new Date(NaN);if(kind==="busy"){f.row.state="SENDING";f.row.leaseUntil=new Date("2026-12-15T12:02:00Z");}if(kind==="legacy")f.row.preparationFingerprint=null;
 await assert.rejects(approve(f.command,f.config,f.deps));assert.equal(f.events.length,0);assert.equal(f.row.reviewedAt,null);}
});
test("recovery survives changed policy revoked links lost ciphertext and invalid contacts without exposing mail",async()=>{
 const f=fixture();Object.assign(f.row,{envelopeJson:null,preparationFingerprint:null});f.row.invitation.responder.email="changed@example.invalid";f.row.invitation.revokedAt=f.deps.now();f.config.encryptionKey=()=>{throw Error("must not decrypt");};
 const r=await recover("club",key,f.tx);assert.equal(r.fingerprint,f.command.expectedFingerprint);assert.equal(r.items[0].reviewed,false);assert.equal(r.items[0].email,null);assert.equal(r.items[0].subject.name,"Sam Synthetic");assert.equal(JSON.stringify(r).includes("private"),false);assert.equal(JSON.stringify(r).includes("@"),false);
 await assert.rejects(recover("foreign",key,f.tx));await assert.rejects(recover("club","bad",f.tx));
});
test("recovery is a bounded identity/status projection with no mail or policy reads",async()=>{
 const f=fixture();f.tx.consentInvitationDelivery.findMany=async({take,select})=>{assert.equal(take,26);assert.equal(select.envelopeJson,undefined);assert.equal(select.invitation.select.responder.select.email,undefined);return Array(26).fill(f.row);};
 await assert.rejects(recover("club",key,f.tx));assert.equal(f.events.length,0);
});


function siblingFixture(){
 const f=fixture(),peer=structuredClone(f.row);
 peer.id="sibling-delivery";peer.invitationId="sibling-invitation";peer.invitation.subjectPersonId="sibling";peer.invitation.subject.id="sibling";peer.invitation.subject.firstName="Sibling";
 peer.dedupeKey=dedupe({tenantId:"club",campaignKey:key,subjectPersonId:"sibling",responderPersonId:"parent",templateVersionId:"policy",wordingHash:f.config.templateWordingHash,origin:f.config.origin,from:f.config.from},"alex@example.invalid");
 peer.envelopeJson=encrypt({tenantId:"club",deliveryId:peer.id,invitationId:peer.invitationId,expiresAt:peer.expiresAt.toISOString()},{from:f.config.from,to:"alex@example.invalid",subject:"Synthetic",text:"#token=private",html:"private"},f.config.encryptionKey(),"active");
 const rows=[f.row,peer],hash=preparationHash("club",key,rows.map(r=>r.dedupeKey));
 for(const r of rows){r.preparationSize=2;r.preparationFingerprint=hash;}
 f.tx.consentInvitationDelivery.findMany=async()=>rows;
 f.tx.consentInvitationDelivery.updateMany=async({where,data})=>{let count=0;for(const row of rows)if(where.id.in.includes(row.id)){Object.assign(row,data);count++;}return {count};};
 f.command.expectedFingerprint=queueHash("club",key,rows);
 return {...f,peer,rows};
}
test("fresh approval after a confirmed subject response includes only the unanswered sibling",async()=>{
 const f=siblingFixture();
 await approve(f.command,f.config,f.deps);
 assert.equal(f.events[0].deliveryCount,2);
 const prior=structuredClone(f.events[0]),answeredReview=f.row.reviewedAt;
 f.row.state="HELD";
 let reads=0;
 f.tx.personConsentDecision={groupBy:async({by,where,take,orderBy})=>{
  reads++;
  assert.deepEqual(by,["personId"]);assert.equal(where.tenantId,"club");assert.deepEqual(where.personId.in,["child"]);
  assert.equal(where.templateVersionId,"policy");assert.equal(where.wordingHash,f.config.templateWordingHash);
  assert.ok(where.category.in.includes("VIDEO_PUBLICATION"));assert.equal(take,2);assert.deepEqual(orderBy,{personId:"asc"});
  return [{personId:"child"}];
 }};
 f.advance(31*60000);
 const view=await load("club",key,f.config,f.tx,f.deps.now());
 assert.equal(view.items[0].state,"ANSWERED");assert.equal(view.items[0].reviewed,false);
 assert.equal(view.items[1].state,"PREPARED");assert.equal(view.items[1].reviewed,false);
 const renewed=await approve({...f.command,requestKey:"cd14d8c2-3523-45eb-91fc-8bc44cb113ba"},f.config,f.deps);
 assert.equal(renewed.replayed,false);assert.equal(reads,2);
 assert.deepEqual(f.events[0],prior);assert.equal(f.events[1].deliveryCount,1);assert.deepEqual(f.events[1].deliveryIdsJson,[f.peer.id]);
 assert.equal(f.row.state,"HELD");assert.equal(f.row.attempts,0);assert.deepEqual(f.row.reviewedAt,answeredReview);
 assert.equal(f.peer.reviewedAt.getTime(),f.deps.now().getTime());
});
test("generic holds, absent or invalid response evidence, and all-answered queues never approve",async()=>{
 for(const mode of ["no-response","foreign","duplicate","read-failure","all-answered","authority"]){
  const f=siblingFixture();await approve(f.command,f.config,f.deps);f.advance(31*60000);f.row.state="HELD";
  if(mode==="all-answered")f.peer.state="HELD";
  if(mode==="authority")f.tx.personConsentAuthorityDeclaration.findMany=async()=>[{invitation:{subjectPersonId:"child"},reviews:[]}];
  f.tx.personConsentDecision={groupBy:async()=>{
   if(mode==="read-failure")throw Error("read unavailable");
   if(mode==="no-response")return [];
   if(mode==="foreign")return [{personId:"foreign"}];
   if(mode==="duplicate")return [{personId:"child"},{personId:"child"}];
   if(mode==="all-answered")return [{personId:"child"},{personId:"sibling"}];
   return [{personId:"child"}];
  }};
  await assert.rejects(approve({...f.command,requestKey:"cd14d8c2-3523-45eb-91fc-8bc44cb113ba"},f.config,f.deps));
  assert.equal(f.events.length,1);assert.equal(f.row.state,"HELD");assert.equal(f.peer.reviewedAt.toISOString(),"2026-12-15T12:00:00.000Z");
 }
});


test("shared selection rules bind renewal and delivery to the exact eligible subset",async()=>{
 const {selectCampaignApprovalItems:approval,selectReviewedCampaignDeliveryItems:delivery}=await import("./campaign-queue-selection.ts");
 const row=(id,state,reviewed=false)=>({id,state,reviewed});
 const answered=row("a","ANSWERED"),pending=row("b","PREPARED"),sent=row("c","SENT"),generic=row("d","HELD");
 assert.deepEqual(approval([answered,pending,sent]),[pending]);assert.equal(delivery([answered,pending,sent]),null);
 const reviewed={...pending,reviewed:true};
 assert.deepEqual(delivery([answered,reviewed,sent]),[reviewed]);
 assert.equal(approval([answered,generic,pending]),null);assert.equal(delivery([answered,generic,reviewed]),null);
 // Preserve previously-approved generic holds; they are never themselves selected.
 assert.deepEqual(delivery([{...generic,reviewed:true},reviewed]),[reviewed]);
 assert.equal(approval([answered,sent]),null);assert.deepEqual(delivery([answered,sent]),[]);
 assert.equal(approval([answered,row("busy","SENDING",true)]),null);
 assert.deepEqual(delivery([answered,row("busy","SENDING",true)]),[row("busy","SENDING",true)]);
});
