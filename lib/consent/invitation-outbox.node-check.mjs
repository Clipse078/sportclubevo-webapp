import {test} from "node:test";import assert from "node:assert/strict";import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {encryptInvitationMail:encrypt,decryptInvitationMail:decrypt,decryptSentRecipient,encryptSentRecipient}=await import("./invitation-outbox-crypto.ts");
const {sendConsentInvitationDelivery:send}=await import("./invitation-outbox.ts");
const {consentCampaignPreparationFingerprint:preparationHash}=await import("./campaign-preparation-binding.ts");
const {selfRecipientContactFingerprint}=await import("./self-recipient-routing.ts");
const {authorityPolicyHash}=await import("./authority-policy.ts");
const secret=Buffer.alloc(32,31),message={from:"Club <club@example.invalid>",to:"parent@example.invalid",subject:"Synthetic invitation",text:"Synthetic #token=private",html:"<p>Synthetic</p>"};
function fixture(){
 let now=new Date("2026-12-15T12:00:00.000Z");const expiresAt=new Date("2026-12-22T12:00:00.000Z"),scope={tenantId:"club",deliveryId:"delivery",invitationId:"invitation",expiresAt:expiresAt.toISOString()};
 const row={id:"delivery",tenantId:"club",invitationId:"invitation",state:"PREPARED",reminderOfInvitationId:null,reviewFingerprint:"a".repeat(64),reviewedByPersonId:"staff",reviewedAt:new Date(now),attempts:0,leaseToken:null,leaseUntil:null,firstAttemptAt:null,expiresAt,envelopeJson:encrypt(scope,message,secret,"key")};
 Object.assign(row,{campaignKey:"ad14d8c2-3523-45eb-91fc-8bc44cb113ba",dedupeKey:"d".repeat(64),preparationSize:1,preparationFingerprint:preparationHash("club","ad14d8c2-3523-45eb-91fc-8bc44cb113ba",["d".repeat(64)])});
 const calls=[];const match=where=>Object.entries(where).every(([k,v])=>v instanceof Date?row[k] instanceof Date&&+row[k]===+v:row[k]===v);
 function apply(data){for(const [k,v] of Object.entries(data))row[k]=v&&typeof v==="object"&&"increment" in v?row[k]+v.increment:v;}
 const tx={personConsentAuthorityDeclaration:{findMany:async()=>[]},$queryRaw:async()=>[],consentInvitationDelivery:{findFirst:async({where})=>match(where)?structuredClone(row):null,update:async({data})=>{apply(data);return row;}},
 personConsentInvitationLink:{findFirst:async()=>({subjectPersonId:"child",responderPersonId:"parent",templateVersionId:"policy",wordingHash:"a".repeat(64),responder:{email:message.to}})},personConsentDecision:{findFirst:async()=>null},guardianRelationship:{findFirst:async()=>({id:"link"})}};
 tx.consentInvitationDelivery.findMany=async()=>[row];
 tx.consentCampaignAuditEvent={findFirst:async()=>({id:"approval-event"})};
 const db={$transaction:async work=>work(tx),consentInvitationDelivery:{updateMany:async({where,data})=>{if(!match(where))return {count:0};apply(data);return {count:1};}}};
 const deps={db,authorize:async()=>({tenantId:"club",actorPersonId:"staff"}),now:()=>new Date(now),encryptionKeyId:"key",encryptionKey:id=>id==="key"?secret:undefined,reviewFingerprint:"a".repeat(64),deliveryEnabled:true,deliver:async mail=>{calls.push(mail);return {providerMessageId:"provider-id"};}};
 return {row,scope,calls,tx,deps,advance:ms=>{now=new Date(now.getTime()+ms);}};
}
test("ciphertext hides recipient and token and authenticates tenant invitation expiry and key",()=>{const f=fixture();assert.ok(!JSON.stringify(f.row.envelopeJson).includes(message.to));assert.ok(!JSON.stringify(f.row.envelopeJson).includes("private"));assert.deepEqual(decrypt(f.scope,f.row.envelopeJson,secret,"key"),message);for(const scope of [{...f.scope,tenantId:"foreign"},{...f.scope,invitationId:"other"},{...f.scope,expiresAt:"2026-12-23T12:00:00.000Z"}])assert.throws(()=>decrypt(scope,f.row.envelopeJson,secret,"key"));assert.throws(()=>decrypt(f.scope,f.row.envelopeJson,Buffer.alloc(32,32),"key"));});
test("self delivery needs a fresh reviewed route before claiming or calling the provider",async()=>{
 const f=fixture();f.tx.personConsentInvitationLink.findFirst=async()=>({subjectPersonId:"self",responderPersonId:"self",templateVersionId:"policy",wordingHash:"a".repeat(64),responder:{email:message.to}});
 f.tx.consentSelfRecipientRoute={findMany:async()=>[]};await assert.rejects(send("club","delivery",f.deps),/Self recipient/);assert.equal(f.calls.length,0);assert.equal(f.row.attempts,0);
 const person={id:"self",firstName:"Synthetic",lastName:"Adult",email:message.to},wording={locale:"de",title:"Policy",emailNotice:"Email",selfDeclaration:"Self",guardianDeclaration:"Guardian",intentDeclaration:"Intent",reviewNotice:"Review",allowSelfDeclarations:true,allowGuardianDeclarations:true};
 f.tx.consentSelfRecipientRoute.findMany=async()=>[{subjectPersonId:"self",subject:person,contactFingerprint:selfRecipientContactFingerprint(person),policy:{wordingJson:wording},policyWordingHash:authorityPolicyHash(wording)}];
 assert.equal((await send("club","delivery",f.deps)).state,"SENT");assert.equal(f.calls.length,1);
});
test("disabled and foreign-tenant delivery cannot call the provider",async()=>{const f=fixture();await assert.rejects(send("club","delivery",{...f.deps,deliveryEnabled:false}));await assert.rejects(send("foreign","delivery",f.deps));assert.equal(f.calls.length,0);});
test("sent queue items are idempotent and encrypted invitation material is purged",async()=>{const f=fixture();assert.equal((await send("club","delivery",f.deps)).state,"SENT");assert.equal((await send("club","delivery",f.deps)).state,"SENT");assert.equal(f.calls.length,1);assert.deepEqual(f.row.envelopeJson,{});assert.equal(f.row.attempts,1);assert.equal(decryptSentRecipient(f.scope,f.row.sentRecipientEnvelope,()=>secret),message.to);assert.ok(!f.row.sentRecipientEnvelope.includes(message.to));assert.ok(!f.row.sentRecipientEnvelope.includes("private"));});
test("uncertain delivery retries reuse the exact message and provider key",async()=>{const f=fixture();let failed=true;f.deps.deliver=async mail=>{f.calls.push(mail);if(failed){failed=false;throw Error("uncertain provider response");}return {providerMessageId:"same-id"};};assert.equal((await send("club","delivery",f.deps)).state,"UNCERTAIN");assert.equal(f.row.sentRecipientEnvelope,undefined);assert.equal((await send("club","delivery",f.deps)).state,"SENT");assert.deepEqual(f.calls[0],f.calls[1]);assert.equal(f.row.attempts,2);});
test("expired provider window and attempt limit hold rather than duplicate",async()=>{for(const late of [true,false]){const f=fixture();f.deps.deliver=async mail=>{f.calls.push(mail);throw Error("uncertain");};await send("club","delivery",f.deps);if(late)f.advance(21*3600000);else f.row.attempts=3;assert.equal((await send("club","delivery",f.deps)).state,"HELD");assert.equal(f.calls.length,1);}});
test("a live lease blocks concurrent delivery and an expired invitation cannot send",async()=>{const f=fixture();f.row.state="SENDING";f.row.leaseUntil=new Date("2026-12-15T12:02:00.000Z");assert.equal((await send("club","delivery",f.deps)).state,"BUSY");assert.equal(f.calls.length,0);const g=fixture();g.advance(8*86400000);assert.equal((await send("club","delivery",g.deps)).state,"HELD");assert.equal(g.row.state,"EXPIRED");assert.equal(g.calls.length,0);});
test("recipient changes revoked invitations and tampering fail before provider delivery",async()=>{for(const kind of ["recipient","revoked","tampered"]){const f=fixture();if(kind==="recipient")f.tx.personConsentInvitationLink.findFirst=async()=>({subjectPersonId:"child",responderPersonId:"parent",responder:{email:"changed@example.invalid"}});if(kind==="revoked")f.tx.personConsentInvitationLink.findFirst=async()=>null;if(kind==="tampered")f.row.envelopeJson.tag="bad";await assert.rejects(send("club","delivery",f.deps));assert.equal(f.calls.length,0);}});

test("an authority objection raised after preparation holds delivery before claiming or sending",async()=>{const f=fixture();f.tx.personConsentAuthorityDeclaration.findMany=async()=>[{reviews:[]}];assert.equal((await send("club","delivery",f.deps)).state,"HELD");assert.equal(f.row.state,"HELD");assert.equal(f.row.attempts,0);assert.equal(f.calls.length,0);});
test("a resolved authority review permits delivery but a later rejection blocks it",async()=>{const f=fixture();f.tx.personConsentAuthorityDeclaration.findMany=async()=>[{reviews:[{decision:"APPROVED"}]}];assert.equal((await send("club","delivery",f.deps)).state,"SENT");const g=fixture();g.tx.personConsentAuthorityDeclaration.findMany=async()=>[{reviews:[{decision:"REJECTED"}]}];assert.equal((await send("club","delivery",g.deps)).state,"HELD");assert.equal(g.calls.length,0);});

test("missing mismatched expired and future review approvals cannot send",async()=>{for(const patch of [{reviewFingerprint:null},{reviewFingerprint:"b".repeat(64)},{reviewedAt:null},{reviewedByPersonId:null},{reviewedAt:new Date("2026-12-15T11:29:59Z")},{reviewedAt:new Date("2026-12-15T12:00:01Z")}]){const f=fixture();Object.assign(f.row,patch);await assert.rejects(send("club","delivery",f.deps));assert.equal(f.calls.length,0);assert.equal(f.row.attempts,0);}});

const {createClubImageTemplate:createReminderTemplate}=await import("./club-image-template.ts");
test("unknown durable states never reach the provider",async()=>{for(const state of ["", "FAILED", "future-state"]){const f=fixture();f.row.state=state;await assert.rejects(send("club","delivery",f.deps));assert.equal(f.calls.length,0);assert.equal(f.row.attempts,0);}});
test("incomplete or unbound preparation cannot send even with current approval",async()=>{for(const patch of [{preparationFingerprint:null,preparationSize:null},{preparationSize:2},{campaignKey:null}]){const f=fixture();Object.assign(f.row,patch);await assert.rejects(send("club","delivery",f.deps));assert.equal(f.calls.length,0);assert.equal(f.row.attempts,0);}});
test("delivery requires an immutable approval matching the exact actor time fingerprint and delivery",async()=>{const f=fixture();f.tx.consentCampaignAuditEvent.findFirst=async({where})=>{assert.equal(where.actorPersonId,"staff");assert.deepEqual(where.deliveryIdsJson,{array_contains:["delivery"]});assert.equal(where.queueFingerprint,f.row.reviewFingerprint);assert.deepEqual(where.createdAt,f.row.reviewedAt);return null;};await assert.rejects(send("club","delivery",f.deps),/approval audit unavailable/);assert.equal(f.calls.length,0);assert.equal(f.row.attempts,0);});
test("an expired worker claim resumes with the existing provider idempotency key",async()=>{const f=fixture();Object.assign(f.row,{state:"SENDING",leaseUntil:new Date("2026-12-15T11:59:59Z"),attempts:1,firstAttemptAt:new Date("2026-12-15T11:58:00Z")});assert.equal((await send("club","delivery",f.deps)).state,"SENT");assert.equal(f.calls.length,1);assert.equal(f.calls[0].idempotencyKey,"sce-consent-invitation-delivery");assert.equal(f.row.attempts,2);});
function reminderFixture(){
 const f=fixture(),template=createReminderTemplate({tenantId:"club",versionId:"policy"},{clubName:"Synthetic",controller:"Synthetic",privacyNotice:"Synthetic",withdrawalInstructions:"Synthetic",officialChannels:"https://club.example"});
 f.row.reminderOfInvitationId="original";f.deps.reminderPolicy={minIntervalSeconds:604800,maxReminders:2};f.deps.reminderDeliveryEnabled=true;f.deps.checkReminderDelivery=async()=>({status:"ALLOWED",reason:"PROVIDER_CONFIRMED"});
 const originalLink=f.tx.personConsentInvitationLink.findFirst,originalRow=f.tx.consentInvitationDelivery.findFirst;
 f.tx.personConsentInvitationLink.findFirst=async args=>args.where.id==="original"?{subjectPersonId:"child",responderPersonId:"parent",templateVersionId:"policy",wordingHash:template.wordingHash,template:{wordingHash:template.wordingHash,wordingJson:template.wording}}:{...await originalLink(args),templateVersionId:"policy",wordingHash:template.wordingHash};
 f.tx.consentInvitationDelivery.findFirst=async args=>args.where.invitationId==="original"?{sentAt:new Date("2026-12-01T12:00:00Z"),updatedAt:new Date("2026-12-01T12:00:00Z")}:originalRow(args);
 f.tx.consentInvitationDelivery.findMany=async()=>[f.row];f.tx.personConsentDecision={findFirst:async()=>null};
 return f;
}
test("original and reminder handoff use one final clock observation for every deadline",async()=>{
 for(const reminder of [false,true])for(const deadlineKind of ["expiry","review","lease","retry"]){
  for(const atDeadline of [false,true]){
   const f=reminder?reminderFixture():fixture(),originalNow=f.deps.now,start=+originalNow();
   const deadline=start+(deadlineKind==="lease"?120000:1000);
   if(deadlineKind==="expiry"){
    f.row.expiresAt=new Date(deadline);
    f.row.envelopeJson=encrypt({...f.scope,expiresAt:f.row.expiresAt.toISOString()},message,secret,"key");
   }else if(deadlineKind==="review")f.row.reviewedAt=new Date(deadline-1800000);
   else if(deadlineKind==="retry")Object.assign(f.row,{state:"UNCERTAIN",attempts:1,firstAttemptAt:new Date(deadline-20*3600000)});
   const originalAttempts=f.row.attempts,originalFirst=f.row.firstAttemptAt;
   const update=f.deps.db.consentInvitationDelivery.updateMany,deliver=f.deps.deliver;
   let finalClock=false,observations=0,lastObserved=start;
   f.deps.db.consentInvitationDelivery.updateMany=async args=>{
    const result=await update(args);
    // Arm the final clock only after the last ownership check has succeeded.
    if(result.count===1&&(reminder?args.data.providerCheckState==="ALLOWED"&&!Object.hasOwn(args.data,"state"):
     args.data.leaseToken&&args.where.leaseUntil instanceof Date))finalClock=true;
    return result;
   };
   f.deps.now=()=>{
    if(!finalClock)return originalNow();
    lastObserved=deadline-(observations++===0&&!atDeadline?1:0);
    return new Date(lastObserved);
   };
   f.deps.deliver=async mail=>{
    assert.equal(observations,1,"one final pre-handoff time sample");
    assert.ok(lastObserved<deadline,"all four deadlines must be valid at the final observation");
    return deliver(mail);
   };
   const result=await send("club","delivery",f.deps);
   assert.equal(result.state,atDeadline?(deadlineKind==="lease"?"WAITING":"HELD"):"SENT",`${reminder?"reminder":"original"}/${deadlineKind}/${atDeadline}`);
   assert.equal(f.calls.length,Number(!atDeadline));
   assert.equal(f.row.attempts,originalAttempts+Number(!atDeadline));
   if(atDeadline)assert.deepEqual(f.row.firstAttemptAt,originalFirst);
  }
 }
});
test("invalid or regressed final clock releases unsent claims without spending a retry",async()=>{
 for(const reminder of [false,true])for(const invalid of [false,true])for(const uncertain of [false,true]){
  const f=reminder?reminderFixture():fixture(),originalNow=f.deps.now,start=+originalNow();
  if(uncertain)Object.assign(f.row,{state:"UNCERTAIN",attempts:1,firstAttemptAt:new Date(start-60000),reviewedAt:new Date(start-60000)});
  const previous={state:f.row.state,attempts:f.row.attempts,firstAttemptAt:f.row.firstAttemptAt};
  const update=f.deps.db.consentInvitationDelivery.updateMany;
  let finalClock=false;
  f.deps.db.consentInvitationDelivery.updateMany=async args=>{
   const result=await update(args);
   if(result.count===1&&(reminder?args.data.providerCheckState==="ALLOWED"&&!Object.hasOwn(args.data,"state"):
    args.data.leaseToken&&args.where.leaseUntil instanceof Date))finalClock=true;
   return result;
  };
  f.deps.now=()=>finalClock?new Date(invalid?NaN:start-1):originalNow();
  const result=await send("club","delivery",f.deps);
  assert.equal(result.state,"WAITING");assert.equal(f.row.state,previous.state);assert.equal(f.row.attempts,previous.attempts);
  assert.deepEqual(f.row.firstAttemptAt,previous.firstAttemptAt);assert.equal(f.row.leaseToken,null);assert.equal(f.calls.length,0);
 }
});
test("reminder sending requires its explicit flag and stores an accepted send timestamp",async()=>{const disabled=reminderFixture();disabled.deps.reminderDeliveryEnabled=false;await assert.rejects(send("club","delivery",disabled.deps));assert.equal(disabled.calls.length,0);const f=reminderFixture();assert.equal((await send("club","delivery",f.deps)).state,"SENT");assert.equal(f.calls.length,1);assert.equal(f.row.sentAt.toISOString(),"2026-12-15T12:00:00.000Z");});
test("a response arriving after the reminder lease is claimed blocks the provider handoff",async()=>{const f=reminderFixture();let reads=0;f.tx.personConsentDecision.findFirst=async()=>++reads>=2?{id:"new-response"}:null;assert.equal((await send("club","delivery",f.deps)).state,"HELD");assert.equal(f.calls.length,0);assert.equal(f.row.attempts,0);assert.equal(f.row.leaseToken,null);});

test("blocked provider feedback holds the reminder without attempting delivery",async()=>{const f=reminderFixture();f.deps.checkReminderDelivery=async()=>({status:"BLOCKED",reason:"PROVIDER_SUPPRESSED"});assert.equal((await send("club","delivery",f.deps)).state,"HELD");assert.equal(f.row.attempts,0);assert.equal(f.row.providerCheckState,"BLOCKED");assert.equal(f.calls.length,0);});
test("unknown provider status restores a retryable queue without consuming a send attempt",async()=>{const f=reminderFixture();f.deps.checkReminderDelivery=async()=>({status:"UNKNOWN",reason:"PROVIDER_UNAVAILABLE"});assert.equal((await send("club","delivery",f.deps)).state,"WAITING");assert.equal(f.row.state,"PREPARED");assert.equal(f.row.attempts,0);assert.equal(f.row.firstAttemptAt,null);assert.equal(f.row.providerCheckState,"UNKNOWN");assert.equal(f.calls.length,0);f.deps.checkReminderDelivery=async()=>({status:"ALLOWED",reason:"PROVIDER_CONFIRMED"});assert.equal((await send("club","delivery",f.deps)).state,"SENT");assert.equal(f.calls.length,1);assert.equal(f.row.attempts,1);});
test("a missing or throwing provider checker cannot bypass reminder protection",async()=>{for(const kind of ["missing","throwing"]){const f=reminderFixture();if(kind==="missing")delete f.deps.checkReminderDelivery;else f.deps.checkReminderDelivery=async()=>{throw Error("private");};assert.equal((await send("club","delivery",f.deps)).state,"WAITING");assert.equal(f.calls.length,0);assert.equal(f.row.attempts,0);}});
test("provider lookups cannot outlive the review or replace a lost lease",async()=>{const late=reminderFixture();late.deps.checkReminderDelivery=async()=>{late.advance(1800001);return {status:"ALLOWED",reason:"PROVIDER_CONFIRMED"};};assert.equal((await send("club","delivery",late.deps)).state,"HELD");assert.equal(late.calls.length,0);const f=reminderFixture();f.deps.checkReminderDelivery=async()=>{f.row.leaseToken="other";return {status:"ALLOWED",reason:"PROVIDER_CONFIRMED"};};assert.equal((await send("club","delivery",f.deps)).state,"BUSY");assert.equal(f.calls.length,0);});
test("revoked issuer permission during provider lookup prevents handoff",async()=>{const f=reminderFixture();let checks=0;f.deps.authorize=async()=>++checks===1?{tenantId:"club",actorPersonId:"staff"}:null;assert.equal((await send("club","delivery",f.deps)).state,"HELD");assert.equal(f.calls.length,0);assert.equal(f.row.attempts,0);});

test("a reminder cannot use an address changed during the provider check or a revoked renewed link",async()=>{
 for(const revoked of [false,true]){
  const f=reminderFixture(),lookup=f.tx.personConsentInvitationLink.findFirst;
  f.deps.checkReminderDelivery=async()=>{
   f.tx.personConsentInvitationLink.findFirst=async args=>args.where.id==="original"?lookup(args):
    revoked?null:{...await lookup(args),responder:{email:"changed@example.invalid"}};
   return {status:"ALLOWED",reason:"PROVIDER_CONFIRMED"};
  };
  const result=await send("club","delivery",f.deps);
  assert.equal(f.calls.length,0);assert.equal(result.state,"HELD");assert.equal(f.row.attempts,0);
 }
});
test("a reminder worker losing ownership during reauthorization cannot hand off or overwrite its successor",async()=>{
 const f=reminderFixture();let checks=0;
 f.deps.authorize=async()=>{
  if(++checks===2)f.row.leaseToken="successor";
  return {tenantId:"club",actorPersonId:"staff"};
 };
 const result=await send("club","delivery",f.deps);
 assert.equal(f.calls.length,0);assert.equal(result.state,"BUSY");assert.equal(f.row.leaseToken,"successor");
});
test("a reminder reaching its lease deadline before handoff can retry without using an attempt",async()=>{
 const f=reminderFixture(),allowed=f.deps.checkReminderDelivery;
 f.deps.checkReminderDelivery=async()=>{f.advance(120000);return allowed();};
 const result=await send("club","delivery",f.deps);
 assert.equal(f.calls.length,0);assert.equal(result.state,"WAITING");assert.equal(f.row.attempts,0);
 assert.equal(f.row.state,"PREPARED");assert.equal(f.row.leaseToken,null);
 f.deps.checkReminderDelivery=allowed;
 assert.equal((await send("club","delivery",f.deps)).state,"SENT");assert.equal(f.calls.length,1);
});
test("lease expiry while retrying an uncertain reminder preserves the first attempt and provider key",async()=>{
 const f=reminderFixture(),allowed=f.deps.checkReminderDelivery,deliver=f.deps.deliver;
 f.deps.deliver=async mail=>{f.calls.push(mail);throw Error("simulated timeout");};
 assert.equal((await send("club","delivery",f.deps)).state,"UNCERTAIN");
 const first=f.row.firstAttemptAt;
 f.deps.checkReminderDelivery=async()=>{f.advance(120001);return allowed();};
 assert.equal((await send("club","delivery",f.deps)).state,"WAITING");
 assert.equal(f.row.state,"UNCERTAIN");assert.equal(f.row.attempts,1);assert.deepEqual(f.row.firstAttemptAt,first);
 assert.equal(f.calls.length,1);
 f.deps.deliver=deliver;f.deps.checkReminderDelivery=allowed;
 assert.equal((await send("club","delivery",f.deps)).state,"SENT");
 assert.equal(f.calls.length,2);assert.deepEqual(f.calls[1],f.calls[0]);assert.equal(f.row.attempts,2);
});
test("only confirmed provider proof allows a reminder to proceed",async()=>{
 const f=reminderFixture();
 f.deps.checkReminderDelivery=async()=>({status:"ALLOWED",reason:"PROVIDER_UNAVAILABLE"});
 assert.equal((await send("club","delivery",f.deps)).state,"WAITING");
 assert.equal(f.row.providerCheckState,"UNKNOWN");assert.equal(f.calls.length,0);
 assert.equal(f.row.state,"PREPARED");assert.equal(f.row.attempts,0);
});
test("reminder approval must still be current at handoff, including the exact deadline",async()=>{
 for(const delay of [499,500,501]){
  const f=reminderFixture(),allowed=f.deps.checkReminderDelivery;
  f.advance(1800000-500);
  f.deps.checkReminderDelivery=async()=>{f.advance(delay);return allowed();};
  const result=await send("club","delivery",f.deps);
  assert.equal(result.state,delay<500?"SENT":"HELD");
  assert.equal(f.calls.length,Number(delay<500));assert.equal(f.row.attempts,f.calls.length);
 }
});
test("a serialization abort at the final reminder check preserves retry state and rechecks responses",async()=>{
 for(const prior of ["PREPARED","UNCERTAIN"]){
  const f=reminderFixture(),transaction=f.deps.db.$transaction;
  if(prior==="UNCERTAIN")Object.assign(f.row,{state:prior,attempts:1,firstAttemptAt:new Date(+f.deps.now()-60000)});
  const {attempts,firstAttemptAt}=f.row;
  let transactions=0;
  f.deps.db.$transaction=async work=>{
   if(++transactions===2)throw Object.assign(Error("synthetic conflict"),{code:"P2034"});
   return transaction(work);
  };
  assert.equal((await send("club","delivery",f.deps)).state,"WAITING");
  assert.equal(f.row.state,prior);assert.equal(f.row.attempts,attempts);assert.equal(f.row.leaseToken,null);
  assert.deepEqual(f.row.firstAttemptAt,firstAttemptAt);assert.equal(f.calls.length,0);
  f.tx.personConsentDecision.findFirst=async()=>({id:"new-response"});
  await assert.rejects(send("club","delivery",f.deps),/RESPONSE_RECORDED/);
  assert.equal(f.calls.length,0);assert.equal(f.row.attempts,attempts);
 }
});
test("a database abort recording reminder proof cannot spend a provider attempt",async()=>{
 for(const status of ["ALLOWED","UNKNOWN","BLOCKED"]){
  for(const prior of ["PREPARED","UNCERTAIN"]){
   const f=reminderFixture(),table=f.deps.db.consentInvitationDelivery,save=table.updateMany;
   if(prior==="UNCERTAIN")Object.assign(f.row,{state:prior,attempts:2,firstAttemptAt:new Date(+f.deps.now()-60000)});
   const {attempts,firstAttemptAt}=f.row;
   const reason={ALLOWED:"PROVIDER_CONFIRMED",UNKNOWN:"PROVIDER_UNAVAILABLE",BLOCKED:"PROVIDER_SUPPRESSED"}[status];
   f.deps.checkReminderDelivery=async()=>({status,reason});
   let writes=0;
   table.updateMany=async args=>{
    if(++writes===1)throw Object.assign(Error("synthetic conflict"),{code:"P2034"});
    return save(args);
   };
   const result=await send("club","delivery",f.deps);
   assert.equal(result.state,status==="BLOCKED"?"HELD":"WAITING");
   assert.equal(writes,2);assert.equal(f.row.state,status==="BLOCKED"?"HELD":prior);
   assert.equal(f.row.attempts,attempts);assert.deepEqual(f.row.firstAttemptAt,firstAttemptAt);
   assert.equal(f.row.leaseToken,null);assert.equal(f.row.leaseUntil,null);
   assert.equal(f.row.providerCheckState,status);assert.equal(f.calls.length,0);
   if(status==="ALLOWED"){
    f.tx.personConsentDecision.findFirst=async()=>({id:"new-response"});
    await assert.rejects(send("club","delivery",f.deps),/RESPONSE_RECORDED/);
    assert.equal(f.calls.length,0);
   }
  }
 }
});
test("an aborted reminder metadata write never releases a successor's lease",async()=>{
 const f=reminderFixture(),table=f.deps.db.consentInvitationDelivery,save=table.updateMany;
 let writes=0;
 table.updateMany=async args=>{
  if(++writes===1){
   f.row.leaseToken="successor";
   throw Object.assign(Error("synthetic deadlock"),{code:"P2010",meta:{code:"40P01"}});
  }
  return save(args);
 };
 assert.equal((await send("club","delivery",f.deps)).state,"BUSY");
 assert.equal(f.row.leaseToken,"successor");assert.equal(f.row.state,"SENDING");
 assert.equal(f.calls.length,0);
});
test("only a known rollback retries reminder lease cleanup and only once",async()=>{
 for(const code of ["P2034","P2024"]){
  const f=reminderFixture(),table=f.deps.db.consentInvitationDelivery;
  f.deps.checkReminderDelivery=async()=>({status:"UNKNOWN",reason:"PROVIDER_UNAVAILABLE"});
  let writes=0;
  table.updateMany=async()=>{writes++;throw Object.assign(Error("storage unavailable"),{code});};
  await assert.rejects(send("club","delivery",f.deps),/storage unavailable/);
  assert.equal(writes,code==="P2034"?2:1);assert.equal(f.calls.length,0);
 }
});
test("a database abort after simulated reminder handoff keeps the attempt uncertain",async()=>{
 const f=reminderFixture(),table=f.deps.db.consentInvitationDelivery,save=table.updateMany;
 table.updateMany=async args=>{
  if(args.data.state==="SENT")throw Object.assign(Error("aborted after handoff"),{code:"P2034"});
  return save(args);
 };
 assert.equal((await send("club","delivery",f.deps)).state,"UNCERTAIN");
 assert.equal(f.row.state,"UNCERTAIN");assert.equal(f.row.attempts,1);assert.equal(f.calls.length,1);
 assert.deepEqual(f.row.firstAttemptAt,f.deps.now());
});

test("an original invitation is held for a recorded current subject response without a provider attempt",async()=>{
 const f=fixture();
 f.tx.personConsentDecision.findFirst=async({where})=>{
  assert.equal(where.tenantId,"club");assert.equal(where.personId,"child");assert.equal(where.templateVersionId,"policy");assert.equal(where.wordingHash,"a".repeat(64));
  assert.ok(where.category.in.includes("WEBSITE_GROUP_PHOTOS"));assert.equal(where.category.in.length,6);
  return {id:"recorded-response"};
 };
 assert.equal((await send("club","delivery",f.deps)).state,"HELD");
 assert.equal(f.row.state,"HELD");assert.equal(f.row.attempts,0);assert.equal(f.row.leaseToken,null);assert.equal(f.calls.length,0);
});
test("a shared mailbox response stops all original routes for its own subject but not a sibling or a distinct approved policy",async()=>{
 const records=[{tenantId:"club",personId:"child",templateVersionId:"policy",wordingHash:"a".repeat(64),category:"VIDEO_PUBLICATION"}];
 const lookup=async({where})=>records.some(r=>r.tenantId===where.tenantId&&r.personId===where.personId&&r.templateVersionId===where.templateVersionId&&r.wordingHash===where.wordingHash&&where.category.in.includes(r.category))?{id:"response"}:null;
 for(const [subjectPersonId,responderPersonId,templateVersionId,wordingHash,expected] of [
  ["child","parent","policy","a".repeat(64),"HELD"],
  ["child","other-parent","policy","a".repeat(64),"HELD"],
  ["sibling","parent","policy","a".repeat(64),"SENT"],
  ["child","parent","new-policy","b".repeat(64),"SENT"]
 ]){
  const f=fixture();f.tx.personConsentDecision.findFirst=lookup;
  f.tx.personConsentInvitationLink.findFirst=async()=>({subjectPersonId,responderPersonId,templateVersionId,wordingHash,responder:{email:message.to}});
  assert.equal((await send("club","delivery",f.deps)).state,expected);assert.equal(f.calls.length,expected==="SENT"?1:0);
 }
});
test("a response after original lease claim prevents handoff and restores the prior attempt ledger",async()=>{
 for(const prior of ["PREPARED","UNCERTAIN"]){
  const f=fixture();let reads=0;
  if(prior==="UNCERTAIN")Object.assign(f.row,{state:prior,attempts:1,firstAttemptAt:new Date("2026-12-15T11:55:00Z")});
  const previousAttempts=f.row.attempts,previousFirst=f.row.firstAttemptAt;
  f.tx.personConsentDecision.findFirst=async()=>++reads===1?null:{id:"new-response"};
  assert.equal((await send("club","delivery",f.deps)).state,"HELD");assert.equal(reads,2);assert.equal(f.calls.length,0);
  assert.equal(f.row.attempts,previousAttempts);assert.deepEqual(f.row.firstAttemptAt,previousFirst);assert.equal(f.row.leaseToken,null);
 }
});
test("an unavailable post-claim response check restores the previous unsent state and requires a fresh recheck",async()=>{
 const f=fixture();let reads=0;
 f.tx.personConsentDecision.findFirst=async()=>{if(++reads===2)throw Error("synthetic read failure");return null;};
 assert.equal((await send("club","delivery",f.deps)).state,"WAITING");assert.equal(f.calls.length,0);
 assert.equal(f.row.state,"PREPARED");assert.equal(f.row.attempts,0);assert.equal(f.row.firstAttemptAt,null);assert.equal(f.row.leaseToken,null);
 f.tx.personConsentDecision.findFirst=async()=>({id:"arrived"});
 assert.equal((await send("club","delivery",f.deps)).state,"HELD");assert.equal(f.calls.length,0);
});
test("an original lease lost or expired during the final subject check cannot hand off",async()=>{
 for(const lost of [true,false]){
  const f=fixture();let reads=0;
  f.tx.personConsentDecision.findFirst=async()=>{if(++reads===2){if(lost)f.row.leaseToken="other-worker";else f.advance(120001);}return null;};
  assert.equal((await send("club","delivery",f.deps)).state,lost?"BUSY":"WAITING");assert.equal(f.calls.length,0);
  if(!lost){assert.equal(f.row.attempts,0);assert.equal(f.row.leaseToken,null);}
 }
});
test("original handoff rechecks issuer permission and waits on a confirmed ownership-write rollback",async()=>{
 const revoked=fixture();let checks=0;
 revoked.deps.authorize=async()=>++checks===1?{tenantId:"club",actorPersonId:"staff"}:null;
 assert.equal((await send("club","delivery",revoked.deps)).state,"HELD");
 assert.equal(revoked.row.attempts,0);assert.equal(revoked.calls.length,0);
 const f=fixture(),update=f.deps.db.consentInvitationDelivery.updateMany;let writes=0;
 f.deps.db.consentInvitationDelivery.updateMany=async args=>{
  if(++writes===1)throw Object.assign(Error("synthetic serialization rollback"),{code:"P2034"});
  return update(args);
 };
 assert.equal((await send("club","delivery",f.deps)).state,"WAITING");
 assert.equal(f.row.state,"PREPARED");assert.equal(f.row.attempts,0);assert.equal(f.calls.length,0);
});

test("original handoff revalidates recipient, link, association, authority and approval after claim",async()=>{
 for(const cause of ["email","revoked","subject","wording","guardian","objection","audit","queue-approval"]){
  const f=fixture();let calls=0;
  const original=f.tx.personConsentInvitationLink.findFirst;
  f.deps.authorize=async()=>{
   if(++calls===2){
    if(cause==="email")f.tx.personConsentInvitationLink.findFirst=async()=>({...await original(),responder:{email:"changed@example.invalid"}});
    if(cause==="revoked")f.tx.personConsentInvitationLink.findFirst=async()=>null;
    if(cause==="subject")f.tx.personConsentInvitationLink.findFirst=async()=>({...await original(),subjectPersonId:"other"});
    if(cause==="wording")f.tx.personConsentInvitationLink.findFirst=async()=>({...await original(),wordingHash:"b".repeat(64)});
    if(cause==="guardian")f.tx.guardianRelationship.findFirst=async()=>null;
    if(cause==="objection")f.tx.personConsentAuthorityDeclaration.findMany=async()=>[{reviews:[]}];
    if(cause==="audit")f.tx.consentCampaignAuditEvent.findFirst=async()=>null;
    if(cause==="queue-approval")f.row.reviewFingerprint="b".repeat(64);
   }
   return {tenantId:"club",actorPersonId:"staff"};
  };
  assert.equal((await send("club","delivery",f.deps)).state,"HELD",cause);
  assert.equal(f.calls.length,0,cause);assert.equal(f.row.attempts,0,cause);assert.equal(f.row.leaseToken,null,cause);
 }
});

test("original final ownership check rejects a queue approval or lease change during the eligibility read",async()=>{
 for(const change of ["approval","lease"]){
  const f=fixture();let reads=0;
  f.tx.personConsentDecision.findFirst=async()=>{
   if(++reads===2){if(change==="approval")f.row.reviewFingerprint="b".repeat(64);else f.row.leaseUntil=new Date(+f.row.leaseUntil-1000);}
   return null;
  };
  assert.equal((await send("club","delivery",f.deps)).state,"HELD",change);
  assert.equal(f.row.attempts,0);assert.equal(f.calls.length,0);assert.equal(f.row.leaseToken,null);
 }
});

test("an aborted initial claim never hands off or spends an attempt; an explicit retry checks fresh response evidence",async()=>{
 for(const answered of [false,true]){
  const f=fixture(),read=f.tx.consentInvitationDelivery.findFirst;
  const error=Object.assign(new Error("Synthetic claim rollback"),{code:"P2034"});
  let claimReads=0;
  f.tx.consentInvitationDelivery.findFirst=async args=>{if(++claimReads===1)throw error;return read(args);};
  await assert.rejects(send("club","delivery",f.deps),e=>e===error);
  assert.equal(f.row.state,"PREPARED");assert.equal(f.row.attempts,0);
  assert.equal(f.row.leaseToken,null);assert.equal(f.calls.length,0);
  f.tx.personConsentDecision.findFirst=async({where})=>{
   assert.equal(where.tenantId,"club");assert.equal(where.personId,"child");
   assert.equal(where.templateVersionId,"policy");assert.equal(where.wordingHash,"a".repeat(64));
   return answered?{id:"new-response"}:null;
  };
  assert.equal((await send("club","delivery",f.deps)).state,answered?"HELD":"SENT");
  assert.equal(f.calls.length,Number(!answered));assert.equal(f.row.attempts,Number(!answered));
 }
});

const {withSyntheticCampaignRollback}=await import("./campaign-preparation-test-retry.mjs");
test("recipient mutation serialization restores the disposable snapshot rather than issuing cleanup SQL on an aborted one",async()=>{
 let attempts=0,cleanupWrites=0,handoffs=0,held=0;
 const error=Object.assign(new Error("Synthetic PostgreSQL serialization"),{name:"DriverAdapterError",cause:{originalCode:"40001"}});
 const db={$transaction:async work=>{
  attempts++;
  const f=fixture(),update=f.deps.db.consentInvitationDelivery.updateMany;
  f.tx.consentInvitationDelivery.updateMany=async args=>{
   cleanupWrites++;
   if(attempts===1)throw Object.assign(new Error("Current transaction aborted"),{code:"25P02"});
   return update(args);
  };
  return work({...f.tx,synthetic:f});
 }};
 const completed=await withSyntheticCampaignRollback(db,async(tx,mark,scope)=>{
  const f=tx.synthetic;
  let authorizations=0;
  const read=f.tx.personConsentInvitationLink.findFirst;
  f.deps.db=scope.db;
  f.deps.authorize=async()=>{
   if(++authorizations===2)await scope.run(async()=>{
    if(attempts===1)throw error;
    f.tx.personConsentInvitationLink.findFirst=async args=>({...await read(args),responder:{email:"changed@example.invalid"}});
   });
   return {tenantId:"club",actorPersonId:"staff"};
  };
  f.deps.deliver=async()=>{mark();handoffs++;throw Error("Unexpected fake handoff");};
  assert.equal((await send("club","delivery",f.deps)).state,"HELD");
  assert.equal(authorizations,2);assert.equal(f.row.attempts,0);
  assert.equal(f.row.firstAttemptAt,null);assert.equal(f.row.leaseToken,null);held++;
 });
 assert.equal(completed,2);assert.equal(attempts,2);assert.equal(cleanupWrites,1);
 assert.equal(held,1);assert.equal(handoffs,0);
});

test("a reminder cannot hand off under a changed queue approval after recipient proof",async()=>{
 for(const change of ["fingerprint","reviewer","reviewTime","approval","original","leaseDeadline"]){
  const f=reminderFixture(),allowed=f.deps.checkReminderDelivery;
  f.deps.checkReminderDelivery=async()=>{
   if(change==="fingerprint")f.row.reviewFingerprint="c".repeat(64);
   if(change==="reviewer")f.row.reviewedByPersonId="other-staff";
   if(change==="reviewTime")f.row.reviewedAt=new Date(+f.row.reviewedAt+1);
   if(change==="approval")f.tx.consentCampaignAuditEvent.findFirst=async()=>null;
   if(change==="original")f.row.reminderOfInvitationId="other-original";
   if(change==="leaseDeadline")f.row.leaseUntil=new Date(+f.row.leaseUntil+1);
   return allowed();
  };
  assert.equal((await send("club","delivery",f.deps)).state,"HELD",change);
  assert.equal(f.calls.length,0,change);assert.equal(f.row.attempts,0,change);
  assert.equal(f.row.leaseToken,null,change);
  assert.equal(f.row.providerCheckState,null,change);
 }
});
test("the final reminder proof write must still match the reviewed queue and lease",async()=>{
 const f=reminderFixture(),save=f.deps.db.consentInvitationDelivery.updateMany;
 f.deps.db.consentInvitationDelivery.updateMany=async args=>{
  if(args.data.providerCheckState==="ALLOWED"&&!Object.hasOwn(args.data,"state"))f.row.reviewFingerprint="c".repeat(64);
  return save(args);
 };
 assert.equal((await send("club","delivery",f.deps)).state,"HELD");
 assert.equal(f.calls.length,0);assert.equal(f.row.attempts,0);
 assert.equal(f.row.leaseToken,null);
});

test("post-proof reminder approval lookup binds the original audit and exact delivery",async()=>{
 const f=reminderFixture();let reads=0;
 f.tx.consentCampaignAuditEvent.findFirst=async({where})=>{
  if(++reads===1)return {id:"approval-event"};
  assert.deepEqual(where,{id:"approval-event",tenantId:"club",campaignKey:f.row.campaignKey,kind:"APPROVED",
   queueFingerprint:f.row.reviewFingerprint,actorPersonId:f.row.reviewedByPersonId,createdAt:f.row.reviewedAt,
   validUntil:{gt:f.deps.now()},deliveryIdsJson:{array_contains:["delivery"]}});
  return {id:"approval-event"};
 };
 assert.equal((await send("club","delivery",f.deps)).state,"SENT");
 assert.equal(reads,2);assert.equal(f.calls.length,1);
});
test("a verified provider response cannot move a reminder to another subject or approved wording",async()=>{
 for(const changed of ["subjectPersonId","responderPersonId","templateVersionId","wordingHash"]){
  const f=reminderFixture(),allowed=f.deps.checkReminderDelivery,read=f.tx.personConsentInvitationLink.findFirst;
  f.deps.checkReminderDelivery=async()=>{
   f.tx.personConsentInvitationLink.findFirst=async args=>{
    const link=await read(args);
    return args.where.id==="original"?{...link,[changed]:changed==="wordingHash"?"b".repeat(64):"different"}:link;
   };
   return allowed();
  };
  assert.equal((await send("club","delivery",f.deps)).state,"HELD",changed);
  assert.equal(f.calls.length,0,changed);assert.equal(f.row.attempts,0,changed);
  assert.equal(f.row.providerCheckState,null,changed);
 }
});

test("blocked or unknown evidence cannot be attached to a reminder whose original changed during lookup",async()=>{
 for(const status of ["BLOCKED","UNKNOWN"]){
  const f=reminderFixture();
  f.deps.checkReminderDelivery=async()=>{
   f.row.reminderOfInvitationId="other-original";
   return {status,reason:status==="BLOCKED"?"PROVIDER_SUPPRESSED":"PROVIDER_UNAVAILABLE"};
  };
  assert.equal((await send("club","delivery",f.deps)).state,"HELD");
  assert.equal(f.row.providerCheckState,null);assert.equal(f.row.providerCheckReason,null);
  assert.equal(f.row.providerCheckedAt,null);assert.equal(f.row.attempts,0);
  assert.equal(f.row.leaseToken,null);assert.equal(f.calls.length,0);
 }
});

test("a reminder retry checks the exact tenant original invitation and recipient again, keeping the provider idempotency key",async()=>{
 const f=reminderFixture(),checks=[],handoffs=[];
 f.deps.checkReminderDelivery=async input=>{checks.push(input);return {status:"ALLOWED",reason:"PROVIDER_CONFIRMED"};};
 f.deps.deliver=async mail=>{handoffs.push(mail);if(handoffs.length===1)throw Error("Synthetic uncertain response");return {providerMessageId:"synthetic-no-provider"};};
 assert.equal((await send("club","delivery",f.deps)).state,"UNCERTAIN");
 assert.equal((await send("club","delivery",f.deps)).state,"SENT");
 const expected={tenantId:"club",originalInvitationId:"original",recipient:message.to};
 assert.deepEqual(checks,[expected,expected]);assert.deepEqual(handoffs[0],handoffs[1]);
 assert.equal(handoffs[0].idempotencyKey,"sce-consent-invitation-delivery");assert.equal(f.row.attempts,2);
});

test("a failed clock immediately after provider evidence never consumes an unsent reminder attempt",async()=>{
 for(const status of ["ALLOWED","BLOCKED","UNKNOWN"])for(const fault of ["invalid","throw","regressed"])for(const uncertain of [false,true]){
  const f=reminderFixture(),realNow=f.deps.now,start=+realNow();
  if(uncertain)Object.assign(f.row,{state:"UNCERTAIN",attempts:1,firstAttemptAt:new Date(start-60000)});
  const previous={state:f.row.state,attempts:f.row.attempts,firstAttemptAt:f.row.firstAttemptAt};
  Object.assign(f.row,{providerCheckState:"ALLOWED",providerCheckReason:"PROVIDER_CONFIRMED",providerCheckedAt:new Date(start-1000)});
  let checked=false;
  f.deps.checkReminderDelivery=async()=>{
   checked=true;
   return {status,reason:status==="ALLOWED"?"PROVIDER_CONFIRMED":status==="BLOCKED"?"PROVIDER_SUPPRESSED":"PROVIDER_UNAVAILABLE"};
  };
  f.deps.now=()=>{
   if(!checked)return realNow();
   checked=false;
   if(fault==="throw")throw Error("Synthetic clock unavailable");
   return new Date(fault==="invalid"?NaN:start-1);
  };
  assert.equal((await send("club","delivery",f.deps)).state,status==="BLOCKED"?"HELD":"WAITING",status+"/"+fault);
  assert.equal(f.row.state,status==="BLOCKED"?"HELD":previous.state);
  assert.equal(f.row.attempts,previous.attempts);assert.deepEqual(f.row.firstAttemptAt,previous.firstAttemptAt);
  assert.equal(f.row.leaseToken,null);assert.equal(f.row.leaseUntil,null);assert.equal(f.calls.length,0);
  assert.equal(f.row.providerCheckState,null);assert.equal(f.row.providerCheckReason,null);assert.equal(f.row.providerCheckedAt,null);
  if(status!=="BLOCKED"){
   f.deps.now=realNow;
   f.deps.checkReminderDelivery=async(args)=>{assert.deepEqual(args,{tenantId:"club",originalInvitationId:"original",recipient:message.to});return {status:"ALLOWED",reason:"PROVIDER_CONFIRMED"};};
   assert.equal((await send("club","delivery",f.deps)).state,"SENT");
   assert.equal(f.calls.length,1);assert.equal(f.row.attempts,previous.attempts+1);
  }
 }
});
test("clock failure after provider evidence never overwrites a successor or accepts a changed review binding",async()=>{
 for(const change of ["lease","review"]){
  const f=reminderFixture(),realNow=f.deps.now;
  f.deps.checkReminderDelivery=async()=>{
   if(change==="lease")f.row.leaseToken="successor";
   else f.row.reviewFingerprint="b".repeat(64);
   f.deps.now=()=>new Date(NaN);
   return {status:"ALLOWED",reason:"PROVIDER_CONFIRMED"};
  };
  assert.equal((await send("club","delivery",f.deps)).state,change==="lease"?"BUSY":"HELD");
  assert.equal(f.calls.length,0);
  if(change==="lease"){assert.equal(f.row.leaseToken,"successor");assert.equal(f.row.attempts,1);}
  else{assert.equal(f.row.leaseToken,null);assert.equal(f.row.attempts,0);assert.equal(f.row.providerCheckState,null);}
  f.deps.now=realNow;
 }
});

test("manual early reminder carries timing choice through final checks and still requires sending permission",async()=>{
 for(const enabled of [false,true]){
  const f=reminderFixture();
  f.row.campaignKey+="-manual";
  f.row.preparationFingerprint=preparationHash("club",f.row.campaignKey,[f.row.dedupeKey]);
  f.deps.reminderDeliveryEnabled=enabled;
  const find=f.tx.consentInvitationDelivery.findFirst;
  f.tx.consentInvitationDelivery.findFirst=async args=>args.where.invitationId==="original"?{sentAt:new Date(+f.deps.now()-1000)}:find(args);
  if(enabled)assert.equal((await send("club","delivery",f.deps)).state,"SENT");
  else await assert.rejects(send("club","delivery",f.deps));
  assert.equal(f.calls.length,enabled?1:0);
 }
});

const {planCsvRecipient,CSV_ROUTE_MARKER}=await import("./csv-recipient-routing.ts");
const {normalizeImportContactSnapshot}=await import("../people/import-contacts.ts");
const {createHash}=await import("node:crypto");
function csvSelfFixture(tenantId,id,email,now){
 const subject={id,firstName:"Synthetic",lastName:"Adult",displayName:null,imageUrl:null,dateOfBirth:new Date("1990-01-01"),email:"canonical@example.invalid",externalIdentities:[{source:"SFV:fixture",externalPersonId:id}]};
 const contactJson=normalizeImportContactSnapshot({version:1,emails:{private:email,business:""},phones:{private:"",mobile:"",mobileOwner:"",businessDirect:"",businessSwitchboard:""},address:{street:"",additional:"",postalCode:"",city:"",region:"",country:""},guardians:[]});
 const snapshot={personId:id,source:"SFV:fixture",externalPersonId:id,sourceRecordKind:"MEMBER_DIRECTORY",contactJson,fingerprint:createHash("sha256").update(JSON.stringify(contactJson)).digest("hex")};
 const marker=CSV_ROUTE_MARKER+planCsvRecipient(tenantId,subject,[snapshot],now).routes[0].fingerprint;
 return {subject,snapshot,marker};
}

test("CSV adult route delivers to the accepted address, not the account profile, and retains only its binding",async()=>{
 const f=fixture();
 const csv=csvSelfFixture("club","self",message.to,f.deps.now());
 const wording={locale:"de",title:"Policy",emailNotice:"Email",selfDeclaration:"Self",guardianDeclaration:"Guardian",intentDeclaration:"Intent",reviewNotice:"Review",allowSelfDeclarations:true,allowGuardianDeclarations:true};
 f.tx.personConsentInvitationLink.findFirst=async()=>({subjectPersonId:"self",responderPersonId:"self",templateVersionId:"policy",wordingHash:"a".repeat(64),responder:{email:csv.subject.email}});
 f.tx.person={...f.tx.person,findMany:async()=>[csv.subject]};
 f.tx.personImportContactSnapshot={findMany:async()=>[csv.snapshot]};
 f.tx.consentSelfRecipientRoute={findMany:async()=>[{subjectPersonId:"self",reason:csv.marker,subject:csv.subject,contactFingerprint:selfRecipientContactFingerprint({...csv.subject,email:message.to}),policy:{wordingJson:wording},policyWordingHash:authorityPolicyHash(wording)}]};
 f.row.envelopeJson={...f.row.envelopeJson,csvSelfRoute:csv.marker};
 assert.equal((await send("club","delivery",f.deps)).state,"SENT");
 assert.equal(f.calls[0].to,message.to);assert.notEqual(f.calls[0].to,csv.subject.email);
 assert.deepEqual(f.row.envelopeJson,{csvSelfRoute:csv.marker});
});

test("address evidence is isolated from invitation content and authenticates tenant, delivery and invitation",()=>{const f=fixture();const evidence=encryptSentRecipient(f.scope,message.to,secret,"key");assert.equal(decryptSentRecipient(f.scope,evidence,id=>id==="key"?secret:undefined),message.to);for(const field of ["tenantId","deliveryId","invitationId"])assert.throws(()=>decryptSentRecipient({...f.scope,[field]:"foreign"},evidence,()=>secret));assert.throws(()=>decryptSentRecipient(f.scope,evidence,()=>undefined));assert.throws(()=>decryptSentRecipient(f.scope,JSON.stringify({...JSON.parse(evidence),tag:Buffer.alloc(16).toString("base64url")}),()=>secret));assert.throws(()=>decryptSentRecipient(f.scope,JSON.stringify(f.row.envelopeJson),()=>secret));});
