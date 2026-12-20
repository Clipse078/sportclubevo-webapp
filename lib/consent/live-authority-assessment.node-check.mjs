import {test} from "node:test";import assert from "node:assert/strict";import {assessLiveConsentAuthority as assess} from "./live-authority-assessment.ts";
const at=new Date("2026-12-20T09:00:00Z"),checkedAt=new Date(+at+1000);
const binding={tenantId:"club",subjectPersonId:"child",responderPersonId:"parent",templateVersionId:"media-v1",wordingHash:"d".repeat(64),policyVersionId:"policy",policyWordingHash:"c".repeat(64),invitationId:"current-link",mailboxChallengeId:"current-challenge",mailboxVerifiedAt:at,checkedAt};
const resolution={authorityConfirmed:true,objectionResolved:true,subjectRightsSatisfied:true};
const held={subjectRights:"REVIEW_REQUIRED",expectedResponder:false};
function fixture(){
 const prior={id:"old-challenge",invitationId:"old-link",recipientHash:"a".repeat(64),secretVersion:"v1",verifiedAt:at,invalidatedAt:at,sessionExpiresAt:at};
 const current={id:binding.mailboxChallengeId,invitationId:binding.invitationId,recipientHash:prior.recipientHash,secretVersion:"v1",verifiedAt:at,invalidatedAt:null,sessionExpiresAt:new Date(+at+60000)};
 const review={decision:"APPROVED",resolutionJson:{...resolution},declaration:{invitationId:prior.invitationId,mailboxChallengeId:prior.id,mailboxVerifiedAt:at}};
 let reviewCalls=0,evidenceCalls=0;
 const db={personConsentAuthorityReview:{findFirst:async query=>{
  reviewCalls++;
  assert.equal(query.where.tenantId,"club");assert.equal(query.where.declaration.tenantId,"club");assert.equal(query.where.declaration.policyVersionId,"policy");
  assert.equal(query.where.declaration.policyWordingHash,binding.policyWordingHash);assert.deepEqual(query.where.declaration.invitation,{tenantId:"club",subjectPersonId:"child",responderPersonId:"parent",templateVersionId:binding.templateVersionId,wordingHash:binding.wordingHash});
  assert.deepEqual(query.orderBy,[{createdAt:"desc"},{id:"desc"}]);
  return review;
 }},personConsentEmailChallenge:{findMany:async query=>{
  evidenceCalls++;
  assert.equal(query.where.tenantId,"club");assert.equal(query.where.deliveryState,"SENT");assert.deepEqual(query.where.verifiedAt,{not:null});
  assert.deepEqual(query.where.OR,[{id:binding.mailboxChallengeId,invitationId:binding.invitationId},{id:review.declaration.mailboxChallengeId,invitationId:review.declaration.invitationId}]);
  assert.equal(query.take,3);return [prior,current];
 }}};
 return {prior,current,review,db,calls:()=>[reviewCalls,evidenceCalls]};
}
test("unreviewed mailbox holders remain pending without querying historical challenge evidence",async()=>{
 const f=fixture();f.db.personConsentAuthorityReview.findFirst=async()=>null;
 assert.deepEqual(await assess(f.db,binding),held);assert.equal(f.calls()[1],0);
});
test("exact reviewed rights survive a fresh same-address session, including historical invalidation by resend",async()=>{
 const f=fixture(),r=await assess(f.db,binding);
 assert.deepEqual(r,{subjectRights:"SATISFIED",expectedResponder:true});assert.equal(Object.hasOwn(r,"decision"),false);assert.deepEqual(f.calls(),[1,1]);
});
test("rejection and incomplete or malformed resolutions cannot authorize a returning parent",async()=>{
 for(const value of [{decision:"REJECTED",resolutionJson:resolution},{decision:"APPROVED",resolutionJson:{...resolution,objectionResolved:false}},{decision:"APPROVED",resolutionJson:{...resolution,subjectRightsSatisfied:false}},{decision:"APPROVED",resolutionJson:{...resolution,authorityConfirmed:false}},{decision:"APPROVED",resolutionJson:null},{decision:"APPROVED",resolutionJson:[]}]){
  const f=fixture();Object.assign(f.review,value);
  assert.deepEqual(await assess(f.db,binding),held);assert.deepEqual(f.calls(),[1,0]);
 }
});
test("a newly verified but different mailbox or secret version cannot inherit a prior staff review",async()=>{
 for(const change of [{recipientHash:"b".repeat(64)},{secretVersion:"v2"},{recipientHash:"bad"}]){
  const f=fixture();Object.assign(f.current,change);assert.deepEqual(await assess(f.db,binding),held);
 }
});
test("missing, foreign, damaged, invalidated or expired current evidence requires staff review",async()=>{
 for(const kind of ["missing-prior","missing-current","duplicate","foreign-invitation","prior-verified-at","current-verified-at","invalidated","expired","no-session","bad-session"]){
  const f=fixture();
  if(kind==="missing-prior")f.db.personConsentEmailChallenge.findMany=async()=>[f.current];
  if(kind==="missing-current")f.db.personConsentEmailChallenge.findMany=async()=>[f.prior];
  if(kind==="duplicate")f.db.personConsentEmailChallenge.findMany=async()=>[f.current,f.current];
  if(kind==="foreign-invitation")f.prior.invitationId="foreign-link";
  if(kind==="prior-verified-at")f.prior.verifiedAt=new Date(+at-1);
  if(kind==="current-verified-at")f.current.verifiedAt=new Date(+at-1);
  if(kind==="invalidated")f.current.invalidatedAt=at;
  if(kind==="expired")f.current.sessionExpiresAt=checkedAt;
  if(kind==="no-session")f.current.sessionExpiresAt=null;
  if(kind==="bad-session")f.current.sessionExpiresAt=new Date(NaN);
  assert.deepEqual(await assess(f.db,binding),held,kind);
 }
});
test("a fresh declaration in the already reviewed current mailbox session uses one evidence row",async()=>{
 const f=fixture();Object.assign(f.review.declaration,{mailboxChallengeId:f.current.id,invitationId:f.current.invitationId});
 f.db.personConsentEmailChallenge.findMany=async()=>[f.current];
 assert.deepEqual(await assess(f.db,binding),{subjectRights:"SATISFIED",expectedResponder:true});
});
test("read failure cannot grant authority; invalid internal scope short-circuits",async()=>{
 const f=fixture();f.db.personConsentEmailChallenge.findMany=async()=>{throw Error("synthetic read failure");};
 await assert.rejects(assess(f.db,binding),/synthetic read failure/);
 const g=fixture();assert.deepEqual(await assess(g.db,{...binding,policyWordingHash:"bad"}),held);assert.deepEqual(g.calls(),[0,0]);
});

test("same mailbox and authority policy cannot inherit approval for different media wording or version",async()=>{
 const original={tenantId:binding.tenantId,subjectPersonId:binding.subjectPersonId,responderPersonId:binding.responderPersonId,templateVersionId:binding.templateVersionId,wordingHash:binding.wordingHash};
 for(const change of [{templateVersionId:"media-v2"},{wordingHash:"e".repeat(64)}]){
  const f=fixture();
  // Apply the actual relation-filter predicates to the historical invitation.
  f.db.personConsentAuthorityReview.findFirst=async({where})=>Object.entries(where.declaration.invitation).every(([field,value])=>original[field]===value)?f.review:null;
  assert.deepEqual(await assess(f.db,{...binding,...change}),held);
  assert.equal(f.calls()[1],0);
  assert.deepEqual(await assess(f.db,binding),{subjectRights:"SATISFIED",expectedResponder:true});
 }
});
test("invalid media template or wording never queries historical approval",async()=>{
 for(const patch of [{templateVersionId:""},{wordingHash:"invalid"}]){
  const f=fixture();assert.deepEqual(await assess(f.db,{...binding,...patch}),held);
  assert.deepEqual(f.calls(),[0,0]);
 }
});
