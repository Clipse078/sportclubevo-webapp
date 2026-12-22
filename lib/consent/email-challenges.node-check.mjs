import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {issueConsentEmailChallenge:issue,verifyConsentEmailChallenge:verify,resolveConsentMailboxSession:session}=await import("./email-challenges.ts");
const {createConsentEmailCode,consentRecipientHash,matchesConsentEmailCode,normalizedConsentEmail}=await import("./email-code-core.ts");
const {consentLinkTokenHash}=await import("./invitation-links.ts");
const key=Buffer.alloc(32,7),token=Buffer.alloc(32,4).toString("base64url");
function fixture(){
 const state={date:new Date("2026-12-14T22:00:00Z"),email:"parent@example.invalid",rows:[],sent:[],allowed:true,active:true,templateStatus:"APPROVED"};
 const link={id:"invite",tenantId:"a",responderPersonId:"guardian",subjectPersonId:"child",templateVersionId:"v1",wordingHash:"a".repeat(64),tokenHash:consentLinkTokenHash(token),expiresAt:new Date(state.date.getTime()+86400000),revokedAt:null};
 const matches=(row,where)=>Object.entries(where).every(([k,v])=>{
  if(k==="template")return v.status.in.includes(state.templateStatus);
  if(k==="responder")return v.tenantId==="a"&&state.active===v.isActive;
  if(k==="invitation")return matches(link,v);
  if(v&&typeof v==="object"){if("gt" in v)return row[k]>v.gt;if("not" in v)return row[k]!==v.not;}
  return row[k]===v;
 });
 const tx={$queryRaw:async()=>[],personConsentInvitationLink:{findFirst:async({where})=>matches(link,where)?link:null},person:{findFirst:async({where})=>where.tenantId==="a"&&where.id==="guardian"&&state.active?{email:state.email}:null},
  personConsentEmailChallenge:{
   findFirst:async({where,orderBy,select})=>{const rows=state.rows.filter(row=>matches(row,where));if(orderBy)rows.sort((a,b)=>b.createdAt-a.createdAt);const row=rows[0];return row&&select?.invitation?{expiresAt:row.expiresAt,invitation:{expiresAt:link.expiresAt,responder:{email:state.email},deliveries:link.deliveries}}:row??null;},
   create:async({data})=>{const row={attempts:0,deliveryState:"PENDING",invalidatedAt:null,verifiedAt:null,sessionHash:null,sessionExpiresAt:null,...data};state.rows.push(row);return row;},
   updateMany:async({where,data})=>{let count=0;for(const row of state.rows)if(matches(row,where)){Object.assign(row,data);count++;}return {count};},
   update:async({where,data})=>Object.assign(state.rows.find(row=>row.id===where.id),data),
  }};
 const deps={db:{$transaction:async work=>{const before=structuredClone(state.rows);try{return await work(tx);}catch(e){state.rows=before;throw e;}}},now:()=>new Date(state.date),deliveryEnabled:true,activeSecretVersion:"v1",secret:version=>version==="v1"?key:undefined,throttle:async()=>state.allowed,deliver:async input=>{state.sent.push(input);}};
 return {state,link,deps,tx};
}
test("codes are HMAC-bound to tenant challenge invitation and recipient with strong server secrets",()=>{
 const recipientHash=consentRecipientHash("a","parent@example.invalid",key),scope={tenantId:"a",invitationId:"i",challengeId:"c",recipientHash};
 const value=createConsentEmailCode(scope,key);assert.match(value.code,/^\d{6}$/);assert.notEqual(value.codeHash,value.code);assert.equal(matchesConsentEmailCode(scope,value.code,value.codeHash,key),true);
 for(const change of [{tenantId:"b"},{challengeId:"other"},{invitationId:"other"},{recipientHash:"b".repeat(64)}])assert.equal(matchesConsentEmailCode({...scope,...change},value.code,value.codeHash,key),false);
 assert.throws(()=>createConsentEmailCode(scope,Buffer.alloc(8)));
 assert.notEqual(consentRecipientHash("b","parent@example.invalid",key),recipientHash);
 assert.equal(normalizedConsentEmail("  Parent@EXAMPLE.invalid "),"Parent@example.invalid");assert.equal(normalizedConsentEmail("bad address@example.invalid"),null);
});
test("issue uses canonical email stores no raw code or email and honours delivery disablement",async()=>{
 const f=fixture(),challenge=await issue("a",token,f.deps);assert.equal(f.state.sent[0].recipient,"parent@example.invalid");
 const row=f.state.rows[0];assert.equal(Object.values(row).includes(f.state.sent[0].code),false);assert.equal(JSON.stringify(row).includes("parent@example.invalid"),false);assert.equal(row.deliveryState,"SENT");assert.equal(challenge.challengeId,row.id);
 const g=fixture();g.deps.deliveryEnabled=false;await assert.rejects(issue("a",token,g.deps));assert.equal(g.state.rows.length,0);assert.equal(g.state.sent.length,0);
});
test("five failed attempts commit and lock the code even when the correct code follows",async()=>{
 const f=fixture(),challenge=await issue("a",token,f.deps),correct=f.state.sent[0].code,wrong=correct==="000000"?"000001":"000000";
 for(let n=1;n<=5;n++){assert.equal(await verify("a",token,challenge.challengeId,wrong,f.deps),null);assert.equal(f.state.rows[0].attempts,n);}
 assert.equal(await verify("a",token,challenge.challengeId,correct,f.deps),null);assert.equal(f.state.rows[0].verifiedAt,null);
});
test("successful codes are single-use and return mailbox identity without granting authority",async()=>{
 const f=fixture(),challenge=await issue("a",token,f.deps),result=await verify("a",token,challenge.challengeId,f.state.sent[0].code,f.deps);
 assert.ok(result);assert.equal(JSON.stringify(f.state.rows[0]).includes(result.sessionToken),false);
 assert.equal(await verify("a",token,challenge.challengeId,f.state.sent[0].code,f.deps),null);
 const identity=await session("a",token,result.sessionToken,f.deps);assert.equal(identity.subjectPersonId,"child");assert.equal(identity.responderPersonId,"guardian");
 for(const absent of ["authorityEvidenceId","permissions","consent","email"])assert.equal(absent in identity,false);
});
test("resends have a cooldown and invalidate prior challenges and mailbox sessions",async()=>{
 const f=fixture(),first=await issue("a",token,f.deps),verified=await verify("a",token,first.challengeId,f.state.sent[0].code,f.deps);
 await assert.rejects(issue("a",token,f.deps),/too soon/);f.state.date=new Date(f.state.date.getTime()+61000);
 const second=await issue("a",token,f.deps);assert.notEqual(second.challengeId,first.challengeId);
 assert.equal(await session("a",token,verified.sessionToken,f.deps),null);assert.equal(await verify("a",token,first.challengeId,f.state.sent[0].code,f.deps),null);
});
test("changed recipient expired challenges revoked invitations and throttling fail closed",async()=>{
 const f=fixture(),challenge=await issue("a",token,f.deps);f.state.email="other@example.invalid";
 assert.equal(await verify("a",token,challenge.challengeId,f.state.sent[0].code,f.deps),null);assert.ok(f.state.rows[0].invalidatedAt);
 const g=fixture(),expired=await issue("a",token,g.deps);g.state.date=new Date(g.state.date.getTime()+600001);assert.equal(await verify("a",token,expired.challengeId,g.state.sent[0].code,g.deps),null);
 const h=fixture();h.link.revokedAt=h.state.date;await assert.rejects(issue("a",token,h.deps));assert.equal(h.state.sent.length,0);
 const denied=fixture();denied.state.allowed=false;await assert.rejects(issue("a",token,denied.deps));assert.equal(denied.state.rows.length,0);
});
test("failed delivery cannot leave a verifiable pending code",async()=>{
 const f=fixture();f.deps.deliver=async()=>{throw Error("provider private details");};
 await assert.rejects(issue("a",token,f.deps),/Consent email unavailable/);assert.equal(f.state.rows[0].deliveryState,"FAILED");assert.equal(f.state.rows[0].verifiedAt,null);
});

function afterPreparation(f,change){
 const transaction=f.deps.db.$transaction;let calls=0;
 f.deps.db.$transaction=async(...args)=>{
  const result=await transaction(...args);
  if(++calls===1)await change();
  return result;
 };
}
test("committed code cannot be handed off after the bound recipient, invitation or challenge changes",async()=>{
 for(const mode of ["email","revoked","inactive","expired","shortened","invalidated","subject","wording","policy","hash","code","session"]){
  const f=fixture();
  afterPreparation(f,()=>{
   if(mode==="email")f.state.email="changed@example.invalid";
   if(mode==="revoked")f.link.revokedAt=f.state.date;
   if(mode==="inactive")f.state.active=false;
   if(mode==="expired")f.state.date=new Date(f.state.date.getTime()+600001);
   if(mode==="shortened")f.link.expiresAt=new Date(f.state.date.getTime()+120000);
   if(mode==="invalidated")f.state.rows[0].invalidatedAt=f.state.date;
   if(mode==="subject")f.link.subjectPersonId="other-child";
   if(mode==="wording")f.link.wordingHash="b".repeat(64);
   if(mode==="policy")f.state.templateStatus="DRAFT";
   if(mode==="hash")f.state.rows[0].recipientHash="c".repeat(64);
   if(mode==="code")f.state.rows[0].codeHash="d".repeat(64);
   if(mode==="session")f.state.rows[0].sessionExpiresAt=new Date(f.state.date.getTime()+60000);
  });
  await assert.rejects(issue("a",token,f.deps),/Consent email unavailable/,mode);
  assert.equal(f.state.sent.length,0,mode);
  assert.equal(f.state.rows.length,1);
  assert.ok(f.state.rows[0].deliveryState==="FAILED"||f.state.rows[0].invalidatedAt,mode);
  assert.equal(f.state.rows[0].verifiedAt,null);
 }
});
test("unavailable fresh handoff check never calls provider and leaves no verifiable code",async()=>{
 const f=fixture(),tx=f.deps.db.$transaction;let calls=0;
 f.deps.db.$transaction=async(...args)=>{if(++calls===2)throw Error("private read failure");return tx(...args);};
 await assert.rejects(issue("a",token,f.deps),/Consent email unavailable/);
 assert.equal(f.state.sent.length,0);assert.equal(f.state.rows[0].deliveryState,"FAILED");
});

test("a clock crossing the handoff deadline after the fresh committed read fails closed",async()=>{
 const f=fixture(),tx=f.deps.db.$transaction;let calls=0;
 f.deps.db.$transaction=async(...args)=>{
  const result=await tx(...args);
  if(++calls===2)f.state.date=new Date(f.state.date.getTime()+600000);
  return result;
 };
 await assert.rejects(issue("a",token,f.deps),/Consent email unavailable/);
 assert.equal(f.state.sent.length,0);assert.equal(f.state.rows[0].deliveryState,"FAILED");
});
test("retryable serialization abort rechecks current binding and does not hand off a revoked invitation",async()=>{
 const f=fixture(),tx=f.deps.db.$transaction;let calls=0;
 f.deps.db.$transaction=async(...args)=>{
  if(++calls===2){f.link.revokedAt=f.state.date;throw Object.assign(Error("serialization abort"),{code:"P2034"});}
  return tx(...args);
 };
 await assert.rejects(issue("a",token,f.deps),/Consent email unavailable/);
 assert.equal(calls,4);assert.equal(f.state.sent.length,0);assert.equal(f.state.rows[0].deliveryState,"FAILED");
});
test("eligible and retired invitation codes use one extra bounded read, then one handoff",async()=>{
 for(const status of ["APPROVED","RETIRED"]){
  const f=fixture(),tx=f.deps.db.$transaction;f.state.templateStatus=status;let calls=0;
  f.deps.db.$transaction=async(...args)=>{calls++;return tx(...args);};
  await issue("a",token,f.deps);
  assert.equal(calls,3);assert.equal(f.state.sent.length,1);assert.equal(f.state.rows[0].deliveryState,"SENT");
 }
});

test("mailbox identity expires during recipient verification or before the transaction returns",async()=>{
 for(const boundary of ["recipient","commit"]){
  const f=fixture(),issued=await issue("a",token,f.deps),verified=await verify("a",token,issued.challengeId,f.state.sent[0].code,f.deps);
  assert.ok(verified);
  const deadline=verified.expiresAt;
  f.state.date=new Date(+deadline-1);
  if(boundary==="recipient"){
   const getSecret=f.deps.secret;
   f.deps.secret=version=>{f.state.date=new Date(+deadline);return getSecret(version);};
  }else{
   const transaction=f.deps.db.$transaction;
   f.deps.db.$transaction=async(...args)=>{const result=await transaction(...args);f.state.date=new Date(+deadline);return result;};
  }
  assert.equal(await session("a",token,verified.sessionToken,f.deps),null,boundary);
 }
});
test("a shortened invitation caps mailbox identity expiry and cannot outlive the invitation",async()=>{
 const f=fixture(),issued=await issue("a",token,f.deps),verified=await verify("a",token,issued.challengeId,f.state.sent[0].code,f.deps);
 assert.ok(verified);
 f.link.expiresAt=new Date(+f.state.date+500);
 const identity=await session("a",token,verified.sessionToken,f.deps);
 assert.ok(identity);assert.equal(+identity.expiresAt,+f.link.expiresAt);
 const getSecret=f.deps.secret;
 f.deps.secret=version=>{f.state.date=new Date(+f.link.expiresAt);return getSecret(version);};
 assert.equal(await session("a",token,verified.sessionToken,f.deps),null);
});
test("future or invalid verification timestamps never yield mailbox identity",async()=>{
 for(const invalid of [new Date(NaN),new Date("2026-12-15T22:00:00Z")]){
  const f=fixture(),issued=await issue("a",token,f.deps),verified=await verify("a",token,issued.challengeId,f.state.sent[0].code,f.deps);
  assert.ok(verified);f.state.rows[0].verifiedAt=invalid;
  assert.equal(await session("a",token,verified.sessionToken,f.deps),null);
 }
});

test("a successful code cannot return an unusable mailbox session if the invitation expires before commit returns",async()=>{
 for(const remaining of [1,0,-1]){
  const f=fixture();
  f.link.expiresAt=new Date(+f.state.date+1000);
  const issued=await issue("a",token,f.deps),deadline=f.link.expiresAt;
  f.state.date=new Date(+deadline-2);
  const transaction=f.deps.db.$transaction;
  let calls=0;
  f.deps.db.$transaction=async(...args)=>{
   const result=await transaction(...args);
   calls++;
   f.state.date=new Date(+deadline-remaining);
   return result;
  };
  const verified=await verify("a",token,issued.challengeId,f.state.sent[0].code,f.deps);
  assert.equal(calls,1);
  assert.equal(f.state.sent.length,1); // the original fake handoff only
  assert.equal(f.state.rows.length,1);
  assert.equal(f.state.rows[0].attempts,1);
  if(remaining>0){
   assert.ok(verified);assert.equal(+verified.expiresAt,+deadline);
  }else{
   assert.equal(verified,null, "no session token at or after the current deadline");
  }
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

const {selfRecipientContactFingerprint}=await import("./self-recipient-routing.ts");
test("a CSV self invitation's code uses the exact issued CSV binding and never the differing canonical address",async()=>{
 const f=fixture(),email="accepted@example.invalid";
 f.link.subjectPersonId=f.link.responderPersonId="adult";
 const csv=csvSelfFixture("a","adult",email,f.state.date);
 f.state.email=csv.subject.email;
 f.link.deliveries=[{state:"SENT",envelopeJson:{csvSelfRoute:csv.marker}}];
 f.tx.person.findMany=async()=>[csv.subject];
 f.tx.personImportContactSnapshot={findMany:async()=>[csv.snapshot]};
 const route={reason:csv.marker,revokedAt:null,templateVersionId:f.link.templateVersionId,wordingHash:f.link.wordingHash,contactFingerprint:selfRecipientContactFingerprint({...csv.subject,email})};
 f.tx.consentSelfRecipientRoute={findUnique:async()=>route};
 const challenge=await issue("a",token,f.deps);
 assert.equal(f.state.sent[0].recipient,email);
 assert.notEqual(f.state.sent[0].recipient,f.state.email);
 const verified=await verify("a",token,challenge.challengeId,f.state.sent[0].code,f.deps);assert.ok(verified);
 assert.ok(await session("a",token,verified.sessionToken,f.deps));
 route.revokedAt=f.state.date;
 assert.equal(await session("a",token,verified.sessionToken,f.deps),null);
});
