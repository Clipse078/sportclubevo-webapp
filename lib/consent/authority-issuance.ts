import {requireCurrentConsentAccess} from "./write-service";
import {isConsentSerializationFailure} from "./transaction-retry";
import {createHash} from "node:crypto";
import type {ConsentWriteDependencies} from "./write-service";
import {verifyConsentTemplateVersion} from "./template-version";
export type ConsentAuthorityReviewBinding={invitationId:string;tenantId:string;subjectPersonId:string;actorPersonId:string;templateVersionId:string;wordingHash:string};
export type ConsentAuthorityReview=ConsentAuthorityReviewBinding & {
 authorityPolicyId:string;verificationMethod:string;verificationReferenceHash:string;
 verifiedAt:Date;validUntil:Date;
};
export type ConsentAuthorityIssueDependencies=ConsentWriteDependencies & {
 now:()=>Date;
 /** Independently reviewed verifier/policy; never accept these values from form fields. */
 verifyAuthority:(binding:ConsentAuthorityReviewBinding)=>Promise<ConsentAuthorityReview|null>;
};
const validId=(v:unknown,max=180)=>typeof v==="string"&&Boolean(v.trim())&&v.length<=max&&!/[\u0000-\u001f\u007f]/.test(v);
const validDate=(v:unknown):v is Date=>v instanceof Date&&Number.isFinite(v.getTime());
function current(deps:ConsentAuthorityIssueDependencies){const now=deps.now();if(!validDate(now))throw Error("Invalid consent verification clock");return now;}
/** Internal proof issuer for a separately verified subject/responder, with explicit reviewer and expiry.
 * It sends no challenge and is not itself an identity or guardian-rights verifier. */
function retryable(error:unknown){
 if(!error||typeof error!=="object"||!("code" in error))return false;
 if(isConsentSerializationFailure(error))return true;
 if(error.code!=="P2002"||!("meta" in error)||!error.meta||typeof error.meta!=="object"||!("target" in error.meta))return false;
 const target=error.meta.target;
 return target==="PersonConsentAuthorityEvidence_pkey"||Array.isArray(target)&&target.length===1&&target[0]==="id";
}
export async function issueVerifiedConsentAuthority(command:{tenantId:string;invitationId:string},deps:ConsentAuthorityIssueDependencies){
 const access=await deps.authorize("VERIFY_AUTHORITY");
 if(!access||access.tenantId!==command.tenantId||!validId(access.actorPersonId))throw Error("Consent verification access denied");
 if(!validId(command.tenantId)||!validId(command.invitationId))throw Error("Invalid consent verification scope");
 const invitation=await deps.db.$transaction(async tx=>{await requireCurrentConsentAccess(deps,"VERIFY_AUTHORITY",tx,access);return tx.personConsentInvitationLink.findFirst({where:{id:command.invitationId,tenantId:command.tenantId,revokedAt:null,expiresAt:{gt:current(deps)}},select:{id:true,tenantId:true,subjectPersonId:true,responderPersonId:true,templateVersionId:true,wordingHash:true}});});
 if(!invitation)throw Error("Consent verification invitation unavailable");
 const binding:ConsentAuthorityReviewBinding={invitationId:invitation.id,tenantId:invitation.tenantId,subjectPersonId:invitation.subjectPersonId,actorPersonId:invitation.responderPersonId,templateVersionId:invitation.templateVersionId,wordingHash:invitation.wordingHash};
 const review=await deps.verifyAuthority(binding),checkedAt=current(deps);
 if(!review||Object.entries(binding).some(([key,value])=>review[key as keyof ConsentAuthorityReviewBinding]!==value)||!validId(review.authorityPolicyId)||!validId(review.verificationMethod,80)||!/^[a-f0-9]{64}$/.test(review.verificationReferenceHash)||!validDate(review.verifiedAt)||!validDate(review.validUntil)||review.verifiedAt>checkedAt||review.validUntil<=checkedAt||review.validUntil.getTime()>review.verifiedAt.getTime()+900000)throw Error("Consent authority verification unavailable");
 const id="consent-proof-"+createHash("sha256").update(JSON.stringify([binding.tenantId,binding.subjectPersonId,binding.actorPersonId,binding.templateVersionId,binding.wordingHash,access.actorPersonId,review.authorityPolicyId,review.verificationMethod,review.verificationReferenceHash])).digest("hex");
 for(let attempt=0;;attempt++){
  try{return await deps.db.$transaction(async tx=>{
   await requireCurrentConsentAccess(deps,"VERIFY_AUTHORITY",tx,access);
  const now=current(deps);if(review.validUntil<=now)throw Error("Consent authority verification expired");
   const reviewer=await tx.person.findFirst({where:{id:access.actorPersonId,tenantId:binding.tenantId,isActive:true},select:{id:true}});
   if(!reviewer)throw Error("Consent verification reviewer unavailable");
   await tx.$queryRaw`SELECT "id" FROM "PersonConsentInvitationLink" WHERE "tenantId"=${binding.tenantId} AND "id"=${binding.invitationId} FOR UPDATE`;
   const link=await tx.personConsentInvitationLink.findFirst({where:{id:binding.invitationId,tenantId:binding.tenantId,subjectPersonId:binding.subjectPersonId,responderPersonId:binding.actorPersonId,templateVersionId:binding.templateVersionId,wordingHash:binding.wordingHash,revokedAt:null,expiresAt:{gt:now}},select:{id:true,expiresAt:true}});
   if(!link)throw Error("Consent verification invitation unavailable");
   const template=await tx.personConsentTemplateVersion.findFirst({where:{tenantId:binding.tenantId,id:binding.templateVersionId,wordingHash:binding.wordingHash,status:"APPROVED"},select:{locale:true,wordingJson:true}});
   if(!template)throw Error("Consent verification wording unavailable");
   const version=verifyConsentTemplateVersion({tenantId:binding.tenantId,versionId:binding.templateVersionId},{tenantId:binding.tenantId,versionId:binding.templateVersionId,wording:template.wordingJson,wordingHash:binding.wordingHash});
   if(version.wording.locale!==template.locale)throw Error("Consent verification wording mismatch");
   const prior=await tx.personConsentAuthorityEvidence.findUnique({where:{id}});
   if(prior){
    if(prior.verifiedByPersonId!==access.actorPersonId||prior.verifiedAt.getTime()!==review.verifiedAt.getTime()||prior.validUntil?.getTime()!==review.validUntil.getTime())throw Error("Conflicting consent verification replay");
    if(review.validUntil<=current(deps)||link.expiresAt<=current(deps))throw Error("Consent authority verification expired");
    return {invitationId:binding.invitationId,authorityEvidenceId:id,validUntil:review.validUntil,replayed:true};
   }
   await tx.personConsentAuthorityEvidence.create({data:{id,tenantId:binding.tenantId,subjectPersonId:binding.subjectPersonId,actorPersonId:binding.actorPersonId,templateVersionId:binding.templateVersionId,wordingHash:binding.wordingHash,authorityPolicyId:review.authorityPolicyId,verificationMethod:review.verificationMethod,verificationReferenceHash:review.verificationReferenceHash,verifiedAt:review.verifiedAt,validUntil:review.validUntil,verifiedByPersonId:access.actorPersonId}});
   if(review.validUntil<=current(deps)||link.expiresAt<=current(deps))throw Error("Consent authority verification expired");
   return {invitationId:binding.invitationId,authorityEvidenceId:id,validUntil:review.validUntil,replayed:false};
  },{isolationLevel:"Serializable"});}
  catch(error){if(attempt>=2||!retryable(error))throw error;}
 }
}
