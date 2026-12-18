import type {PrismaClient} from "@prisma/client";
import {consentLinkTokenHash,resolveVerifiedConsentInvitation,type ConsentLinkAccessDependencies} from "./invitation-links";
import {recordConsentSubmission,type ConsentSubmissionCommand,type ConsentWriteDependencies} from "./write-service";
/** The current verification can no longer authorize this submission. */
export class ConsentSubmissionAccessError extends Error {}
export type ConsentInvitationSubmissionDependencies=Omit<ConsentLinkAccessDependencies,"db"> & {
 storeReceipt?:ConsentWriteDependencies["storeReceipt"];
 validateAuthority?:ConsentWriteDependencies["validateSubmissionAccess"];
 db:Pick<PrismaClient,"$transaction"|"personConsentInvitationLink"|"personConsentAuthorityEvidence"|"personConsentTemplateVersion">;
};
export type ConsentInvitationAnswers={requestKey:string;selections:ConsentSubmissionCommand["selections"]};
/** Internal account-free submit orchestrator. A concrete vetted verifier and public endpoint are still required.
 * Subject, actor, template and evidence are derived from verified server bindings, never public form IDs. */
export async function submitVerifiedConsentInvitation(expectedTenantId:string,token:unknown,answers:ConsentInvitationAnswers,deps:ConsentInvitationSubmissionDependencies){
 const verified=await resolveVerifiedConsentInvitation(expectedTenantId,token,deps);
 const tokenHash=consentLinkTokenHash(token);
 if(!verified||!tokenHash)throw new ConsentSubmissionAccessError("Consent invitation access unavailable");
 return recordConsentSubmission({
  tenantId:verified.tenantId,personId:verified.subjectPersonId,templateVersionId:verified.templateVersionId,
  wordingHash:verified.wordingHash,authorityEvidenceId:verified.authorityEvidenceId,
  requestKey:answers.requestKey,selections:answers.selections,
 },{
  db:deps.db,
  storeReceipt:deps.storeReceipt,
  authorize:async operation=>operation==="RECORD_DECISION"?{tenantId:verified.tenantId,actorPersonId:verified.responderPersonId}:null,
  validateSubmissionAccess:async(tx,command,actor)=>{
   if(command.tenantId!==verified.tenantId||command.personId!==verified.subjectPersonId||command.templateVersionId!==verified.templateVersionId||command.wordingHash!==verified.wordingHash||command.authorityEvidenceId!==verified.authorityEvidenceId||actor.actorPersonId!==verified.responderPersonId)throw Error("Consent invitation binding mismatch");
   // Holding this row lock serializes a concurrent revocation against the whole submission.
   await tx.$queryRaw`SELECT "id" FROM "PersonConsentInvitationLink" WHERE "tenantId"=${verified.tenantId} AND "id"=${verified.invitationId} AND "tokenHash"=${tokenHash} FOR UPDATE`;
   const now=deps.now();
   if(!(now instanceof Date)||!Number.isFinite(now.getTime()))throw Error("Invalid consent clock");
   if(verified.validUntil<=now)throw new ConsentSubmissionAccessError("Consent invitation verification expired");
   const current=await tx.personConsentInvitationLink.findFirst({
    where:{id:verified.invitationId,tenantId:verified.tenantId,subjectPersonId:verified.subjectPersonId,responderPersonId:verified.responderPersonId,
     templateVersionId:verified.templateVersionId,wordingHash:verified.wordingHash,tokenHash,revokedAt:null,expiresAt:{gt:now}},
    select:{id:true},
   });
   if(!current)throw new ConsentSubmissionAccessError("Consent invitation access unavailable");
   const checkedAt=deps.now();
   if(!(checkedAt instanceof Date)||!Number.isFinite(checkedAt.getTime()))throw Error("Invalid consent clock");
   if(verified.validUntil<=checkedAt)throw new ConsentSubmissionAccessError("Consent invitation verification expired");
   const proof=await tx.personConsentAuthorityEvidence.findFirst({where:{id:verified.authorityEvidenceId,tenantId:verified.tenantId,subjectPersonId:verified.subjectPersonId,actorPersonId:verified.responderPersonId,templateVersionId:verified.templateVersionId,wordingHash:verified.wordingHash,validUntil:{gt:checkedAt}},select:{id:true}});
   if(!proof)throw new ConsentSubmissionAccessError("Consent authority verification expired");
   await deps.validateAuthority?.(tx,command,actor);
   if(verified.withdrawalOnly&&command.selections.some(selection=>selection.decision!=="WITHDRAWN"))throw new ConsentSubmissionAccessError("Consent invitation allows withdrawal only");
  },
 });
}
