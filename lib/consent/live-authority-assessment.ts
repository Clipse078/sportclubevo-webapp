import type {Prisma} from "@prisma/client";
export async function assessLiveConsentAuthority(tx:Pick<Prisma.TransactionClient,"personConsentAuthorityReview">,binding:{tenantId:string;subjectPersonId:string;responderPersonId:string;policyVersionId:string}){
 const review=await tx.personConsentAuthorityReview.findFirst({
 where:{tenantId:binding.tenantId,declaration:{tenantId:binding.tenantId,policyVersionId:binding.policyVersionId,invitation:{tenantId:binding.tenantId,subjectPersonId:binding.subjectPersonId,responderPersonId:binding.responderPersonId}}},
 orderBy:[{createdAt:"desc"},{id:"desc"}],select:{decision:true,resolutionJson:true},
 });
 const resolution=review?.resolutionJson;
 const approved=review?.decision==="APPROVED"&&resolution!==null&&typeof resolution==="object"&&!Array.isArray(resolution)&&resolution.authorityConfirmed===true&&resolution.objectionResolved===true&&resolution.subjectRightsSatisfied===true;
 // Prior staff review is reusable only for this exact tenant, subject, responder and immutable policy.
 // Current explicit declaration answers and unresolved-objection checks still run in declaration-service.
 return {subjectRights:approved?"SATISFIED" as const:"REVIEW_REQUIRED" as const,expectedResponder:Boolean(approved)};
}
