import {createHash} from "node:crypto";
import type {PrismaClient} from "@prisma/client";
import {resolveVerifiedConsentInvitation,type ConsentLinkAccessDependencies} from "./invitation-links";
import {verifyConsentTemplateVersion} from "./template-version";
import {consentAudienceBasis} from "./audience";
import type {VerifiedConsentFormView} from "./form-view";
export type ConsentFormViewDependencies=Omit<ConsentLinkAccessDependencies,"db"> & {
 db:Pick<PrismaClient,"personConsentInvitationLink"|"personConsentAuthorityEvidence"|"personConsentTemplateVersion"|"person"|"tenant">;
};
/** Authorise before selecting identities. Returns no contacts, birth dates, notes or authority internals. */
export async function readVerifiedConsentFormView(tenantId:string,token:unknown,deps:ConsentFormViewDependencies):Promise<VerifiedConsentFormView|null>{
 const verified=await resolveVerifiedConsentInvitation(tenantId,token,deps);
 if(!verified)return null;
 const [tenant,people,template]=await Promise.all([
  deps.db.tenant.findFirst({where:{id:verified.tenantId,status:"ACTIVE"},select:{name:true}}),
  deps.db.person.findMany({where:{tenantId:verified.tenantId,id:{in:[...new Set([verified.subjectPersonId,verified.responderPersonId])]},isActive:true},select:{id:true,firstName:true,lastName:true,displayName:true}}),
  deps.db.personConsentTemplateVersion.findFirst({where:{tenantId:verified.tenantId,id:verified.templateVersionId,wordingHash:verified.wordingHash,status:{in:["APPROVED","RETIRED"]}},select:{status:true,locale:true,wordingJson:true}}),
 ]);
 const subject=people.find(person=>person.id===verified.subjectPersonId),responder=people.find(person=>person.id===verified.responderPersonId);
 if(!tenant||!subject||!responder||!template)return null;
 const now=deps.now();if(!(now instanceof Date)||!Number.isFinite(now.getTime())||verified.validUntil<=now)return null;
 const link=await deps.db.personConsentInvitationLink.findFirst({where:{id:verified.invitationId,tenantId:verified.tenantId,revokedAt:null,expiresAt:{gt:now}},select:{id:true}});
 if(!link)return null;
 const version=verifyConsentTemplateVersion({tenantId:verified.tenantId,versionId:verified.templateVersionId},{tenantId:verified.tenantId,versionId:verified.templateVersionId,wording:template.wordingJson,wordingHash:verified.wordingHash});
 if(version.wording.locale!==template.locale)return null;
 const name=(person:NonNullable<typeof subject>)=>person.displayName?.trim()||[person.firstName,person.lastName].filter(Boolean).join(" ");
 const sessionKey=createHash("sha256").update(JSON.stringify([verified.invitationId,verified.tenantId,verified.subjectPersonId,verified.responderPersonId,verified.templateVersionId,verified.wordingHash,verified.authorityEvidenceId,verified.validUntil.toISOString()])).digest("hex");
 return {sessionKey,wordingHash:verified.wordingHash,tenantName:tenant.name,expiresAt:verified.validUntil.toISOString(),subject:{name:name(subject)},responder:{name:name(responder)},basis:consentAudienceBasis(verified.subjectPersonId,verified.responderPersonId),wording:version.wording,withdrawalOnly:template.status==="RETIRED"};
}
