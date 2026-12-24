import {test} from "node:test";import assert from "node:assert/strict";
import {registerHooks} from "node:module";
import {createHash,generateKeyPairSync} from "node:crypto";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {consentPublicJourneyDependencies:journey}=await import("./public-journey-service.ts");
const {consentLinkTokenHash:tokenHash}=await import("./invitation-links.ts");
const {consentRecipientHash}=await import("./email-code-core.ts");
const {createConsentTemplateVersion}=await import("./template-version.ts");
const {authorityPolicyHash}=await import("./authority-policy.ts");
const {CONSENT_CATEGORIES}=await import("./categories.ts");
const {verifyConsentReceipt,sealConsentReceipt}=await import("./receipt-core.ts");
const token=Buffer.alloc(32,4).toString("base64url"),session=Buffer.alloc(32,5).toString("base64url"),secret=Buffer.alloc(32,6);
const {privateKey,publicKey}=generateKeyPairSync("ed25519");
const date=new Date("2026-12-20T09:00:00Z"),tenantId="synthetic-club",origin="https://synthetic.example.invalid";
const template=createConsentTemplateVersion({tenantId,versionId:"v1"},{locale:"de",title:"Synthetic",introduction:"Synthetic",controller:"Synthetic",withdrawalInstructions:"Synthetic",privacyNotice:"Synthetic",purposes:CONSENT_CATEGORIES.map(category=>({category,label:category,description:"Synthetic"}))});
const wording={locale:"de",title:"Synthetic",emailNotice:"Synthetic",selfDeclaration:"Synthetic",guardianDeclaration:"Synthetic",intentDeclaration:"Synthetic",reviewNotice:"Synthetic",allowSelfDeclarations:true,allowGuardianDeclarations:true};
const policy={id:"policy",tenantId,status:"APPROVED",wordingHash:authorityPolicyHash(wording),wordingJson:wording};
const answer={signedName:"Synthetic Parent",basis:"GUARDIAN",authorityConfirmed:true,intentConfirmed:true,knownObjection:"NO"};
const requestKey="synthetic-refusal",answers={requestKey,selections:[{category:CONSENT_CATEGORIES[0],decision:"DENIED"}]};
function fixture(templateOverride){
 const activeTemplate=templateOverride??template;
 const state={clock:new Date(date),decisions:[],receipts:[],transactions:0,changeBeforeWrite:null,changeAfterReceipt:null,abortAfterWrite:null,conflictChecks:[],person:{id:"parent",tenantId,isActive:true,firstName:"Synthetic",lastName:"Parent",displayName:null,email:"parent@example.invalid"}};
 const link={id:"invite",tenantId,tokenHash:tokenHash(token),subjectPersonId:"child",responderPersonId:"parent",templateVersionId:"v1",wordingHash:activeTemplate.wordingHash,revokedAt:null,expiresAt:new Date(+date+3600000),template:{status:"APPROVED"}};
 const challenge={id:"challenge",tenantId,invitationId:link.id,sessionHash:tokenHash(session),invalidatedAt:null,verifiedAt:date,sessionExpiresAt:new Date(+date+600000),deliveryState:"SENT",recipientHash:consentRecipientHash(tenantId,state.person.email,secret),secretVersion:"v1"};
 const declaration={id:"declaration",tenantId,invitationId:link.id,mailboxChallengeId:challenge.id,mailboxVerifiedAt:challenge.verifiedAt,policyVersionId:policy.id,policyWordingHash:policy.wordingHash,policy:{...policy},responseJson:answer,outcome:"ACCEPTED",reviews:[]};
 const declarations=[declaration];
 const proof={id:"decl_"+createHash("sha256").update(JSON.stringify([tenantId,link.id,challenge.id,declaration.id,null])).digest("hex"),tenantId,subjectPersonId:"child",actorPersonId:"parent",templateVersionId:"v1",wordingHash:activeTemplate.wordingHash,declarationId:declaration.id,authorityReviewId:null,authorityPolicyId:policy.id,declaration,verifiedAt:date,validUntil:new Date(+date+600000)};
 const templateRow={id:"v1",tenantId,locale:"de",status:"APPROVED",wordingHash:activeTemplate.wordingHash,wordingJson:activeTemplate.wording,approvedAt:date,approvedByPersonId:"parent"};
 const child={id:"child",tenantId,isActive:true,firstName:"Synthetic",lastName:"Child",displayName:null,email:null};
 const matches=(row,where)=>!!row&&Object.entries(where??{}).every(([k,v])=>{
  if(v&&typeof v==="object"&&!(v instanceof Date)){
   if("gt" in v)return row[k]>v.gt;if("lte" in v)return row[k]<=v.lte;if("not" in v)return row[k]!==v.not;if("in" in v)return v.in.includes(row[k]);
   return matches(row[k],v);
  }
  if(v instanceof Date)return row[k] instanceof Date&&+row[k]===+v;
  return row[k]===v;
 });
 const one=(row,where)=>matches(row,where)?row:null;
 const people=()=>[state.person,child];
 const db={$queryRaw:async(strings,...values)=>{
  if(!strings.join("").includes('AS "conflict"'))return [];
  const [tenant,subject,category,actor]=values;
  const categories=category.startsWith("[")?JSON.parse(category):[category];
  state.conflictChecks.push({tenant,subject,categories,actor});
  const latest=new Map();
  for(const row of state.decisions.filter(d=>d.tenantId===tenant&&d.personId===subject&&categories.includes(d.category)&&d.authority.actorPersonId!==actor).sort((a,b)=>b.sequence-a.sequence)){
   const key=JSON.stringify([row.category,row.authority.actorPersonId]);
   if(!latest.has(key))latest.set(key,row.decision);
  }
  return [{conflict:[...latest.values()].some(decision=>["DENIED","WITHDRAWN"].includes(decision))}];
 },
  personConsentInvitationLink:{findFirst:async({where})=>one(link,where)},
  personConsentEmailChallenge:{findFirst:async({where})=>one(challenge,where)},
  personConsentAuthorityDeclaration:{findFirst:async({where})=>declarations.filter(row=>matches(row,where)).at(-1)??null,findMany:async()=>[]},
  personConsentAuthorityEvidence:{findFirst:async({where})=>one(proof,where),findUnique:async({where})=>one(proof,where)},
  personConsentTemplateVersion:{findFirst:async({where})=>one(templateRow,where)},
  person:{findFirst:async({where})=>people().find(p=>matches(p,where))??null,findMany:async({where})=>people().filter(p=>matches(p,where))},
  personConsentAuthorityPolicyVersion:{findFirst:async({where})=>one(policy,where)},
  tenant:{findUnique:async()=>({name:"Synthetic club"}),findFirst:async()=>({name:"Synthetic club"})},
  personConsentDecision:{findFirst:async({where})=>state.decisions.filter(d=>matches(d,where)).sort((a,b)=>b.sequence-a.sequence)[0]??null,findMany:async({where,distinct})=>{const rows=state.decisions.filter(d=>matches(d,where));return distinct?[...new Map(rows.map(row=>[row.category,row])).values()]:rows;},create:async({data})=>{const row={...data,createdAt:new Date(state.clock),authority:{actorPersonId:"parent"}};state.decisions.push(row);return row;}},
  personConsentReceipt:{findUnique:async({where})=>state.receipts.find(r=>matches(r,where.tenantId_personId_requestKey))??null,findFirst:async({where})=>state.receipts.find(r=>matches(r,where))??null,create:async({data})=>{const row={...data,authority:{actorPersonId:"parent"}};state.receipts.push(row);state.changeAfterReceipt?.();return row;}}
 };
 db.$transaction=async work=>{
  const before={decisions:[...state.decisions],receipts:[...state.receipts]};
  if(++state.transactions===3)state.changeBeforeWrite?.();
  try{const result=await work(db);if(state.transactions===3)state.abortAfterWrite?.();return result;}catch(e){Object.assign(state,before);throw e;}
 };
 const cookieName="__Host-sce-consent-"+createHash("sha256").update(tenantId+":"+tokenHash(token)).digest("hex").slice(0,24);
 const request=new Request(origin+"/api/public/consent/"+tenantId,{headers:{cookie:cookieName+"="+session}});
 const mail={db,now:()=>new Date(state.clock),deliveryEnabled:false,activeSecretVersion:"v1",secret:version=>version==="v1"?secret:undefined,throttle:async()=>true,deliver:async()=>{throw Error("no delivery");}};
 const service=journey(request,{enabled:true,tenantId,allowedOrigin:origin,db,mail,policyVersionId:policy.id,policyWordingHash:policy.wordingHash,assess:async()=>({subjectRights:"SATISFIED",expectedResponder:true}),keys:{keyId:"synthetic",privateKey,publicKeys:{synthetic:publicKey}},throttle:async()=>({allowed:true})});
 return {state,challenge,declaration,declarations,link,proof,service,templateRow,db,request};
}
test("current verified mailbox yields a signed refusal and exact replay",async()=>{
 const f=fixture(),first=await f.service.submit(tenantId,token,answers);
 assert.equal(first.ok,true);assert.equal(first.receipt.payload.verifiedEmail,"parent@example.invalid");
 assert.equal(verifyConsentReceipt(first.receipt,{keyId:"synthetic",publicKey},tenantId),true);
 const replay=await f.service.submit(tenantId,token,answers);assert.deepEqual(replay,first);assert.equal(f.state.decisions.length,1);assert.equal(f.state.receipts.length,1);
});
test("changed responder address after verifier proof must roll back choices and receipt",async()=>{
 const f=fixture();f.state.changeBeforeWrite=()=>{f.state.person.email="changed@example.invalid";};
 await assert.rejects(f.service.submit(tenantId,token,answers),/mailbox|verification/i);
 assert.equal(f.state.decisions.length,0);assert.equal(f.state.receipts.length,0);
});
test("resend invalidation and current-policy or declaration mismatch after proof fail closed",async()=>{
 for(const change of [
  f=>{f.challenge.invalidatedAt=date;},
  f=>{f.challenge.sessionHash=tokenHash(Buffer.alloc(32,8).toString("base64url"));},
  f=>{f.declaration.mailboxChallengeId="different-challenge";},
  f=>{f.declaration.policyWordingHash="d".repeat(64);},
  f=>{f.declaration.policy.status="RETIRED";},
  f=>{f.declaration.policy.wordingJson={...wording,title:"Changed wording"};},
  f=>{f.declaration.outcome="DECLINED";},
  f=>{f.proof.authorityReviewId="missing-review";},
 ]){
  const f=fixture();f.state.changeBeforeWrite=()=>change(f);
  await assert.rejects(f.service.submit(tenantId,token,answers),/mailbox|verification|authority/i);
  assert.equal(f.state.decisions.length,0);assert.equal(f.state.receipts.length,0);
 }
});
test("mailbox expiry or invalidation during receipt storage rolls back the entire submission",async()=>{
 for(const change of [f=>{f.challenge.invalidatedAt=date;},f=>{f.state.clock=new Date(+date+600001);},f=>{f.state.person.email="changed@example.invalid";}]){
  const f=fixture();f.state.changeAfterReceipt=()=>change(f);
  await assert.rejects(f.service.submit(tenantId,token,answers),/mailbox|verification/i);
  assert.equal(f.state.decisions.length,0);assert.equal(f.state.receipts.length,0);
 }
});
test("stale session cannot replay the receipt; original signed refusal is unchanged",async()=>{
 const f=fixture(),first=await f.service.submit(tenantId,token,answers);assert.equal(first.ok,true);
 f.state.transactions=0;f.state.changeBeforeWrite=()=>{f.state.person.email="changed@example.invalid";};
 await assert.rejects(f.service.submit(tenantId,token,answers),/mailbox|verification/i);
 assert.equal(f.state.decisions.length,1);assert.deepEqual(f.state.receipts[0].envelopeJson,first.receipt);
});
test("retired original wording still allows a fresh signed withdrawal with current mailbox",async()=>{
 const f=fixture();f.templateRow.status="RETIRED";f.link.template.status="RETIRED";
 const saved=await f.service.submit(tenantId,token,{requestKey:"synthetic-withdrawal",selections:[{category:CONSENT_CATEGORIES[0],decision:"WITHDRAWN"}]});
 assert.equal(saved.ok,true);assert.equal(saved.receipt.payload.choices[0].decision,"WITHDRAWN");
 assert.equal(verifyConsentReceipt(saved.receipt,{keyId:"synthetic",publicKey},tenantId),true);
});

test("newer same-session declaration supersedes previously minted authority proof",async()=>{
 for(const outcome of ["DECLINED","ACCEPTED"]){
  const f=fixture();
  f.state.changeBeforeWrite=()=>f.declarations.push({...f.declaration,id:"newer-declaration",outcome});
  await assert.rejects(f.service.submit(tenantId,token,answers),/mailbox|verification|authority/i);
  assert.equal(f.state.decisions.length,0);assert.equal(f.state.receipts.length,0);
 }
});
test("newer declaration during receipt storage invalidates the in-flight decision",async()=>{
 const f=fixture();f.state.changeAfterReceipt=()=>f.declarations.push({...f.declaration,id:"newer-declined",outcome:"DECLINED"});
 await assert.rejects(f.service.submit(tenantId,token,answers),/mailbox|verification|authority/i);
 assert.equal(f.state.decisions.length,0);assert.equal(f.state.receipts.length,0);
});

test("newer declined declaration also blocks stale replay without altering the original receipt",async()=>{
 const f=fixture(),first=await f.service.submit(tenantId,token,answers);assert.equal(first.ok,true);
 f.state.transactions=0;f.state.changeBeforeWrite=()=>f.declarations.push({...f.declaration,id:"newer-declined",outcome:"DECLINED"});
 await assert.rejects(f.service.submit(tenantId,token,answers),/mailbox|verification|authority/i);
 assert.equal(f.state.decisions.length,1);assert.deepEqual(f.state.receipts[0].envelopeJson,first.receipt);
});

function historicalDecision(sequence,decision,actorPersonId,patch={}){
 return {tenantId,personId:"child",category:CONSENT_CATEGORIES[0],sequence,decision,requestKey:"historical-"+sequence,authority:{actorPersonId},...patch};
}
const grant={requestKey:"synthetic-grant",selections:[{category:CONSENT_CATEGORIES[0],decision:"GRANTED"}]};
test("a representative's later refusal must not hide another representative's unresolved objection",async()=>{
 for(const decision of ["DENIED","WITHDRAWN"]){
  const f=fixture();
  f.state.decisions.push(historicalDecision(1,decision,"other-parent"),historicalDecision(2,"DENIED","parent"));
  await assert.rejects(f.service.submit(tenantId,token,grant),/Conflicting representative decision/);
  assert.equal(f.state.decisions.length,2);assert.equal(f.state.receipts.length,0);
 }
});
test("an objection remains held when a third representative has a newer grant",async()=>{
 const f=fixture();
 f.state.decisions.push(historicalDecision(1,"DENIED","other-parent"),historicalDecision(2,"GRANTED","third-parent"));
 await assert.rejects(f.service.submit(tenantId,token,grant),/Conflicting representative decision/);
 assert.equal(f.state.decisions.length,2);assert.equal(f.state.receipts.length,0);
});
test("a superseded objection, unrelated purpose, tenant or subject does not block this verified grant",async()=>{
 const f=fixture();
 f.state.decisions.push(historicalDecision(1,"DENIED","other-parent"),historicalDecision(2,"GRANTED","other-parent"),
  historicalDecision(3,"WITHDRAWN","other-parent",{personId:"sibling"}),historicalDecision(4,"DENIED","other-parent",{tenantId:"foreign-tenant"}),
  historicalDecision(5,"DENIED","other-parent",{category:CONSENT_CATEGORIES[1]}));
 const result=await f.service.submit(tenantId,token,grant);
 assert.equal(result.ok,true);assert.equal(f.state.receipts.length,1);
 assert.equal(verifyConsentReceipt(result.receipt,{keyId:"synthetic",publicKey},tenantId),true);
});

test("all requested grants share one bounded objection read per atomic access check",async()=>{
 const f=fixture(),selections=CONSENT_CATEGORIES.map(category=>({category,decision:"GRANTED"}));
 const submitted=await f.service.submit(tenantId,token,{requestKey:"all-grants",selections});
 assert.equal(submitted.ok,true);assert.equal(f.state.decisions.length,9);
 assert.deepEqual(f.state.conflictChecks,Array.from({length:2},()=>({tenant:tenantId,subject:"child",categories:[...CONSENT_CATEGORIES],actor:"parent"})));
 const replay=await f.service.submit(tenantId,token,{requestKey:"all-grants",selections:[...selections].reverse()});
 assert.deepEqual(replay,submitted);assert.equal(f.state.decisions.length,9);assert.equal(f.state.conflictChecks.length,4);
});
test("only granted purposes are checked, independently of newer grants to other purposes",async()=>{
 const f=fixture(),[first,second,third]=CONSENT_CATEGORIES;
 f.state.decisions.push(historicalDecision(1,"WITHDRAWN","other-parent",{category:second}),historicalDecision(2,"GRANTED","other-parent",{category:first}));
 const selections=[{category:first,decision:"GRANTED"},{category:second,decision:"GRANTED"},{category:third,decision:"DENIED"}];
 await assert.rejects(f.service.submit(tenantId,token,{requestKey:"mixed-held",selections}),/Conflicting representative decision/);
 assert.equal(f.state.receipts.length,0);assert.equal(f.state.decisions.length,2);
 assert.deepEqual(f.state.conflictChecks,[{tenant:tenantId,subject:"child",categories:[first,second],actor:"parent"}]);
 const accepted=fixture();
 accepted.state.decisions.push(historicalDecision(1,"WITHDRAWN","other-parent",{category:third}));
 const result=await accepted.service.submit(tenantId,token,{requestKey:"mixed-ok",selections});
 assert.equal(result.ok,true);
 assert.deepEqual(accepted.state.conflictChecks,Array.from({length:2},()=>({tenant:tenantId,subject:"child",categories:[first,second],actor:"parent"})));
 const refusal=fixture(),saved=await refusal.service.submit(tenantId,token,{requestKey:"all-refused",selections:CONSENT_CATEGORIES.map(category=>({category,decision:"DENIED"}))});
 assert.equal(saved.ok,true);assert.equal(refusal.state.conflictChecks.length,0);
});

test("adapter serialization abort after receipt storage retries without duplicate signed decisions",async()=>{
 const f=fixture();
 f.state.abortAfterWrite=()=>{throw Object.assign(Error("atomic synthetic abort"),{name:"DriverAdapterError",cause:{originalCode:"40001"}});};
 const first=await f.service.submit(tenantId,token,answers);
 assert.equal(first.ok,true);assert.equal(f.state.transactions,5); // 4 through retry, 1 read-only disclosure gate.
 assert.equal(f.state.decisions.length,1);assert.equal(f.state.receipts.length,1);
 assert.equal(verifyConsentReceipt(first.receipt,{keyId:"synthetic",publicKey},tenantId),true);
 const replay=await f.service.submit(tenantId,token,answers);
 assert.deepEqual(replay,first);assert.equal(f.state.decisions.length,1);assert.equal(f.state.receipts.length,1);
});
test("a mailbox invalidated during an aborted receipt attempt cannot be retried as a valid submission",async()=>{
 const f=fixture();
 f.state.abortAfterWrite=()=>{f.challenge.invalidatedAt=date;throw Object.assign(Error("atomic synthetic abort"),{name:"DriverAdapterError",cause:{originalCode:"40001"}});};
 await assert.rejects(f.service.submit(tenantId,token,answers),/mailbox|verification/i);
 assert.equal(f.state.transactions,4);assert.equal(f.state.decisions.length,0);assert.equal(f.state.receipts.length,0);
});

test("public declaration state never exposes names after the verified mailbox becomes stale during reads",async()=>{
 for(const change of [
  f=>{f.state.clock=new Date(+f.challenge.sessionExpiresAt);},
  f=>{f.state.person.email="changed@example.invalid";},
  f=>{f.challenge.invalidatedAt=date;},
  f=>{f.link.revokedAt=date;},
 ]){
  const f=fixture();f.declarations.length=0;
  const find=f.db.person.findMany;f.db.person.findMany=async args=>{const people=await find(args);change(f);return people;};
  assert.deepEqual(await f.service.state(f.request,tenantId,token),{stage:"EMAIL_REQUIRED"});
  assert.equal(f.state.decisions.length,0);assert.equal(f.state.receipts.length,0);
 }
});
test("choice views never expose names after a mailbox changes during view reads",async()=>{
 for(const method of ["state","readView"]){
  const f=fixture(),find=f.db.person.findMany;
  f.db.person.findMany=async args=>{const people=await find(args);f.state.person.email="changed@example.invalid";return people;};
  const view=method==="state"?await f.service.state(f.request,tenantId,token):await f.service.readView(tenantId,token);
  assert.deepEqual(view,method==="state"?{stage:"EMAIL_REQUIRED"}:null);
  assert.equal(f.state.decisions.length,0);assert.equal(f.state.receipts.length,0);
 }
});
test("valid declaration and choices state plus direct view remain accessible for the same verified mailbox",async()=>{
 const f=fixture();assert.equal((await f.service.state(f.request,tenantId,token)).stage,"CHOICES");
 const choice=await f.service.readView(tenantId,token);assert.equal(choice.subject.name,"Synthetic Child");assert.equal(choice.basis,"GUARDIAN");
 const pending=fixture();pending.declarations.length=0;const result=await pending.service.state(pending.request,tenantId,token);
 assert.equal(result.stage,"DECLARATION");assert.equal(result.view.subjectName,"Synthetic Child");assert.equal(result.view.basis,"GUARDIAN");
 const member=fixture();member.link.subjectPersonId=member.link.responderPersonId;member.declarations.length=0;
 const self=await member.service.state(member.request,tenantId,token);assert.equal(self.stage,"DECLARATION");assert.equal(self.view.basis,"SELF");assert.equal(self.view.subjectName,self.view.responderName);
 assert.equal(f.state.decisions.length,0);assert.equal(pending.state.decisions.length,0);
});
test("declined or staff-held declaration state is private to a current verified mailbox",async()=>{
 for(const outcome of ["DECLINED","REVIEW_REQUIRED"]){
  const f=fixture();f.declaration.outcome=outcome;
  const find=f.db.personConsentAuthorityDeclaration.findFirst;let calls=0;
  f.db.personConsentAuthorityDeclaration.findFirst=async args=>{const row=await find(args);if(++calls===2)f.challenge.invalidatedAt=date;return row;};
  assert.deepEqual(await f.service.state(f.request,tenantId,token),{stage:"EMAIL_REQUIRED"});
 }
});
test("view deadline crossing at the final transaction cannot disclose stale choices",async()=>{
 for(const method of ["state","readView"]){
  const f=fixture(),tx=f.db.$transaction;
  f.db.$transaction=async(work,options)=>{
   const result=await tx(work,options);
   if(options?.isolationLevel==="RepeatableRead")f.state.clock=new Date(+f.challenge.sessionExpiresAt);
   return result;
  };
  const result=method==="state"?await f.service.state(f.request,tenantId,token):await f.service.readView(tenantId,token);
  assert.deepEqual(result,method==="state"?{stage:"EMAIL_REQUIRED"}:null);
 }
});

test("choices never disclose a stale declaration after its authority is superseded during personalized reads",async()=>{
 for(const method of ["state","readView"]){
  for(const outcome of ["DECLINED","ACCEPTED","WAITING_REVIEW"]){
   const f=fixture(),find=f.db.person.findMany;
   f.db.person.findMany=async args=>{const people=await find(args);f.declarations.push({...f.declaration,id:"newer-declaration",outcome});return people;};
   const result=method==="state"?await f.service.state(f.request,tenantId,token):await f.service.readView(tenantId,token);
   assert.deepEqual(result,method==="state"?{stage:"EMAIL_REQUIRED"}:null);
   assert.equal(f.state.decisions.length,0);assert.equal(f.state.receipts.length,0);
  }
 }
});
test("choices never disclose a stale declaration after current policy or staff review changes during personalized reads",async()=>{
 for(const method of ["state","readView"]){
  for(const change of [
   f=>{f.declaration.policy.status="RETIRED";},
   f=>{f.declaration.policy.wordingJson={...wording,title:"Changed policy wording"};},
   f=>{f.declaration.reviews.push({id:"late-review",decision:"REJECTED"});},
  ]){
   const f=fixture(),find=f.db.person.findMany;
   f.db.person.findMany=async args=>{const people=await find(args);change(f);return people;};
   const result=method==="state"?await f.service.state(f.request,tenantId,token):await f.service.readView(tenantId,token);
   assert.deepEqual(result,method==="state"?{stage:"EMAIL_REQUIRED"}:null);
   assert.equal(f.state.decisions.length,0);assert.equal(f.state.receipts.length,0);
  }
 }
});
test("choices final gate retains exact subject/wording evidence and unrelated unresolved authority holds",async()=>{
 for(const method of ["state","readView"]){
  for(const change of [
   f=>{f.proof.subjectPersonId="synthetic-sibling";},
   f=>{f.proof.templateVersionId="different-template";},
   f=>{f.proof.wordingHash="a".repeat(64);},
   f=>{f.db.personConsentAuthorityDeclaration.findMany=async()=>[{reviews:[]}];},
  ]){
   const f=fixture(),find=f.db.person.findMany;
   f.db.person.findMany=async args=>{const people=await find(args);change(f);return people;};
   const result=method==="state"?await f.service.state(f.request,tenantId,token):await f.service.readView(tenantId,token);
   assert.deepEqual(result,method==="state"?{stage:"EMAIL_REQUIRED"}:null);
   assert.equal(f.state.decisions.length,0);assert.equal(f.state.receipts.length,0);
  }
 }
});

test("public response will not release another validly signed envelope under this receipt row",async()=>{
 for(const patch of [
  payload=>({...payload,receiptId:"other-receipt"}),
  payload=>({...payload,subjectPersonId:"synthetic-sibling"}),
  payload=>({...payload,actorPersonId:"other-representative"}),
  payload=>({...payload,requestKey:"other-request"}),
  payload=>({...payload,mailboxChallengeId:"other-challenge"}),
  payload=>({...payload,mailboxVerifiedAt:new Date(+date-1000).toISOString()}),
  payload=>({...payload,authority:{...payload.authority,declarationId:"other-declaration"}}),
  payload=>({...payload,authority:{...payload.authority,policyVersionId:"other-policy"}}),
  payload=>{const alternate={...wording,title:"Other synthetic authority wording"};return {...payload,authority:{...payload.authority,wordingHash:authorityPolicyHash(alternate),wording:alternate}};},
  payload=>({...payload,template:{...payload.template,versionId:"other-version"}}),
  payload=>{const version=createConsentTemplateVersion({tenantId,versionId:"v1"},{...template.wording,title:"Other synthetic wording"});return {...payload,template:{versionId:"v1",wordingHash:version.wordingHash,wording:version.wording}};},
  payload=>({...payload,choices:[{...payload.choices[0],decision:"GRANTED"}]}),
  payload=>({...payload,choices:[...payload.choices,{category:CONSENT_CATEGORIES[1],decision:"DENIED"}]}),
 ]){
  const f=fixture(),read=f.db.personConsentReceipt.findFirst;
  f.db.personConsentReceipt.findFirst=async args=>{
   const row=await read(args),envelopeJson=sealConsentReceipt(patch(row.envelopeJson.payload),"synthetic",privateKey);
   assert.equal(verifyConsentReceipt(envelopeJson,{keyId:"synthetic",publicKey},tenantId),true);
   return {...row,envelopeJson};
  };
  await assert.rejects(f.service.submit(tenantId,token,answers),/Receipt unavailable/);
  assert.equal(f.state.decisions.length,1);assert.equal(f.state.receipts.length,1);
  f.db.personConsentReceipt.findFirst=read;
  const replay=await f.service.submit(tenantId,token,answers);
  assert.equal(replay.ok,true);assert.deepEqual(replay.receipt,f.state.receipts[0].envelopeJson);
  assert.equal(f.state.decisions.length,1);
 }
});

test("receipt retrieval after commit denies observed stale mailbox or authority without undoing the committed decision",async()=>{
 for(const change of [
  f=>{f.challenge.invalidatedAt=date;},
  f=>{f.state.person.email="changed@example.invalid";},
  f=>{f.state.clock=new Date(+date+600001);},
  f=>{f.link.revokedAt=date;},
  f=>{f.proof.validUntil=date;},
  f=>{f.declarations.push({...f.declaration,id:"later-declaration",outcome:"DECLINED"});},
  f=>{f.declaration.reviews.push({id:"late-review",decision:"REJECTED"});},
  f=>{f.db.personConsentAuthorityDeclaration.findMany=async()=>[{reviews:[]}];},
 ]){
  const f=fixture(),read=f.db.personConsentReceipt.findFirst;
  f.db.personConsentReceipt.findFirst=async args=>{const row=await read(args);change(f);return row;};
  await assert.rejects(f.service.submit(tenantId,token,answers),/Receipt unavailable/);
  assert.equal(f.state.decisions.length,1);assert.equal(f.state.receipts.length,1);
  assert.equal(f.state.receipts[0].envelopeJson.payload.choices[0].decision,"DENIED");
 }
});

test("receipt disclosure binds the entire requested choice set without requiring input array order",async()=>{
 const f=fixture(),multi={requestKey:"synthetic-multiple",selections:[{category:CONSENT_CATEGORIES[1],decision:"DENIED"},{category:CONSENT_CATEGORIES[0],decision:"GRANTED"}]};
 const result=await f.service.submit(tenantId,token,multi);
 assert.equal(result.ok,true);assert.equal(result.receipt.payload.choices.length,2);
 const replay=await f.service.submit(tenantId,token,{...multi,selections:[...multi.selections].reverse()});
 assert.deepEqual(replay,result);assert.equal(f.state.decisions.length,2);assert.equal(f.state.receipts.length,1);
});

test("post-commit disclosure denial is a private generic retry response, not a second decision",async()=>{
 const {handleConsentPublicRequest}=await import("./public-http.ts");
 const f=fixture(),read=f.db.personConsentReceipt.findFirst;
 const request=()=>new Request(origin+"/api/public/consent/"+tenantId,{method:"POST",headers:{origin,"content-type":"application/json",cookie:f.request.headers.get("cookie")},body:JSON.stringify({action:"submit",token,...answers})});
 f.db.personConsentReceipt.findFirst=async args=>{const row=await read(args);return {...row,envelopeJson:sealConsentReceipt({...row.envelopeJson.payload,subjectPersonId:"synthetic-sibling"},"synthetic",privateKey)};};
 const denied=await handleConsentPublicRequest(request(),tenantId,f.service);
 assert.equal(denied.status,503);assert.deepEqual(await denied.json(),{ok:false,reason:"retry"});
 assert.match(denied.headers.get("cache-control"),/no-store/);
 assert.equal(f.state.decisions.length,1);assert.equal(f.state.receipts.length,1);
 // Recover the original valid stored envelope, with the same uninterrupted session.
 f.db.personConsentReceipt.findFirst=read;
 const replay=await handleConsentPublicRequest(request(),tenantId,f.service);
 assert.equal(replay.status,200);assert.deepEqual((await replay.json()).receipt,f.state.receipts[0].envelopeJson);
 assert.equal(f.state.decisions.length,1);assert.equal(f.state.receipts.length,1);
});

test("verified parent changes the exact club decision and keeps each previous signed receipt",async()=>{
 const {clubImageSelections}=await import("./club-images.ts");
 const club=createConsentTemplateVersion({tenantId,versionId:"v1"},{...template.wording,choiceMode:"CLUB_MEDIA",invitation:{subject:"Synthetic",body:"Synthetic invitation"}});
 const f=fixture(club);
 for(const [i,decision] of ["GRANTED","DENIED","GRANTED","WITHDRAWN"].entries()){
  const result=await f.service.submit(tenantId,token,{requestKey:"manage-"+i,selections:clubImageSelections(decision)});
  assert.ok(result.ok);
  assert.equal(result.receipt.payload.template.wording.invitation.subject,"Synthetic");
  assert.equal((await f.service.readView(tenantId,token)).currentAnswer,decision);
 }
 assert.equal(f.state.receipts.length,4);
 assert.equal(f.state.receipts[0].envelopeJson.payload.choices[0].decision,"GRANTED");
 f.link.revokedAt=date;
 assert.equal(await f.service.readView(tenantId,token),null);
});
