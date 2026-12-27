import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {recordConsentAuthorityDeclaration:record,reviewConsentAuthorityDeclaration:review,approveConsentAuthorityPolicy:approve}=await import("./declaration-service.ts");
const {authorityPolicyHash}=await import("./authority-policy.ts");
const {consentLinkTokenHash}=await import("./invitation-links.ts");
const {consentRecipientHash}=await import("./email-code-core.ts");
const invitationToken=Buffer.alloc(32,5).toString("base64url"),sessionToken=Buffer.alloc(32,6).toString("base64url"),secret=Buffer.alloc(32,7);
const wording=()=>({locale:"de",title:"Synthetic policy",emailNotice:"Synthetic email notice",selfDeclaration:"Synthetic self declaration",guardianDeclaration:"Synthetic guardian declaration",intentDeclaration:"Synthetic signing intent",reviewNotice:"Synthetic review notice",allowSelfDeclarations:true,allowGuardianDeclarations:true});
const answer=()=>({signedName:"Synthetic Parent",basis:"GUARDIAN",authorityConfirmed:true,intentConfirmed:true,knownObjection:"NO"});
function fixture(){
 const date=new Date("2026-12-14T22:00:00Z");
 const state={date,policy:{id:"policy",tenantId:"a",locale:"de",wordingJson:wording(),wordingHash:authorityPolicyHash(wording()),status:"APPROVED",approvedByPersonId:"reviewer",approvedAt:date},
  link:{id:"invite",tenantId:"a",subjectPersonId:"child",responderPersonId:"parent",templateVersionId:"v1",wordingHash:"a".repeat(64),tokenHash:consentLinkTokenHash(invitationToken),revokedAt:null,expiresAt:new Date(date.getTime()+3600000)},
  challenge:{id:"challenge",tenantId:"a",invitationId:"invite",sessionHash:consentLinkTokenHash(sessionToken),invalidatedAt:null,verifiedAt:date,sessionExpiresAt:new Date(date.getTime()+600000),deliveryState:"SENT",recipientHash:consentRecipientHash("a","parent@example.invalid",secret),secretVersion:"v1"},
  people:[{id:"parent",tenantId:"a",firstName:"Synthetic",lastName:"Parent",displayName:null,email:"parent@example.invalid",isActive:true},{id:"reviewer",tenantId:"a",firstName:"Synthetic",lastName:"Reviewer",isActive:true}],
  declarations:[],reviews:[]};
 const match=(record,where)=>Object.entries(where).every(([key,value])=>{
  if(key==="template")return true;
  if(value&&typeof value==="object"){if("gt" in value)return record[key]>value.gt;if("not" in value)return record[key]!==value.not;}
  return record[key]===value;
 });
 const tx={$queryRaw:async()=>[],person:{findFirst:async({where})=>state.people.find(p=>match(p,where))??null},
  personConsentInvitationLink:{findFirst:async({where})=>match(state.link,where)?state.link:null},
  personConsentEmailChallenge:{findFirst:async({where})=>match(state.challenge,where)?state.challenge:null},
  personConsentAuthorityPolicyVersion:{findFirst:async({where})=>match(state.policy,where)?state.policy:null,update:async({data})=>Object.assign(state.policy,data)},
  personConsentAuthorityDeclaration:{
   findFirst:async({where})=>state.declarations.find(row=>match(row,where))??null,
   findMany:async()=>state.declarations.filter(row=>row.outcome==="REVIEW_REQUIRED"||state.reviews.some(review=>review.declarationId===row.id&&review.decision==="REJECTED")).map(row=>({reviews:state.reviews.filter(review=>review.declarationId===row.id).sort((a,b)=>b.sequence-a.sequence).slice(0,1)})),
   create:async({data})=>{state.declarations.push(data);return data;},
  },
  personConsentAuthorityReview:{
   findFirst:async({where,orderBy})=>{const rows=state.reviews.filter(row=>match(row,where));if(orderBy)rows.sort((a,b)=>b.sequence-a.sequence);return rows[0]??null;},
   create:async({data})=>{const resolution=data.resolutionJson;const value={...data,resolutionJson:{objectionResolved:resolution.objectionResolved,subjectRightsSatisfied:resolution.subjectRightsSatisfied,authorityConfirmed:resolution.authorityConfirmed}};state.reviews.push(value);return value;},
  }};
 const db={$transaction:async work=>{const before=structuredClone({policy:state.policy,declarations:state.declarations,reviews:state.reviews});try{return await work(tx);}catch(e){Object.assign(state,before);throw e;}}};
 const mail={db,now:()=>new Date(state.date),deliveryEnabled:false,activeSecretVersion:"v1",secret:version=>version==="v1"?secret:undefined,throttle:async()=>true,deliver:async()=>{throw Error("no mail in declaration");}};
 const deps={mail,assess:async()=>({subjectRights:"SATISFIED",expectedResponder:true})};
 const staff={db,now:mail.now,authorize:async()=>({tenantId:"a",actorPersonId:"reviewer"})};
 const command=(patch={})=>({tenantId:"a",invitationToken,mailboxSessionToken:sessionToken,policyVersionId:"policy",policyWordingHash:state.policy.wordingHash,requestKey:"request",answer:answer(),...patch});
 return {state,tx,deps,staff,command};
}
test("accepted declaration preserves exact answers time policy and mailbox evidence without granting media",async()=>{
 const f=fixture(),result=await record(f.command(),f.deps);assert.equal(result.outcome,"ACCEPTED");assert.equal(f.state.declarations.length,1);
 const saved=f.state.declarations[0];assert.deepEqual(saved.responseJson,answer());assert.equal(saved.mailboxChallengeId,"challenge");assert.equal(saved.policyWordingHash,f.state.policy.wordingHash);assert.equal(saved.createdAt.getTime(),f.state.date.getTime());
 assert.equal((await record(f.command(),f.deps)).replayed,true);assert.equal(f.state.declarations.length,1);
 await assert.rejects(record(f.command({answer:{...answer(),knownObjection:"YES"}}),f.deps),/Conflicting/);
 assert.equal("authorityEvidenceId" in result,false);
});
test("adult member self declaration uses the same canonical workflow without a guardian",async()=>{
 const f=fixture();f.state.link.subjectPersonId="parent";
 assert.equal((await record(f.command({answer:{...answer(),basis:"SELF"}}),f.deps)).outcome,"ACCEPTED");
});
test("expired mailbox revoked invitation and unapproved policy cannot record a declaration",async()=>{
 for(const change of [f=>f.state.challenge.sessionExpiresAt=f.state.date,f=>f.state.link.revokedAt=f.state.date,f=>f.state.policy.status="DRAFT"]){
  const f=fixture();change(f);await assert.rejects(record(f.command(),f.deps));assert.equal(f.state.declarations.length,0);
 }
});
test("an objection hold survives a fresh declaration and requires explicit staff resolution",async()=>{
 const f=fixture(),first=await record(f.command({answer:{...answer(),knownObjection:"YES"}}),f.deps);
 assert.equal(first.outcome,"REVIEW_REQUIRED");
 const next=await record(f.command({requestKey:"new-claim"}),f.deps);assert.equal(next.outcome,"WAITING_REVIEW");assert.ok(f.state.declarations[1].reviewReasonsJson.includes("OPEN_REVIEW"));
 const cmd={tenantId:"a",declarationId:first.declarationId,decision:"APPROVED",reason:"Synthetic documented resolution",requestKey:"review",resolution:{authorityConfirmed:true,objectionResolved:false,subjectRightsSatisfied:true}};
 await assert.rejects(review(cmd,f.staff),/explicit resolution/);assert.equal(f.state.reviews.length,0);
 const approved=await review({...cmd,resolution:{...cmd.resolution,objectionResolved:true}},f.staff);assert.equal(approved.sequence,1);
 assert.equal((await review({...cmd,resolution:{...cmd.resolution,objectionResolved:true}},f.staff)).replayed,true);
 await assert.rejects(review({...cmd,reason:"changed",resolution:{...cmd.resolution,objectionResolved:true}},f.staff),/Conflicting/);
});
test("a missing signing intent is recorded as declined and cannot be approved by staff",async()=>{
 const f=fixture(),declined=await record(f.command({answer:{...answer(),intentConfirmed:false}}),f.deps);assert.equal(declined.outcome,"DECLINED");
 await assert.rejects(review({tenantId:"a",declarationId:declined.declarationId,decision:"APPROVED",reason:"Synthetic",requestKey:"override",resolution:{authorityConfirmed:true,objectionResolved:true,subjectRightsSatisfied:true}},f.staff));
});
test("authority policy approval is scoped reviewed and bound to immutable exact wording",async()=>{
 const f=fixture();f.state.policy.status="DRAFT";f.state.policy.approvedByPersonId=null;f.state.policy.approvedAt=null;
 const cmd={tenantId:"a",policyVersionId:"policy",wordingHash:f.state.policy.wordingHash};assert.equal((await approve(cmd,f.staff)).replayed,false);assert.equal((await approve(cmd,f.staff)).replayed,true);
 f.state.policy.wordingJson.title="tampered";await assert.rejects(approve(cmd,f.staff),/integrity/);
 const g=fixture();g.staff.authorize=async()=>null;await assert.rejects(approve(cmd,g.staff),/denied/);
});
test("expiry after declaration insertion rolls the record back",async()=>{
 const f=fixture(),create=f.tx.personConsentAuthorityDeclaration.create;f.tx.personConsentAuthorityDeclaration.create=async input=>{const saved=await create(input);f.state.date=new Date(f.state.date.getTime()+1200000);return saved;};
 await assert.rejects(record(f.command(),f.deps),/expired/);assert.equal(f.state.declarations.length,0);
});

test("stale staff decisions cannot overwrite another review and exact retries remain idempotent",async()=>{
 const f=fixture(),decl=await record(f.command({answer:{...answer(),knownObjection:"YES"}}),f.deps);
 const cmd={tenantId:"a",declarationId:decl.declarationId,decision:"APPROVED",reason:"Synthetic resolved",requestKey:"staff-review",expectedSequence:0,resolution:{authorityConfirmed:true,objectionResolved:true,subjectRightsSatisfied:true}};
 const saved=await review(cmd,f.staff);assert.equal(saved.sequence,1);
 assert.equal((await review(cmd,f.staff)).replayed,true);
 await assert.rejects(review({...cmd,requestKey:"stale-second",decision:"REJECTED"},f.staff),/review changed/);
 assert.equal(f.state.reviews.length,1);
 await assert.rejects(review({...cmd,requestKey:"invalid",expectedSequence:-1},f.staff),/Invalid authority review sequence/);
});

test("assessment receives exact current verified mailbox and policy from server-owned session",async()=>{
 const f=fixture();let calls=0;
 f.deps.assess=async(tx,binding)=>{
  assert.equal(tx,f.tx);calls++;
  assert.deepEqual(binding,{tenantId:"a",subjectPersonId:"child",responderPersonId:"parent",templateVersionId:"v1",wordingHash:"a".repeat(64),policyVersionId:"policy",policyWordingHash:f.state.policy.wordingHash,invitationId:"invite",mailboxChallengeId:"challenge",mailboxVerifiedAt:f.state.date,checkedAt:f.state.date});
  return {subjectRights:"REVIEW_REQUIRED",expectedResponder:false};
 };
 const result=await record(f.command({mailboxChallengeId:"injected",subjectPersonId:"other",templateVersionId:"other-media",wordingHash:"b".repeat(64)}),f.deps);
 assert.equal(result.outcome,"REVIEW_REQUIRED");assert.equal(calls,1);
 assert.equal(f.state.declarations[0].mailboxChallengeId,"challenge");
});

test("exact declaration replay still requires the current approved intact policy",async()=>{
 for(const change of [f=>f.state.policy.status="RETIRED",f=>f.state.policy.status="DRAFT",f=>f.state.policy.wordingJson.title="Tampered"]){
  const f=fixture(),first=await record(f.command(),f.deps);
  assert.equal(first.outcome,"ACCEPTED");change(f);
  await assert.rejects(record(f.command(),f.deps),/Authority policy/);
  assert.equal(f.state.declarations.length,1);
  assert.equal(f.state.declarations[0].outcome,"ACCEPTED");
 }
});
test("exact declaration replay fails closed when mailbox expiry is crossed reading the prior record",async()=>{
 const f=fixture();await record(f.command(),f.deps);
 const find=f.tx.personConsentAuthorityDeclaration.findFirst;
 f.tx.personConsentAuthorityDeclaration.findFirst=async args=>{
  const result=await find(args);f.state.date=new Date(+f.state.challenge.sessionExpiresAt);return result;
 };
 await assert.rejects(record(f.command(),f.deps),/mailbox expired/);
 assert.equal(f.state.declarations.length,1);
});

const adapterAbort=code=>Object.assign(Error("synthetic adapter abort"),{name:"DriverAdapterError",cause:{originalCode:code}});
// Aborts before commit, inside the fixture transaction, restore all writes.
function injectConfirmedAborts(f,codes,afterRollback=()=>{}){
 const transaction=f.deps.mail.db.$transaction;let calls=0;
 f.deps.mail.db.$transaction=async(work,options)=>{
  assert.equal(options.isolationLevel,"Serializable");
  const attempt=++calls;
  try{return await transaction(async tx=>{
   const result=await work(tx);
   if(attempt<=codes.length)throw adapterAbort(codes[attempt-1]);
   return result;
  },options);}catch(error){await afterRollback(attempt,error);throw error;}
 };
 return ()=>calls;
}
test("adapter-only confirmed serialization and deadlock aborts retry a whole declaration without duplicate writes",async()=>{
 for(const codes of [["40001"],["40P01"],["40001","40P01"]]){
  const f=fixture();let assessments=0;const assess=f.deps.assess;
  f.deps.assess=async(tx,binding)=>{assessments++;assert.equal(binding.subjectPersonId,"child");assert.equal(binding.responderPersonId,"parent");assert.equal(binding.wordingHash,"a".repeat(64));return assess(tx,binding);};
  const calls=injectConfirmedAborts(f,codes,()=>assert.equal(f.state.declarations.length,0));
  const result=await record(f.command(),f.deps);
  assert.equal(result.outcome,"ACCEPTED");assert.equal(calls(),codes.length+1);assert.equal(assessments,calls());
  assert.equal(f.state.declarations.length,1);assert.equal(f.state.declarations[0].id,result.declarationId);
  assert.equal((await record(f.command(),f.deps)).replayed,true);assert.equal(f.state.declarations.length,1);
 }
});
test("a confirmed declaration abort rechecks exact current mailbox and approved policy before another write",async()=>{
 for(const drift of ["mailbox","deadline","policy"]){
  const f=fixture();const calls=injectConfirmedAborts(f,["40001"],attempt=>{
   assert.equal(f.state.declarations.length,0);
   if(attempt!==1)return;
   if(drift==="mailbox")f.state.people[0].email="changed@example.invalid";
   if(drift==="deadline")f.state.date=new Date(+f.state.challenge.sessionExpiresAt);
   if(drift==="policy")f.state.policy.status="RETIRED";
  });
  await assert.rejects(record(f.command(),f.deps),/Authority (policy|declaration mailbox)/,drift);
  assert.equal(calls(),2,drift);assert.equal(f.state.declarations.length,0,drift);
 }
});
test("declaration adapter retry exhaustion remains bounded and ambiguous or unrelated errors do not retry",async()=>{
 for(const codes of [["40001","40P01","40001","40001"],["25P02"],["23505"],["08006"]]){
  const f=fixture();const calls=injectConfirmedAborts(f,codes);
  await assert.rejects(record(f.command(),f.deps),error=>error.name==="DriverAdapterError"&&error.cause.originalCode===codes[Math.min(codes.length,3)-1]);
  assert.equal(calls(),codes.length>1?3:1);assert.equal(f.state.declarations.length,0);
 }
});
test("a retried staff review never overwrites a concurrent objection resolution or duplicates a committed sequence",async()=>{
 const f=fixture(),decl=await record(f.command({answer:{...answer(),knownObjection:"YES"}}),f.deps);
 const cmd={tenantId:"a",declarationId:decl.declarationId,decision:"APPROVED",reason:"Synthetic explicit resolution",requestKey:"new-staff-review",expectedSequence:0,resolution:{authorityConfirmed:true,objectionResolved:true,subjectRightsSatisfied:true}};
 const calls=injectConfirmedAborts(f,["40P01"],attempt=>{
  if(attempt!==1)return;assert.equal(f.state.reviews.length,0);
  f.state.reviews.push({id:"concurrent-review",tenantId:"a",declarationId:decl.declarationId,sequence:1,decision:"REJECTED",requestKey:"other-staff-review"});
 });
 await assert.rejects(review(cmd,f.staff),/Authority review changed/);
 assert.equal(calls(),2);assert.equal(f.state.reviews.length,1);assert.equal(f.state.reviews[0].id,"concurrent-review");
 const g=fixture(),pending=await record(g.command({answer:{...answer(),knownObjection:"YES"}}),g.deps);
 const retried=injectConfirmedAborts(g,["40001"]);
 const saved=await review({...cmd,declarationId:pending.declarationId},g.staff);
 assert.equal(retried(),2);assert.equal(saved.sequence,1);assert.equal(g.state.reviews.length,1);
 assert.equal((await review({...cmd,declarationId:pending.declarationId},g.staff)).replayed,true);assert.equal(g.state.reviews.length,1);
});

test("authority review denies own response, subject and mismatched subject in the transaction",async()=>{
 const f=fixture();
 const pending=await record(f.command({answer:{...f.command().answer,knownObjection:"YES"}}),f.deps);
 const command={tenantId:"a",subjectPersonId:"child",declarationId:pending.declarationId,decision:"APPROVED",reason:"Fictional review",requestKey:"independent",expectedSequence:0,resolution:{authorityConfirmed:true,objectionResolved:true,subjectRightsSatisfied:true}};
 await assert.rejects(review({...command,subjectPersonId:"foreign"},f.staff),/Independent/);
 await assert.rejects(review(command,{...f.staff,authorize:async()=>({tenantId:"a",actorPersonId:"parent"})}),/Independent/);
 assert.equal(f.state.reviews.length,0);
});
