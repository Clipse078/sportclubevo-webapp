import test from "node:test";
import assert from "node:assert/strict";
import {registerHooks} from "node:module";
registerHooks({resolve(specifier,context,next){try{return next(specifier,context);}catch(error){if(specifier.startsWith(".")&&!specifier.endsWith(".ts"))return next(specifier+".ts",context);throw error;}}});
const {CONSENT_CATEGORIES}=await import("./categories.ts");
const {createConsentTemplateVersion,verifyConsentTemplateVersion,consentWordingHash,readConsentTemplateWording}=await import("./template-version.ts");
const scope={tenantId:"tenant-a",versionId:"version-1"};
const wording=()=>({locale:"de-CH",title:"Synthetic consent test",introduction:"Synthetic introduction.",controller:"Synthetic club",withdrawalInstructions:"Synthetic withdrawal instructions",privacyNotice:"Synthetic privacy notice",purposes:CONSENT_CATEGORIES.map(category=>({category,label:category,description:"Synthetic purpose: "+category}))});
test("version retains exact wording in every independent purpose and has no implicit approval",()=>{
 const original=wording(),version=createConsentTemplateVersion(scope,original);
 assert.deepEqual(version.wording,original);assert.match(version.wordingHash,/^[a-f0-9]{64}$/);
 assert.equal("status" in version,false);assert.equal("approvedBy" in version,false);
 original.purposes[0].description="mutated";assert.notEqual(version.wording.purposes[0].description,"mutated");
});
test("stable field and purpose ordering gives the same version hash",()=>{
 const original=wording(),reordered={purposes:[...original.purposes].reverse(),privacyNotice:original.privacyNotice,withdrawalInstructions:original.withdrawalInstructions,controller:original.controller,introduction:original.introduction,title:original.title,locale:original.locale};
 assert.equal(consentWordingHash(original),consentWordingHash(reordered));
});
test("all visible wording including whitespace locale and sponsor text is hash bound",()=>{
 const original=wording(),hash=consentWordingHash(original);
 for(const field of ["locale","title","introduction","controller","withdrawalInstructions","privacyNotice"]){
  const changed=structuredClone(original);changed[field]=field==="locale"?"en-GB":changed[field]+" ";
  assert.notEqual(consentWordingHash(changed),hash,field);
 }
 for(const category of CONSENT_CATEGORIES)for(const field of ["label","description"]){
  const changed=structuredClone(original);changed.purposes.find(p=>p.category===category)[field]+=" changed";
  assert.notEqual(consentWordingHash(changed),hash,category+field);
 }
});
test("storage verification rejects tampering stale hashes and foreign tenant or version",()=>{
 const version=createConsentTemplateVersion(scope,wording());
 assert.deepEqual(verifyConsentTemplateVersion(scope,version),version);
 for(const change of [{tenantId:"other"},{versionId:"other"},{wordingHash:"0".repeat(64)},{wording:{...version.wording,title:"tampered"}},{status:"APPROVED"}])
  assert.throws(()=>verifyConsentTemplateVersion(scope,{...version,...change}));
});
test("missing duplicate unknown or preselected purposes and arbitrary fields are rejected",()=>{
 const original=wording();
 const variants=[original.purposes.slice(1),[...original.purposes.slice(0,-1),original.purposes[0]],[...original.purposes.slice(0,-1),{category:"UNKNOWN",label:"x",description:"x"}]];
 for(const purposes of variants)assert.throws(()=>readConsentTemplateWording({...original,purposes}));
 assert.throws(()=>readConsentTemplateWording({...original,purposes:original.purposes.map(p=>({...p,selected:true}))}));
 assert.throws(()=>readConsentTemplateWording({...original,email:"private@example.test"}));
});
test("malformed empty oversized or control-containing wording cannot become a version",()=>{
 for(const value of [null,[],{}, {...wording(),locale:"de_CH"},{...wording(),title:" "},{...wording(),introduction:"x".repeat(12001)},{...wording(),controller:"bad\\u0000".replace("\\u0000",String.fromCharCode(0))}])
  assert.throws(()=>createConsentTemplateVersion(scope,value));
 assert.throws(()=>createConsentTemplateVersion({...scope,tenantId:""},wording()));
});
test("template changes yield a new decision binding and cannot reuse old grants",async()=>{
 const {buildConsentProfile}=await import("./decision-core.ts");
 const first=createConsentTemplateVersion(scope,wording()),changed=createConsentTemplateVersion({...scope,versionId:"version-2"},{...wording(),title:"Changed wording"});
 const evidence={id:"proof",tenantId:scope.tenantId,subjectPersonId:"subject",actorPersonId:"actor",templateVersionId:first.versionId,wordingHash:first.wordingHash,authorityPolicyId:"verified-policy",verificationStatus:"VERIFIED"};
 const event={id:"event",tenantId:scope.tenantId,personId:"subject",category:CONSENT_CATEGORIES[0],sequence:1,templateVersionId:first.versionId,wordingHash:first.wordingHash,authorityEvidenceId:"proof",decision:"GRANTED"};
 const profile=buildConsentProfile({tenantId:scope.tenantId,personId:"subject"},{tenantId:changed.tenantId,versionId:changed.versionId,wordingHash:changed.wordingHash,status:"APPROVED"},[event],[evidence]);
 assert.equal(profile.states[event.category],"PENDING");
});
