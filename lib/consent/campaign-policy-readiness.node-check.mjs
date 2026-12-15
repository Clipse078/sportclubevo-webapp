import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith(".")&&!/\.(mjs|ts|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {inspectConsentCampaignPolicies:inspect}=await import("./campaign-policy-readiness.ts");
const {consentWordingHash}=await import("./template-version.ts");
const {authorityPolicyHash}=await import("./authority-policy.ts");
const {CONSENT_CATEGORIES}=await import("./categories.ts");
function fixture(){
 const template={choiceMode:"CLUB_MEDIA",locale:"de",title:"Private title",introduction:"Private intro",controller:"Private controller",withdrawalInstructions:"Private withdrawal",privacyNotice:"Private notice",purposes:CONSENT_CATEGORIES.map(category=>({category,label:category,description:"Private purpose"}))};
 const authority={privacyNotice:"Private authority notice",locale:"de",title:"Private title",emailNotice:"Private email",selfDeclaration:"Private self",guardianDeclaration:"Private guardian",intentDeclaration:"Private intent",reviewNotice:"Private review",allowSelfDeclarations:true,allowGuardianDeclarations:true};
 const templates=[{id:"media",tenantId:"tenant",locale:"de",status:"APPROVED",wordingHash:consentWordingHash(template),wordingJson:template}];
 const authorities=[{id:"authority",tenantId:"tenant",locale:"de",status:"APPROVED",wordingHash:authorityPolicyHash(authority),wordingJson:authority}];
 return {scope:{tenantId:"tenant",templateVersionId:"media",templateWordingHash:templates[0].wordingHash,policyVersionId:"authority",policyWordingHash:authorities[0].wordingHash},rows:{templates,authorities}};
}
test("approved exact policies pass without disclosing wording or authorizing delivery",()=>{
 const {scope,rows}=fixture(),report=inspect(scope,rows);
 assert.equal(report.policiesReady,true);assert.equal(report.deliveryCheck,"NOT_PERFORMED");assert.equal(report.releaseApproval,"REQUIRED");
 assert.ok(!JSON.stringify(report).includes("Private"));assert.ok(!JSON.stringify(report).includes(scope.templateWordingHash));
});
test("the deployed missing privacy notice regression fails even with a valid legacy hash",()=>{
 const {scope,rows}=fixture();delete rows.authorities[0].wordingJson.privacyNotice;
 rows.authorities[0].wordingHash=scope.policyWordingHash=authorityPolicyHash(rows.authorities[0].wordingJson);
 const report=inspect(scope,rows);
 assert.equal(report.checks.authorityPolicyValid,true);assert.equal(report.checks.privacyNoticePresent,false);assert.equal(report.policiesReady,false);
});
test("missing policies stale hashes changed wording and locale mismatches fail",()=>{
 for(const change of [
  ({rows})=>{rows.authorities=[];},({rows})=>{rows.templates=[];},
  ({scope})=>{scope.templateWordingHash="a".repeat(64);},({scope})=>{scope.policyWordingHash="a".repeat(64);},
  ({rows})=>{rows.templates[0].wordingJson.title="Changed";},({rows})=>{rows.authorities[0].wordingJson.title="Changed";},
  ({rows})=>{rows.templates[0].locale="en";},({rows})=>{rows.authorities[0].locale="en";},
 ]){
  const f=fixture();change(f);assert.equal(inspect(f.scope,f.rows).policiesReady,false);
 }
});
test("foreign tenant draft retired duplicated and excess records never pass",()=>{
 for(const change of [
  ({rows})=>{rows.templates[0].tenantId="foreign";},({rows})=>{rows.authorities[0].tenantId="foreign";},
  ({rows})=>{rows.templates[0].status="DRAFT";},({rows})=>{rows.authorities[0].status="RETIRED";},
  ({rows})=>{rows.templates.push({...rows.templates[0],id:"second"});},
  ({rows})=>{rows.authorities.push({...rows.authorities[0]});},
  ({rows})=>{rows.templates=Array.from({length:21},(_,i)=>({...rows.templates[0],id:"row-"+i}));}
 ]){
  const f=fixture();change(f);assert.equal(inspect(f.scope,f.rows).policiesReady,false);
 }
});
test("legacy independent-purpose templates cannot be selected for club media",()=>{
 const {scope,rows}=fixture();delete rows.templates[0].wordingJson.choiceMode;
 rows.templates[0].wordingHash=scope.templateWordingHash=consentWordingHash(rows.templates[0].wordingJson);
 assert.equal(inspect(scope,rows).policiesReady,false);
});
test("the checker is deterministic and does not mutate policy data",()=>{
 const {scope,rows}=fixture(),before=JSON.stringify({scope,rows});const one=inspect(scope,rows);
 assert.deepEqual(inspect(scope,rows),one);assert.equal(JSON.stringify({scope,rows}),before);
 assert.throws(()=>inspect({...scope,tenantId:"invalid id"},rows));
});
