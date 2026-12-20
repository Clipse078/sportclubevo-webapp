import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {issueConsentInvitation:issue,resolveVerifiedConsentInvitation:resolve,consentLinkTokenHash:hash}=await import("./invitation-links.ts");
const {submitVerifiedConsentInvitation:submitLink}=await import("./invitation-submission.ts");
const {createConsentTemplateVersion}=await import("./template-version.ts");
const {CONSENT_CATEGORIES}=await import("./categories.ts");
const now=new Date("2026-12-14T20:00:00Z"),token=Buffer.alloc(32,7).toString("base64url");
const version=createConsentTemplateVersion({tenantId:"a",versionId:"v1"},{locale:"de",title:"Synthetic",introduction:"Synthetic",controller:"Synthetic",withdrawalInstructions:"Synthetic",privacyNotice:"Synthetic",purposes:CONSENT_CATEGORIES.map(category=>({category,label:category,description:"Synthetic"}))});
function fixture(){
 const state={grant:{id:"link",tenantId:"a",subjectPersonId:"child",responderPersonId:"guardian",templateVersionId:"v1",wordingHash:version.wordingHash,tokenHash:hash(token),revokedAt:null,expiresAt:new Date(now.getTime()+3600000)},template:{status:"APPROVED",locale:"de",wordingJson:version.wording},proof:{id:"proof",tenantId:"a",subjectPersonId:"child",actorPersonId:"guardian",templateVersionId:"v1",wordingHash:version.wordingHash,verifiedAt:now,validUntil:new Date(now.getTime()+900000)},created:null};
 const counts={reads:0,proofs:0,verified:0};
 const matches=(record,where)=>Object.entries(where).every(([key,value])=>{if(value&&typeof value==="object"){if("gt" in value)return record[key]>value.gt;if("lte" in value)return record[key]<=value.lte;if("in" in value)return value.in.includes(record[key]);}return record[key]===value;});
 const db={personConsentInvitationLink:{findFirst:async({where})=>{counts.reads++;return matches(state.grant,where)?state.grant:null;},create:async({data})=>{state.created=data;return {id:data.id};}},personConsentAuthorityEvidence:{findFirst:async({where})=>{counts.proofs++;return matches(state.proof,where)?state.proof:null;}},personConsentTemplateVersion:{findFirst:async()=>state.template},person:{findMany:async()=>[{id:"issuer"},{id:"child"},{id:"guardian"}]}};
 const deps={db,now:()=>now,verifyAuthority:async()=>{counts.verified++;return {invitationId:"link",authorityEvidenceId:"proof",validUntil:new Date(now.getTime()+600000)};}};
 const issuer={now:()=>now,authorize:async op=>{assert.equal(op,"ISSUE_LINK");return {tenantId:"a",actorPersonId:"issuer"};},db:{$transaction:async work=>work(db)}};
 return {state,counts,deps,issuer};
}
const issueCommand=()=>({tenantId:"a",subjectPersonId:"child",responderPersonId:"guardian",templateVersionId:"v1",wordingHash:version.wordingHash,lifetimeSeconds:3600});
test("opaque 256-bit tokens are canonical and only hashes enter stored link records",async()=>{
 const f=fixture(),first=await issue(issueCommand(),f.issuer);assert.match(first.token,/^[A-Za-z0-9_-]{43}$/);
 assert.equal(f.state.created.tokenHash,hash(first.token));assert.equal(JSON.stringify(f.state.created).includes(first.token),false);
 assert.equal(f.state.created.issuedByPersonId,"issuer");assert.equal(first.expiresAt.getTime(),now.getTime()+3600000);
 const other=await issue(issueCommand(),f.issuer);assert.notEqual(other.token,first.token);
 for(const invalid of ["",null,"x".repeat(42),token+"=",token+"?secret", "A".repeat(42)+"B"])assert.equal(hash(invalid),null);
});
test("issuance requires explicit access tenant actors approved exact wording and bounded expiry",async()=>{
 for(const patch of [{lifetimeSeconds:0},{lifetimeSeconds:604801},{lifetimeSeconds:60.5},{wordingHash:"invalid"}]){
  const f=fixture();await assert.rejects(issue({...issueCommand(),...patch},f.issuer));assert.equal(f.state.created,null);
 }
 const denied=fixture();denied.issuer.authorize=async()=>null;await assert.rejects(issue(issueCommand(),denied.issuer));
 const foreign=fixture();foreign.issuer.authorize=async()=>({tenantId:"b",actorPersonId:"issuer"});await assert.rejects(issue(issueCommand(),foreign.issuer));
 const corrupt=fixture();corrupt.state.template.wordingJson={...version.wording,title:"tampered"};await assert.rejects(issue(issueCommand(),corrupt.issuer),/integrity/);
});
test("invalid tenant malformed token expired revoked or foreign links never verify a responder",async()=>{
 const invalid=fixture();assert.equal(await resolve(undefined,token,invalid.deps),null);assert.equal(invalid.counts.reads,0);
 assert.equal(await resolve("a","bad",invalid.deps),null);assert.equal(invalid.counts.reads,0);
 for(const patch of [{tenantId:"b"},{revokedAt:now},{expiresAt:now}]){
  const f=fixture();Object.assign(f.state.grant,patch);assert.equal(await resolve("a",token,f.deps),null);assert.equal(f.counts.verified,0);
 }
});
test("link possession without an independent verifier or verified result provides no access",async()=>{
 const f=fixture();delete f.deps.verifyAuthority;assert.equal(await resolve("a",token,f.deps),null);assert.equal(f.counts.proofs,0);
 const g=fixture();g.deps.verifyAuthority=async()=>null;assert.equal(await resolve("a",token,g.deps),null);assert.equal(g.counts.proofs,0);
});
test("verification must bind the exact invitation and have a short unexpired lifetime",async()=>{
 for(const patch of [{invitationId:"different-child-link"},{authorityEvidenceId:undefined},{validUntil:now},{validUntil:new Date(now.getTime()+900001)},{validUntil:new Date("invalid")}]){
  const f=fixture();f.deps.verifyAuthority=async()=>({invitationId:"link",authorityEvidenceId:"proof",validUntil:new Date(now.getTime()+600000),...patch});
  assert.equal(await resolve("a",token,f.deps),null);assert.equal(f.counts.proofs,0);
 }
});
test("guardian evidence cannot cross children actors tenants wording versions or verification time",async()=>{
 for(const patch of [{subjectPersonId:"sibling"},{actorPersonId:"other"},{tenantId:"b"},{templateVersionId:"v2"},{wordingHash:"b".repeat(64)},{verifiedAt:new Date(now.getTime()+1)}]){
  const f=fixture();Object.assign(f.state.proof,patch);assert.equal(await resolve("a",token,f.deps),null);
 }
});
test("revocation or expiry during external verification fails the final link recheck",async()=>{
 for(const change of [f=>f.state.grant.revokedAt=now,f=>f.state.grant.expiresAt=now]){
  const f=fixture(),verify=f.deps.verifyAuthority;f.deps.verifyAuthority=async()=>{change(f);return verify();};
  assert.equal(await resolve("a",token,f.deps),null);
 }
});
test("valid verified access is minimal and retired wording permits withdrawal only",async()=>{
 const f=fixture(),access=await resolve("a",token,f.deps);
 assert.equal(access.subjectPersonId,"child");assert.equal(access.authorityEvidenceId,"proof");assert.equal(access.withdrawalOnly,false);
 for(const forbidden of ["token","tokenHash","email","dateOfBirth","wordingJson","verificationReferenceHash"])assert.equal(forbidden in access,false);
 f.state.template.status="RETIRED";assert.equal((await resolve("a",token,f.deps)).withdrawalOnly,true);
});

test("public submission cannot bypass verification with forged form identities",async()=>{
 const f=fixture();delete f.deps.verifyAuthority;let transactions=0;
 f.deps.db.$transaction=async()=>{transactions++;throw Error("must not reach database write");};
 await assert.rejects(submitLink("a",token,{requestKey:"spoofed",personId:"child",responderPersonId:"guardian",authorityEvidenceId:"proof",selections:[{category:CONSENT_CATEGORIES[0],decision:"GRANTED"}]},f.deps),/access unavailable/);
 assert.equal(transactions,0);
});
test("mismatched child proof is denied before starting a public submission transaction",async()=>{
 const f=fixture();f.state.proof.subjectPersonId="sibling";let transactions=0;
 f.deps.db.$transaction=async()=>{transactions++;throw Error("must not reach database write");};
 await assert.rejects(submitLink("a",token,{requestKey:"foreign-child",selections:[{category:CONSENT_CATEGORIES[0],decision:"GRANTED"}]},f.deps),/access unavailable/);
 assert.equal(transactions,0);
});

test("legacy or expired stored proof cannot be revived by an optimistic verifier response",async()=>{
 for(const validUntil of [null,new Date(now.getTime()-1)]){
  const f=fixture();f.state.proof.validUntil=validUntil;assert.equal(await resolve("a",token,f.deps),null);
 }
});

test("delivery preparation runs in the invitation transaction and callback failures roll back issuance",async()=>{
 const f=fixture();let called=false;const transaction=f.issuer.db.$transaction;
 f.issuer.db.$transaction=async work=>{const before=f.state.created;try{return await transaction(work);}catch(error){f.state.created=before;throw error;}};
 await assert.rejects(issue(issueCommand(),{...f.issuer,afterIssue:async(tx,issued)=>{called=true;assert.equal(f.state.created.id,issued.invitationId);assert.equal(f.state.created.tokenHash,hash(issued.token));assert.ok(tx.personConsentInvitationLink);throw Error("Outbox persistence failed");}}),/Outbox persistence failed/);
 assert.equal(called,true);assert.equal(f.state.created,null);
});

const {handleConsentPublicRequest:handleDecision}=await import("./public-http.ts");
const {clubImageSelections}=await import("./club-images.ts");
function mediaSubmission({retire=false,aborts=0,storageError=false}={}){
 const f=fixture(),{state,deps}=f,{db}=deps;
 const media=createConsentTemplateVersion({tenantId:"a",versionId:"v1"},{...version.wording,choiceMode:"CLUB_MEDIA"});
 for(const row of [state.grant,state.proof,state.template])row.wordingHash=media.wordingHash;
 state.template.wordingJson=media.wording;
 const saved=[],origin="https://synthetic.invalid";
 let attempts=0;
 db.$transaction=async work=>{
  attempts++;
  if(retire&&attempts>aborts)state.template.status="RETIRED";
  const staged=[];
  const result=await work({...db,$queryRaw:async()=>[],person:{findFirst:async({where})=>({id:where.id})},
   personConsentDecision:{
    findMany:async({where})=>saved.filter(row=>row.requestKey===where.requestKey),
    findFirst:async({where})=>saved.findLast(row=>row.category===where.category)??null,
    create:async({data})=>{if(storageError)throw Error("temporary storage failure");staged.push(data);return data;},
   },
  });
  if(attempts<=aborts)throw Object.assign(Error("simulated rollback"),{code:"P2034"});
  saved.push(...staged);
  return result;
 };
 const send=async(selections,requestKey="synthetic")=>{
  const request=new Request(origin+"/consent",{method:"POST",headers:{origin,"Content-Type":"application/json"},
   body:JSON.stringify({action:"submit",token,requestKey,selections})});
  const response=await handleDecision(request,"a",{allowedOrigin:origin,throttle:async()=>({allowed:true}),
   submit:async(tenant,value,input)=>{await submitLink(tenant,value,input,deps);return {ok:true};}});
  assert.match(response.headers.get("cache-control"),/no-store/);
  return {status:response.status,body:await response.json()};
 };
 return {send,saved,attempts:()=>attempts};
}
const closed={status:403,body:{ok:false,reason:"unavailable"}};
test("retirement after verification closes a stale refusal even after a serialization retry",async()=>{
 for(const aborts of [0,1,2]){
  const f=mediaSubmission({retire:true,aborts});
  assert.deepEqual(await f.send(clubImageSelections("DENIED")),closed);
  assert.equal(f.attempts(),aborts+1);
  assert.equal(f.saved.length,0);
 }
});
test("withdrawal crossing retirement commits six purposes once and preserves retry for storage errors",async()=>{
 const withdrawals=clubImageSelections("WITHDRAWN"),f=mediaSubmission({retire:true,aborts:1});
 assert.equal((await f.send(withdrawals)).status,200);
 assert.equal((await f.send([...withdrawals].reverse())).status,200);
 assert.deepEqual(f.saved.map(({category,decision})=>({category,decision})),withdrawals);
 for(const choices of [withdrawals,clubImageSelections("DENIED")]){
  const g=mediaSubmission({storageError:true});
  assert.deepEqual(await g.send(choices),{status:503,body:{ok:false,reason:"retry"}});
  assert.equal(g.saved.length,0);
 }
});
test("incomplete media refusals and withdrawals cannot be retried as temporary failures",async()=>{
 for(const decision of ["DENIED","WITHDRAWN"]){
  const f=mediaSubmission(),choices=clubImageSelections(decision);
  for(const partial of [choices.slice(1),choices.slice(0,-1)]){
   assert.deepEqual(await f.send(partial),closed);
   assert.equal(f.saved.length,0);
  }
 }
});
test("switching a committed refusal to withdrawal or the reverse requires a fresh key",async()=>{
 for(const decision of ["DENIED","WITHDRAWN"]){
  const f=mediaSubmission(),choices=clubImageSelections(decision);
  assert.equal((await f.send(choices)).status,200);
  const changed=clubImageSelections(decision==="DENIED"?"WITHDRAWN":"DENIED");
  assert.deepEqual(await f.send(changed),closed);
  assert.equal(f.saved.length,choices.length);
  assert.equal((await f.send(choices)).status,200);
  assert.equal((await f.send(changed,"fresh")).status,200);
  assert.equal(f.saved.length,15);
 }
});

test("another representative's refusal or withdrawal closes a conflicting grant without exposing the objection",async()=>{
 const {createHash}=await import("node:crypto");
 const {consentPublicJourneyDependencies}=await import("./public-journey-service.ts");
 const {consentRecipientHash}=await import("./email-code-core.ts");
 const {authorityPolicyHash}=await import("./authority-policy.ts");
 const origin="https://synthetic.invalid",email="synthetic@example.invalid",secret=Buffer.alloc(32,3);
 const cookie="__Host-sce-consent-"+createHash("sha256").update("a:"+hash(token)).digest("hex").slice(0,24);
 const policy={locale:"de",title:"Test",emailNotice:"Test",selfDeclaration:"Test",guardianDeclaration:"Test",
  intentDeclaration:"Test",reviewNotice:"Test",allowSelfDeclarations:true,allowGuardianDeclarations:true};
 for(const decision of ["DENIED","WITHDRAWN"]){
  const {state,deps:{db}}=fixture();
  let checks=0,writes=0;
  db.$transaction=async work=>work(db);
  db.$queryRaw=async(strings,...values)=>{
   if(!strings.join("").includes('AS "conflict"'))return [];
   checks++;
   assert.deepEqual(values,["a","child",JSON.stringify([CONSENT_CATEGORIES[0]]),"guardian"]);
   return [{conflict:["DENIED","WITHDRAWN"].includes(decision)}];
  };
  db.person.findFirst=async()=>({id:"guardian",email});
  db.personConsentInvitationLink.findFirst=async()=>state.grant;
  db.personConsentEmailChallenge={findFirst:async()=>({id:"challenge",verifiedAt:now,sessionExpiresAt:state.proof.validUntil,
   secretVersion:"test",recipientHash:consentRecipientHash("a",email,secret)})};
  db.personConsentAuthorityDeclaration={findMany:async()=>[],findFirst:async()=>({id:"declaration",outcome:"ACCEPTED",
   policy:{status:"APPROVED",wordingJson:policy},reviews:[]})};
  db.personConsentAuthorityEvidence.findFirst=async({where})=>{
   if(where.declaration){
    assert.equal(where.declaration.tenantId,"a");
    assert.equal(where.declaration.invitationId,state.grant.id);
    assert.equal(where.declaration.mailboxChallengeId,"challenge");
    assert.equal(where.declaration.policyWordingHash,authorityPolicyHash(policy));
    assert.deepEqual(where.declaration.policy,{status:"APPROVED"});
   }
   return {...state.proof,declarationId:"declaration",authorityReviewId:null,declaration:{outcome:"ACCEPTED",reviews:[]}};
  };
  db.personConsentDecision={findFirst:async()=>{throw Error("unexpected decision read after conflict");},
   findMany:async()=>[],create:async()=>{writes++;throw Error("unexpected write");}};
  const request=new Request(origin+"/consent",{method:"POST",headers:{origin,"Content-Type":"application/json",
   cookie:cookie+"="+Buffer.alloc(32,5).toString("base64url")},body:JSON.stringify({action:"submit",token,
   requestKey:"conflict",selections:[{category:CONSENT_CATEGORIES[0],decision:"GRANTED"}]})});
  const deps=consentPublicJourneyDependencies(request,{enabled:true,tenantId:"a",db,allowedOrigin:origin,
   policyVersionId:"policy",policyWordingHash:authorityPolicyHash(policy),throttle:async()=>({allowed:true}),
   mail:{db,now:()=>now,deliveryEnabled:false,secret:()=>secret,throttle:async()=>true},
   keys:{keyId:"fixture",publicKeys:{fixture:"unused"}}});
  const response=await handleDecision(request,"a",deps);
  assert.equal(checks,1);assert.equal(writes,0);
  assert.deepEqual({status:response.status,body:await response.json()},closed);
 }
});
