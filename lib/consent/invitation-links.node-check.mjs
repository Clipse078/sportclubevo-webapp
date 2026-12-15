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
