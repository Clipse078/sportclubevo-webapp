import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/consent/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {issueVerifiedConsentAuthority:issue}=await import("./authority-issuance.ts");
const {createConsentTemplateVersion}=await import("./template-version.ts");
const {CONSENT_CATEGORIES}=await import("./categories.ts");
const now=new Date("2026-12-14T21:00:00Z");
const version=createConsentTemplateVersion({tenantId:"a",versionId:"v1"},{locale:"de",title:"Synthetic",introduction:"Synthetic",controller:"Synthetic",withdrawalInstructions:"Synthetic",privacyNotice:"Synthetic",purposes:CONSENT_CATEGORIES.map(category=>({category,label:category,description:"Synthetic"}))});
function fixture(){
 const state={link:{id:"link",tenantId:"a",subjectPersonId:"child",responderPersonId:"guardian",templateVersionId:"v1",wordingHash:version.wordingHash,revokedAt:null,expiresAt:new Date(now.getTime()+3600000)},proofs:[],template:{locale:"de",wordingJson:version.wording},reviewer:{id:"reviewer"},verified:0,transactions:0};
 const tx={person:{findFirst:async()=>state.reviewer},$queryRaw:async()=>[],
  personConsentInvitationLink:{findFirst:async()=>state.link.revokedAt?null:state.link},
  personConsentTemplateVersion:{findFirst:async()=>state.template},
  personConsentAuthorityEvidence:{findUnique:async({where})=>state.proofs.find(p=>p.id===where.id)??null,create:async({data})=>{state.proofs.push(data);return data;}}};
 const deps={now:()=>now,authorize:async operation=>{assert.equal(operation,"VERIFY_AUTHORITY");return {tenantId:"a",actorPersonId:"reviewer"};},
  verifyAuthority:async binding=>{state.verified++;return {...binding,authorityPolicyId:"reviewed-policy-v1",verificationMethod:"synthetic-ci",verificationReferenceHash:"b".repeat(64),verifiedAt:now,validUntil:new Date(now.getTime()+600000)};},
  db:{$transaction:async work=>{state.transactions++;const before=structuredClone(state.proofs);try{return await work(tx);}catch(e){state.proofs=before;throw e;}}}};
 return {state,tx,deps};
}
const command={tenantId:"a",invitationId:"link"};
test("verified evidence records the canonical reviewer scoped responder and exact bounded proof",async()=>{
 const f=fixture(),result=await issue(command,f.deps);assert.equal(result.replayed,false);assert.equal(f.state.proofs.length,1);
 const proof=f.state.proofs[0];assert.equal(proof.actorPersonId,"guardian");assert.equal(proof.subjectPersonId,"child");assert.equal(proof.verifiedByPersonId,"reviewer");assert.equal(proof.validUntil.getTime(),now.getTime()+600000);
 assert.equal((await issue(command,f.deps)).replayed,true);assert.equal(f.state.proofs.length,1);
});
test("missing explicit permission cannot inspect invitations or call the verifier",async()=>{
 const f=fixture();f.deps.authorize=async()=>null;await assert.rejects(issue(command,f.deps),/access denied/);assert.equal(f.state.transactions,0);assert.equal(f.state.verified,0);
});
test("a verifier cannot swap child actor tenant invitation version or wording",async()=>{
 for(const patch of [{subjectPersonId:"sibling"},{actorPersonId:"other"},{tenantId:"b"},{invitationId:"other"},{templateVersionId:"v2"},{wordingHash:"0".repeat(64)}]){
  const f=fixture(),verify=f.deps.verifyAuthority;f.deps.verifyAuthority=async binding=>({...await verify(binding),...patch});
  await assert.rejects(issue(command,f.deps));assert.equal(f.state.proofs.length,0);
 }
});
test("unreviewed malformed future or expired verification cannot issue evidence",async()=>{
 for(const patch of [{authorityPolicyId:""},{verificationReferenceHash:"raw secret"},{verifiedAt:new Date(now.getTime()+1)},{validUntil:now},{validUntil:new Date(now.getTime()+900001)}]){
  const f=fixture(),verify=f.deps.verifyAuthority;f.deps.verifyAuthority=async binding=>({...await verify(binding),...patch});
  await assert.rejects(issue(command,f.deps));assert.equal(f.state.proofs.length,0);
 }
 const denied=fixture();denied.deps.verifyAuthority=async()=>null;await assert.rejects(issue(command,denied.deps));
});
test("invitation revocation or inactive reviewer during verification cannot persist a proof",async()=>{
 for(const change of [f=>f.state.link.revokedAt=now,f=>f.state.reviewer=null]){
  const f=fixture(),verify=f.deps.verifyAuthority;f.deps.verifyAuthority=async binding=>{const result=await verify(binding);change(f);return result;};
  await assert.rejects(issue(command,f.deps));assert.equal(f.state.proofs.length,0);
 }
});
test("changed timestamps under the same verifier reference cannot silently replace proof history",async()=>{
 const f=fixture();await issue(command,f.deps);const verify=f.deps.verifyAuthority;
 f.deps.verifyAuthority=async binding=>({...await verify(binding),validUntil:new Date(now.getTime()+500000)});
 await assert.rejects(issue(command,f.deps),/Conflicting/);assert.equal(f.state.proofs.length,1);
});
