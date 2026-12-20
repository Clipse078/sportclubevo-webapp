import type {Prisma} from "@prisma/client";
import type {ConsentAuthorityAssessmentBinding} from "./declaration-service";

const held=()=>({subjectRights:"REVIEW_REQUIRED" as const,expectedResponder:false});
const validHash=(value:string)=>typeof value==="string"&&/^[a-f0-9]{64}$/.test(value);
const sameDate=(first:Date|null,second:Date)=>first instanceof Date&&second instanceof Date&&Number.isFinite(+first)&&+first===+second;

export async function assessLiveConsentAuthority(tx:Pick<Prisma.TransactionClient,"personConsentAuthorityReview"|"personConsentEmailChallenge">,binding:ConsentAuthorityAssessmentBinding){
 if(!validHash(binding.policyWordingHash)||!validHash(binding.wordingHash)||!binding.templateVersionId||!binding.invitationId||!binding.mailboxChallengeId||
  !Number.isFinite(+binding.checkedAt)||!Number.isFinite(+binding.mailboxVerifiedAt)||binding.mailboxVerifiedAt>binding.checkedAt)return held();
 const review=await tx.personConsentAuthorityReview.findFirst({
  where:{tenantId:binding.tenantId,declaration:{tenantId:binding.tenantId,policyVersionId:binding.policyVersionId,policyWordingHash:binding.policyWordingHash,invitation:{tenantId:binding.tenantId,subjectPersonId:binding.subjectPersonId,responderPersonId:binding.responderPersonId,templateVersionId:binding.templateVersionId,wordingHash:binding.wordingHash}}},
  orderBy:[{createdAt:"desc"},{id:"desc"}],
  select:{decision:true,resolutionJson:true,declaration:{select:{invitationId:true,mailboxChallengeId:true,mailboxVerifiedAt:true}}},
 });
 const resolution=review?.resolutionJson;
 if(review?.decision!=="APPROVED"||resolution===null||typeof resolution!=="object"||Array.isArray(resolution)||
  resolution.authorityConfirmed!==true||resolution.objectionResolved!==true||resolution.subjectRightsSatisfied!==true)return held();
 const prior=review.declaration;
 if(!prior?.invitationId||!prior.mailboxChallengeId||!Number.isFinite(+prior.mailboxVerifiedAt)||prior.mailboxVerifiedAt>binding.checkedAt)return held();
 // Compare the verified historical and current mailbox bindings without reading raw addresses.
 // A resend invalidates the old session, not the historical evidence of mailbox possession.
 // If evidence has been removed by retention, or the mailbox/secret version changed, staff review is required again.
 const challenges=await tx.personConsentEmailChallenge.findMany({
  where:{tenantId:binding.tenantId,deliveryState:"SENT",verifiedAt:{not:null},OR:[
   {id:binding.mailboxChallengeId,invitationId:binding.invitationId},
   {id:prior.mailboxChallengeId,invitationId:prior.invitationId},
  ]},take:3,
  select:{id:true,invitationId:true,recipientHash:true,secretVersion:true,verifiedAt:true,invalidatedAt:true,sessionExpiresAt:true},
 });
 if(challenges.length!==new Set([binding.mailboxChallengeId,prior.mailboxChallengeId]).size)return held();
 const current=challenges.find(row=>row.id===binding.mailboxChallengeId&&row.invitationId===binding.invitationId);
 const previous=challenges.find(row=>row.id===prior.mailboxChallengeId&&row.invitationId===prior.invitationId);
 if(!current||!previous||current.invalidatedAt||!(current.sessionExpiresAt instanceof Date)||!Number.isFinite(+current.sessionExpiresAt)||current.sessionExpiresAt<=binding.checkedAt||
  !sameDate(current.verifiedAt,binding.mailboxVerifiedAt)||!sameDate(previous.verifiedAt,prior.mailboxVerifiedAt)||
  !validHash(current.recipientHash)||current.recipientHash!==previous.recipientHash||
  !/^[a-zA-Z0-9_-]{1,80}$/.test(current.secretVersion)||current.secretVersion!==previous.secretVersion)return held();
 // Current explicit declaration answers and unresolved-objection checks remain in declaration-service.
 return {subjectRights:"SATISFIED" as const,expectedResponder:true};
}
