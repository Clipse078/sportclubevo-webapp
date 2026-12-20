import {test} from "node:test";
import assert from "node:assert/strict";
import {readAuthorityPolicyWording as readPolicy,authorityPolicyHash as hash,readAuthorityAnswer as readAnswer,evaluateAuthorityAnswer as evaluate} from "./authority-policy.ts";
const policy=()=>({locale:"de",title:"Synthetic policy",emailNotice:"Synthetic email notice",selfDeclaration:"Synthetic self declaration",guardianDeclaration:"Synthetic guardian declaration",intentDeclaration:"Synthetic signing intent",reviewNotice:"Synthetic review notice",allowSelfDeclarations:true,allowGuardianDeclarations:true});
const answer=()=>({signedName:"Synthetic Parent",basis:"GUARDIAN",authorityConfirmed:true,intentConfirmed:true,knownObjection:"NO"});
const facts=()=>({expectedNames:["Synthetic Parent"],subjectRights:"SATISFIED",expectedResponder:true,hasOpenReview:false});
test("policy hashes bind exact wording and approval flags without accepting unknown fields",()=>{
 const p=policy(),digest=hash(p);assert.match(digest,/^[a-f0-9]{64}$/);
 for(const key of ["title","emailNotice","selfDeclaration","guardianDeclaration","intentDeclaration","reviewNotice"]){assert.notEqual(hash({...p,[key]:p[key]+" "}),digest);}
 assert.notEqual(hash({...p,allowGuardianDeclarations:false}),digest);assert.throws(()=>readPolicy({...p,approved:true}));
});
test("authority acceptance needs explicit intent authority and server facts and grants no media permission",()=>{
 const result=evaluate(readPolicy(policy()),readAnswer(answer()),facts(),false);assert.equal(result.outcome,"ACCEPTED");assert.deepEqual(result.reasons,[]);assert.equal("permissions" in result,false);
 assert.equal(evaluate(policy(),{...answer(),intentConfirmed:false},facts(),false).outcome,"DECLINED");
 assert.equal(evaluate(policy(),{...answer(),authorityConfirmed:false},facts(),false).outcome,"REVIEW_REQUIRED");
});
test("objections uncertainty and open reviews cannot be bypassed by a fresh declaration",()=>{
 for(const knownObjection of ["YES","UNSURE"])assert.ok(evaluate(policy(),{...answer(),knownObjection},facts(),false).reasons.includes("OBJECTION_REVIEW"));
 assert.ok(evaluate(policy(),answer(),{...facts(),hasOpenReview:true},false).reasons.includes("OPEN_REVIEW"));
 assert.equal(evaluate(policy(),{...answer(),basis:"UNSURE"},facts(),false).outcome,"REVIEW_REQUIRED");
});
test("unmatched names unconfirmed responders and unresolved subject rights go to staff",()=>{
 for(const patch of [{expectedNames:["Other Person"]},{expectedResponder:false},{subjectRights:"REVIEW_REQUIRED"}])assert.equal(evaluate(policy(),answer(),{...facts(),...patch},false).outcome,"REVIEW_REQUIRED");
 assert.equal(evaluate(policy(),{...answer(),signedName:" synthetic   PARENT "},facts(),false).outcome,"ACCEPTED");
});
test("self and guardian paths cannot be silently interchanged or enabled by the responder",()=>{
 assert.equal(evaluate(policy(),{...answer(),basis:"SELF"},facts(),false).outcome,"REVIEW_REQUIRED");
 assert.equal(evaluate({...policy(),allowGuardianDeclarations:false},answer(),facts(),false).outcome,"REVIEW_REQUIRED");
 assert.equal(evaluate(policy(),{...answer(),basis:"SELF"},facts(),true).outcome,"ACCEPTED");
});
test("missing booleans unknown answers control characters and extra form claims are rejected",()=>{
 for(const value of [{...answer(),authorityConfirmed:"true"},{...answer(),intentConfirmed:undefined},{...answer(),knownObjection:"UNKNOWN"},{...answer(),signedName:"bad"+String.fromCharCode(0)},{...answer(),authorityEvidenceId:"forged"}])assert.throws(()=>readAnswer(value));
});

test("privacy information is version-bound and acknowledgment is independent of media consent",()=>{
 const p={...policy(),privacyNotice:"Synthetic controller, purpose, recipients and rights."};
 assert.notEqual(hash(p),hash(policy()));assert.notEqual(hash({...p,privacyNotice:p.privacyNotice+" "}),hash(p));
 const missing=evaluate(p,answer(),facts(),false);assert.equal(missing.outcome,"DECLINED");assert.ok(missing.reasons.includes("PRIVACY_NOTICE_NOT_ACKNOWLEDGED"));
 const a=readAnswer({...answer(),privacyNoticeAcknowledged:true});assert.equal(a.privacyNoticeAcknowledged,true);
 assert.equal(evaluate(p,a,facts(),false).outcome,"ACCEPTED");assert.equal(Object.hasOwn(a,"mediaConsent"),false);
 assert.throws(()=>readAnswer({...answer(),privacyNoticeAcknowledged:"yes"}));
 assert.throws(()=>readPolicy({...policy(),privacyNotice:""}));
});

test("guardian must enter their own name and a child's name requires review",()=>{
 assert.throws(()=>readAnswer({...answer(),signedName:"  "}));
 const result=evaluate(policy(),readAnswer({...answer(),signedName:"Synthetic Child"}),facts(),false);
 assert.equal(result.outcome,"REVIEW_REQUIRED");
 assert.deepEqual(result.reasons,["NAME_REVIEW"]);
});
