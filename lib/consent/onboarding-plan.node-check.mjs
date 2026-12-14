import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/consent/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {planConsentOnboarding:plan}=await import("./onboarding-plan.ts");
const {CONSENT_CATEGORIES}=await import("./categories.ts");
const input=()=>({tenantId:"a",personId:"child",seasonKey:"2026",templateVersionId:"v1",wordingHash:"a".repeat(64),profile:null,responders:[{personId:"guardian",hasEmail:true,newlyLinked:true,authority:"UNVERIFIED"}]});
const profile=(state="GRANTED")=>({tenantId:"a",personId:"child",templateVersionId:"v1",states:Object.fromEntries(CONSENT_CATEGORIES.map(category=>[category,state])),overallStatus:"APPROVED"});
test("new player tasks request verification and answers without inheriting another child's choices",()=>{
 const value=input(),result=plan(value);assert.equal(result.needsAnswers,true);assert.equal(result.tasks[0].kind,"VERIFY_AND_DECLARE");
 assert.throws(()=>plan({...value,profile:{...profile(),personId:"sibling"}}),/scope/);
});
test("season rollover preserves completed grants denials and withdrawals without repeated invitations",()=>{
 for(const state of ["GRANTED","DENIED","WITHDRAWN"]){const value={...input(),profile:profile(state),responders:[{personId:"guardian",hasEmail:true,newlyLinked:false,authority:"VERIFIED"}]};
  assert.deepEqual(plan(value).tasks,[]);assert.deepEqual(plan({...value,seasonKey:"2027"}),plan(value));}
});
test("template change needs renewed answers and task deduplication never depends on the season",()=>{
 const value={...input(),profile:{...profile(),templateVersionId:"old"}};
 assert.equal(plan(value).needsAnswers,true);assert.equal(plan(value).tasks[0].key,plan({...value,seasonKey:"2027"}).tasks[0].key);
});
test("new guardian requires separate verification without resetting existing answers",()=>{
 const result=plan({...input(),profile:profile()});assert.equal(result.needsAnswers,false);assert.equal(result.tasks[0].kind,"VERIFY_AND_DECLARE");
});
test("missing contacts create staff tasks and disputes require publication review instead of invitations",()=>{
 const value=input();value.responders[0].hasEmail=false;assert.equal(plan(value).tasks[0].kind,"CONTACT_REQUIRED");
 value.responders[0].authority="DISPUTED";const result=plan(value);assert.equal(result.requiresPublicationReview,true);assert.equal(result.tasks[0].kind,"CLUB_REVIEW");assert.equal(result.tasks.some(t=>t.kind==="VERIFY_AND_DECLARE"),false);
});

test("adult members enter the same consent workflow as self responders without a guardian",()=>{
 const value=input();value.responders=[{personId:value.personId,hasEmail:true,newlyLinked:true,authority:"UNVERIFIED"}];
 const result=plan(value);assert.equal(result.tasks[0].kind,"VERIFY_AND_DECLARE");assert.equal(result.tasks[0].responderPersonId,value.personId);
});
