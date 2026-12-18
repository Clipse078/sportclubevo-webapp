import {createHash} from "node:crypto";
import type {Prisma} from "@prisma/client";
import {consentLinkTokenHash,type ConsentInvitationBinding,type ConsentLinkVerification} from "./invitation-links";
import {readConsentMailboxSessionInTransaction,type ConsentEmailDependencies} from "./email-challenges";
import {hasUnresolvedConsentAuthorityReview} from "./declaration-service";
import {authorityPolicyHash,readAuthorityPolicyWording} from "./authority-policy";
import {isConsentSerializationFailure} from "./transaction-retry";
export type ConsentDeclarationAccess={mail:ConsentEmailDependencies;policyVersionId:string;policyWordingHash:string};
/** Verifier is bound to this request's HttpOnly mailbox session and immutable policy declaration. */
export function consentDeclarationVerifier(token:unknown,session:unknown,deps:ConsentDeclarationAccess){
 return async(binding:ConsentInvitationBinding):Promise<ConsentLinkVerification|null>=>{
  for(let attempt=0;;attempt++){
   try{return await deps.mail.db.$transaction(async tx=>{
    const proof=await declarationProof(tx,binding,token,session,deps);
    return proof?{invitationId:binding.invitationId,authorityEvidenceId:proof.id,validUntil:proof.validUntil!}:null;
   },{isolationLevel:"Serializable"});}catch(error){if(attempt>=2||!isConsentSerializationFailure(error))throw error;}
  }
 };
}
async function declarationProof(tx:Prisma.TransactionClient,binding:ConsentInvitationBinding,token:unknown,session:unknown,deps:ConsentDeclarationAccess){
 const tokenHash=consentLinkTokenHash(token),sessionHash=consentLinkTokenHash(session);if(!tokenHash||!sessionHash)return null;
 await tx.$queryRaw`SELECT "id" FROM "PersonConsentInvitationLink" WHERE "tenantId"=${binding.tenantId} AND "id"=${binding.invitationId} FOR UPDATE`;
 const identity=await readConsentMailboxSessionInTransaction(tx,binding.tenantId,tokenHash,sessionHash,deps.mail);
 if(!identity||identity.invitationId!==binding.invitationId||identity.subjectPersonId!==binding.subjectPersonId||identity.responderPersonId!==binding.responderPersonId||identity.templateVersionId!==binding.templateVersionId||identity.wordingHash!==binding.wordingHash)return null;
 const declaration=await tx.personConsentAuthorityDeclaration.findFirst({where:{tenantId:binding.tenantId,invitationId:binding.invitationId,mailboxChallengeId:identity.challengeId,policyVersionId:deps.policyVersionId,policyWordingHash:deps.policyWordingHash},orderBy:[{createdAt:"desc"},{id:"desc"}],select:{id:true,outcome:true,policy:{select:{status:true,wordingJson:true}},reviews:{orderBy:{sequence:"desc"},take:1,select:{id:true,decision:true}}}});
 if(!declaration||declaration.policy.status!=="APPROVED"||authorityPolicyHash(readAuthorityPolicyWording(declaration.policy.wordingJson))!==deps.policyWordingHash)return null;
 const review=declaration.reviews[0];
 if(declaration.outcome==="DECLINED"||declaration.outcome==="WAITING_REVIEW"||review?.decision==="REJECTED"||(declaration.outcome!=="ACCEPTED"&&review?.decision!=="APPROVED")||await hasUnresolvedConsentAuthorityReview(tx,binding.tenantId,binding.subjectPersonId))return null;
 const now=deps.mail.now();if(!(now instanceof Date)||!Number.isFinite(now.getTime())||identity.expiresAt<=now)return null;
 const reviewId=review?.decision==="APPROVED"?review.id:null;
 const id="decl_"+createHash("sha256").update(JSON.stringify([binding.tenantId,binding.invitationId,identity.challengeId,declaration.id,reviewId])).digest("hex");
 const existing=await tx.personConsentAuthorityEvidence.findFirst({where:{id,tenantId:binding.tenantId,subjectPersonId:binding.subjectPersonId,actorPersonId:binding.responderPersonId,templateVersionId:binding.templateVersionId,wordingHash:binding.wordingHash,declarationId:declaration.id,authorityReviewId:reviewId,validUntil:{gt:now}},select:{id:true,validUntil:true}});
 if(existing)return existing;
 // Never extend a consumed proof or attribute automatic verification to a staff member.
 if(await tx.personConsentAuthorityEvidence.findUnique({where:{id},select:{id:true}}))return null;
 return tx.personConsentAuthorityEvidence.create({data:{id,tenantId:binding.tenantId,subjectPersonId:binding.subjectPersonId,actorPersonId:binding.responderPersonId,templateVersionId:binding.templateVersionId,wordingHash:binding.wordingHash,authorityPolicyId:deps.policyVersionId,declarationId:declaration.id,authorityReviewId:reviewId,verifiedByPersonId:null,verificationMethod:reviewId?"EMAIL_DECLARATION_STAFF_REVIEW":"EMAIL_POLICY_DECLARATION",verificationReferenceHash:createHash("sha256").update(JSON.stringify([declaration.id,identity.challengeId,reviewId])).digest("hex"),verifiedAt:now,validUntil:new Date(Math.min(identity.expiresAt.getTime(),now.getTime()+15*60*1000))},select:{id:true,validUntil:true}});
}
