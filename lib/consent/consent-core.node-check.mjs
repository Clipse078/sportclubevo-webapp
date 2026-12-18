import {test} from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(s,c,next){if(c.parentURL?.includes("/lib/")&&s.startsWith("./")&&!/\.(ts|mjs|js)$/.test(s))return next(new URL(s+".ts",c.parentURL).href,c);return next(s,c);}});
const {CONSENT_CATEGORIES:categories}=await import("./categories.ts");
const {buildConsentProfile:build,isConsentScopeGranted:eligible}=await import("./decision-core.ts");
const scope={tenantId:"tenant",personId:"child"},hash="a".repeat(64);
const template={tenantId:"tenant",versionId:"v1",wordingHash:hash,status:"APPROVED"};
const authority=(patch={})=>({id:"verified",tenantId:"tenant",subjectPersonId:"child",actorPersonId:"parent",templateVersionId:"v1",wordingHash:hash,authorityPolicyId:"verified-policy",verificationStatus:"VERIFIED",...patch});
const event=(patch={})=>({id:"event",tenantId:"tenant",personId:"child",category:"WEBSITE_GROUP_PHOTOS",sequence:1,templateVersionId:"v1",wordingHash:hash,authorityEvidenceId:"verified",decision:"GRANTED",...patch});
test("all nine independent categories begin pending and no response permits no publication",()=>{
 const p=build(scope,template,[],[]);assert.equal(categories.length,9);assert.ok(Object.values(p.states).every(s=>s==="PENDING"));assert.equal(p.overallStatus,"PENDING");assert.equal(eligible(p,["WEBSITE_GROUP_PHOTOS"]),false);
});
test("a verified category grant does not grant other channels or sponsor advertising",()=>{
 const p=build(scope,template,[event()],[authority()]);assert.equal(eligible(p,["WEBSITE_GROUP_PHOTOS"]),true);assert.equal(eligible(p,["SPONSOR_ADVERTISING"]),false);assert.equal(p.overallStatus,"RESTRICTED");
});
test("an imported relationship email or an unverified claim cannot establish consent",()=>{
 const p=build(scope,template,[event()],[]);assert.equal(eligible(p,["WEBSITE_GROUP_PHOTOS"]),false);
 assert.throws(()=>build(scope,template,[],[authority({verificationStatus:"IMPORTED"})]),/authority/);
});
test("authority evidence binds the exact child tenant template and accepted wording",()=>{
 for(const patch of [{tenantId:"other"},{subjectPersonId:"sibling"}])assert.throws(()=>build(scope,template,[event()],[authority(patch)]),/scope/);
 for(const patch of [{templateVersionId:"old"},{wordingHash:"b".repeat(64)}])assert.equal(eligible(build(scope,template,[event()],[authority(patch)]),["WEBSITE_GROUP_PHOTOS"]),false);
});
test("draft retired or changed wording cannot reuse a previous grant",()=>{
 for(const change of [{status:"DRAFT"},{status:"RETIRED"},{versionId:"v2"},{wordingHash:"b".repeat(64)}])assert.equal(eligible(build(scope,{...template,...change},[event()],[authority()]),["WEBSITE_GROUP_PHOTOS"]),false);
});
test("partial withdrawal affects only its category and uses the latest server sequence",()=>{
 const p=build(scope,template,[event(),event({id:"other",category:"SOCIAL_GROUP_PHOTOS"}),event({id:"withdraw",sequence:2,decision:"WITHDRAWN"})],[authority()]);
 assert.equal(p.states.WEBSITE_GROUP_PHOTOS,"WITHDRAWN");assert.equal(p.states.SOCIAL_GROUP_PHOTOS,"GRANTED");assert.equal(p.overallStatus,"RESTRICTED");
});
test("withdrawal remains blocking across template versions until a later verified grant",()=>{
 const old=event({id:"withdraw",sequence:2,decision:"WITHDRAWN"}),proof2=authority({id:"proof2",templateVersionId:"v2"});
 const next=event({id:"new",sequence:3,templateVersionId:"v2",authorityEvidenceId:"proof2"});
 assert.equal(build(scope,{...template,versionId:"v2"},[old],[authority()]).states.WEBSITE_GROUP_PHOTOS,"WITHDRAWN");
 assert.equal(eligible(build(scope,{...template,versionId:"v2"},[old,next],[authority(),proof2]),["WEBSITE_GROUP_PHOTOS"]),true);
});
test("a later unsupported decision does not fall back to an older allowed decision",()=>{
 const p=build(scope,template,[event(),event({id:"unverified",sequence:2,authorityEvidenceId:"missing"})],[authority()]);assert.equal(p.states.WEBSITE_GROUP_PHOTOS,"PENDING");
});
test("all grants denials or withdrawals produce distinct summary statuses",()=>{
 for(const [decision,status] of [["GRANTED","APPROVED"],["DENIED","DENIED"],["WITHDRAWN","WITHDRAWN"]]){const events=categories.map((category,i)=>event({id:"e"+i,category,decision}));assert.equal(build(scope,template,events,[authority()]).overallStatus,status);}
});
test("conflicting sequences foreign records and unknown purposes cannot be evaluated as grants",()=>{
 for(const patch of [{tenantId:"foreign"},{personId:"foreign"},{category:"UNKNOWN"},{sequence:0}])assert.throws(()=>build(scope,template,[event(patch)],[authority()]));
 assert.throws(()=>build(scope,template,[event(),event({id:"conflict",decision:"DENIED"})],[authority()]),/sequence/);
 assert.throws(()=>build(scope,template,[event(),event({id:"latest",sequence:3}),event({id:"old-conflict",decision:"DENIED"})],[authority()]),/sequence/);
 const p=build(scope,template,[event()],[authority()]);assert.equal(eligible(p,[]),false);assert.equal(eligible(p,["UNKNOWN"]),false);
});
test("identical event replay is stable but conflicting reuse of an event ID is rejected",()=>{
 const p=build(scope,template,[event(),event()],[authority()]);assert.equal(p.states.WEBSITE_GROUP_PHOTOS,"GRANTED");
 assert.throws(()=>build(scope,template,[event(),event({decision:"DENIED"})],[authority()]),/Conflicting/);
});
test("media projection contains states without private actor evidence or contact values",()=>{
 const p=build(scope,template,[event()],[authority()]);const text=JSON.stringify(p);for(const privateValue of ["actorPersonId","authorityEvidenceId","wordingHash","email","birthDate"])assert.equal(text.includes(privateValue),false);
});
