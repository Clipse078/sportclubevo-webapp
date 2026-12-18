import {CONSENT_CATEGORIES,isConsentCategory,type ConsentCategory} from "./categories";
export type ConsentState="PENDING"|"GRANTED"|"DENIED"|"WITHDRAWN";
export type ConsentOverallStatus="PENDING"|"APPROVED"|"RESTRICTED"|"DENIED"|"WITHDRAWN";
export type ConsentTemplateIdentity={tenantId:string;versionId:string;wordingHash:string;status:"DRAFT"|"APPROVED"|"RETIRED"};
export type VerifiedConsentAuthority={
 id:string;tenantId:string;subjectPersonId:string;actorPersonId:string;
 templateVersionId:string;wordingHash:string;
 authorityPolicyId:string;verificationStatus:"VERIFIED";
};
export type ConsentDecisionEvent={
 id:string;tenantId:string;personId:string;category:ConsentCategory;sequence:number;
 templateVersionId:string;wordingHash:string;authorityEvidenceId:string;
 decision:Exclude<ConsentState,"PENDING">;
};
export type ConsentProfileProjection={
 tenantId:string;personId:string;templateVersionId:string;
 states:Record<ConsentCategory,ConsentState>;overallStatus:ConsentOverallStatus;
};
const validId=(v:unknown)=>typeof v==="string"&&Boolean(v.trim())&&v.length<=180&&!v.includes("\0");
const validHash=(v:unknown)=>typeof v==="string"&&/^[a-f0-9]{64}$/.test(v);
function overall(states:Record<ConsentCategory,ConsentState>):ConsentOverallStatus{
 const values=CONSENT_CATEGORIES.map(c=>states[c]);
 if(values.every(s=>s==="GRANTED"))return "APPROVED";
 if(values.some(s=>s==="GRANTED"))return "RESTRICTED";
 if(values.some(s=>s==="PENDING"))return "PENDING";
 if(values.some(s=>s==="WITHDRAWN"))return "WITHDRAWN";
 return "DENIED";
}
/** Internal trusted-record evaluator, not a public submission endpoint.
 * Authority evidence must come from verified server records for this subject.
 * A relationship, role, email address or imported flag is never evidence.
 */
export function buildConsentProfile(scope:{tenantId:string;personId:string},template:ConsentTemplateIdentity,events:readonly ConsentDecisionEvent[],evidence:readonly VerifiedConsentAuthority[]):ConsentProfileProjection{
 if(!validId(scope.tenantId)||!validId(scope.personId)||template.tenantId!==scope.tenantId||!validId(template.versionId)||!validHash(template.wordingHash)||!["DRAFT","APPROVED","RETIRED"].includes(template.status))throw Error("Invalid consent template scope");
 if(events.length>20000||evidence.length>20000)throw Error("Consent history limit exceeded");
 const authorities=new Map<string,VerifiedConsentAuthority>();
 for(const proof of evidence){
  if(!validId(proof.id)||authorities.has(proof.id)||proof.tenantId!==scope.tenantId||proof.subjectPersonId!==scope.personId||!validId(proof.actorPersonId)||!validId(proof.templateVersionId)||!validHash(proof.wordingHash)||!validId(proof.authorityPolicyId)||proof.verificationStatus!=="VERIFIED")throw Error("Invalid consent authority scope");
  authorities.set(proof.id,proof);
 }
 const latest=new Map<ConsentCategory,ConsentDecisionEvent>(),seen=new Map<string,string>(),sequences=new Set<string>();
 for(const event of events){
  if(!validId(event.id)||event.tenantId!==scope.tenantId||event.personId!==scope.personId||!isConsentCategory(event.category)||!Number.isSafeInteger(event.sequence)||event.sequence<1||!["GRANTED","DENIED","WITHDRAWN"].includes(event.decision)||!validId(event.templateVersionId)||!validHash(event.wordingHash)||!validId(event.authorityEvidenceId))throw Error("Invalid consent event scope");
  const canonical=JSON.stringify([event.tenantId,event.personId,event.category,event.sequence,event.templateVersionId,event.wordingHash,event.authorityEvidenceId,event.decision]);
  const priorId=seen.get(event.id);if(priorId!==undefined){if(priorId!==canonical)throw Error("Conflicting consent event");continue;}seen.set(event.id,canonical);
  const sequenceKey=JSON.stringify([event.category,event.sequence]);if(sequences.has(sequenceKey))throw Error("Ambiguous consent sequence");sequences.add(sequenceKey);
  const prior=latest.get(event.category);
  if(!prior||event.sequence>prior.sequence)latest.set(event.category,event);
 }
 const states=Object.fromEntries(CONSENT_CATEGORIES.map(category=>{
  const event=latest.get(category),proof=event?authorities.get(event.authorityEvidenceId):undefined;
  let state:ConsentState="PENDING";
  const verified=event&&proof&&proof.templateVersionId===event.templateVersionId&&proof.wordingHash===event.wordingHash;
  if(event&&verified){
   if(event.decision==="WITHDRAWN")state="WITHDRAWN";
   else if(template.status==="APPROVED"&&event.templateVersionId===template.versionId&&event.wordingHash===template.wordingHash)state=event.decision;
  }
  return [category,state];
 })) as Record<ConsentCategory,ConsentState>;
 return {tenantId:scope.tenantId,personId:scope.personId,templateVersionId:template.versionId,states,overallStatus:overall(states)};
}
/** Consent-category eligibility only; asset/context and legal checks remain separate. */
export function isConsentScopeGranted(profile:ConsentProfileProjection,requested:readonly ConsentCategory[]):boolean{
 return Array.isArray(requested)&&requested.length>0&&requested.every(category=>isConsentCategory(category)&&profile.states[category]==="GRANTED");
}
