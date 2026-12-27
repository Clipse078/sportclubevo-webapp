import {requireCurrentConsentAccess} from "./write-service";
import {createHash,randomBytes,randomUUID} from "node:crypto";
import type {Prisma,PrismaClient} from "@prisma/client";
import type {ConsentWriteDependencies} from "./write-service";
import {verifyConsentTemplateVersion} from "./template-version";
export const MAX_CONSENT_LINK_SECONDS=7*24*60*60;
export function consentLinkTokenHash(token:unknown):string|null{
 if(typeof token!=="string"||!/^[A-Za-z0-9_-]{43}$/.test(token))return null;
 const decoded=Buffer.from(token,"base64url");
 if(decoded.length!==32||decoded.toString("base64url")!==token)return null;
 return createHash("sha256").update(token,"utf8").digest("hex");
}
function identifier(value:unknown):asserts value is string{
 if(typeof value!=="string"||!value.trim()||value.length>180||/[\u0000-\u001f\u007f]/.test(value))throw Error("Invalid consent link scope");
}
function clock(now:()=>Date):Date{const date=now();if(!(date instanceof Date)||!Number.isFinite(date.getTime()))throw Error("Invalid consent clock");return date;}
type LinkIssueCommand={tenantId:string;subjectPersonId:string;responderPersonId:string;templateVersionId:string;wordingHash:string;lifetimeSeconds:number};
/** Internal issuer. It neither verifies the responder nor sends or publishes the token. */
export async function issueConsentInvitation(command:LinkIssueCommand,deps:ConsentWriteDependencies & {now:()=>Date;transaction?:Prisma.TransactionClient;afterIssue?:(tx:Prisma.TransactionClient,issued:{invitationId:string;token:string;expiresAt:Date;actorPersonId:string})=>Promise<void>}){
 const auth=await deps.authorize("ISSUE_LINK",deps.transaction);
 if(!auth||auth.tenantId!==command.tenantId)throw Error("Consent invitation access denied");
 for(const value of [command.tenantId,command.subjectPersonId,command.responderPersonId,command.templateVersionId,auth.actorPersonId])identifier(value);
 if(!/^[a-f0-9]{64}$/.test(command.wordingHash)||!Number.isInteger(command.lifetimeSeconds)||command.lifetimeSeconds<60||command.lifetimeSeconds>MAX_CONSENT_LINK_SECONDS)throw Error("Invalid consent link expiry or wording");
 const createdAt=clock(deps.now),expiresAt=new Date(createdAt.getTime()+command.lifetimeSeconds*1000);
 const token=randomBytes(32).toString("base64url"),tokenHash=consentLinkTokenHash(token)!;
 const work=async(tx:Prisma.TransactionClient)=>{
  await requireCurrentConsentAccess(deps,"ISSUE_LINK",tx,auth);
  const ids=[...new Set([auth.actorPersonId,command.subjectPersonId,command.responderPersonId])];
  const people=await tx.person.findMany({where:{tenantId:auth.tenantId,id:{in:ids},isActive:true},select:{id:true}});
  if(people.length!==ids.length)throw Error("Consent invitation person unavailable");
  const template=await tx.personConsentTemplateVersion.findFirst({where:{id:command.templateVersionId,tenantId:auth.tenantId,status:"APPROVED",wordingHash:command.wordingHash},select:{wordingJson:true,locale:true}});
  if(!template)throw Error("Consent invitation template unavailable");
  const verified=verifyConsentTemplateVersion({tenantId:auth.tenantId,versionId:command.templateVersionId},{tenantId:auth.tenantId,versionId:command.templateVersionId,wording:template.wordingJson,wordingHash:command.wordingHash});
  if(verified.wording.locale!==template.locale)throw Error("Consent invitation wording unavailable");
  const invitation=await tx.personConsentInvitationLink.create({data:{id:randomUUID(),tenantId:auth.tenantId,subjectPersonId:command.subjectPersonId,responderPersonId:command.responderPersonId,issuedByPersonId:auth.actorPersonId,templateVersionId:command.templateVersionId,wordingHash:command.wordingHash,tokenHash,createdAt,expiresAt},select:{id:true}});
  await deps.afterIssue?.(tx,{invitationId:invitation.id,token,expiresAt,actorPersonId:auth.actorPersonId});
  return invitation;
 };
 const saved=deps.transaction?await work(deps.transaction):await deps.db.$transaction(work,{isolationLevel:"Serializable"});
 // Return the raw token once, for an authorised delivery adapter; never log or persist it.
 return {invitationId:saved.id,token,expiresAt};
}
export type ConsentInvitationBinding={invitationId:string;tenantId:string;subjectPersonId:string;responderPersonId:string;templateVersionId:string;wordingHash:string};
export type ConsentLinkVerification={invitationId:string;authorityEvidenceId:string;validUntil:Date};
export type ConsentLinkAccessDependencies={
 db:Pick<PrismaClient,"personConsentInvitationLink"|"personConsentAuthorityEvidence"|"personConsentTemplateVersion">;
 now:()=>Date;
 /** Separately trusted identity/authority verifier for THIS request and child.
  * An imported guardian relationship, matching mailbox or link possession cannot implement this. */
 verifyAuthority?: (binding:ConsentInvitationBinding)=>Promise<ConsentLinkVerification|null>;
};
/** Internal read/verification boundary only. No public form or decision write is enabled here. */
export async function resolveVerifiedConsentInvitation(expectedTenantId:string,token:unknown,deps:ConsentLinkAccessDependencies){
 try{identifier(expectedTenantId);}catch{return null;}
 const tokenHash=consentLinkTokenHash(token);if(!tokenHash)return null;
 const now=clock(deps.now);
 const invitation=await deps.db.personConsentInvitationLink.findFirst({where:{tenantId:expectedTenantId,tokenHash,revokedAt:null,expiresAt:{gt:now}},select:{id:true,tenantId:true,subjectPersonId:true,responderPersonId:true,templateVersionId:true,wordingHash:true,expiresAt:true}});
 if(!invitation||!deps.verifyAuthority)return null;
 const binding:ConsentInvitationBinding={invitationId:invitation.id,tenantId:invitation.tenantId,subjectPersonId:invitation.subjectPersonId,responderPersonId:invitation.responderPersonId,templateVersionId:invitation.templateVersionId,wordingHash:invitation.wordingHash};
 const verification=await deps.verifyAuthority(binding);
 const checkedAt=clock(deps.now);
 if(!verification||verification.invitationId!==invitation.id||!(verification.validUntil instanceof Date)||!Number.isFinite(verification.validUntil.getTime())||verification.validUntil<=checkedAt||verification.validUntil.getTime()>checkedAt.getTime()+15*60*1000)return null;
 try{identifier(verification.authorityEvidenceId);}catch{return null;}
 const proof=await deps.db.personConsentAuthorityEvidence.findFirst({where:{id:verification.authorityEvidenceId,tenantId:binding.tenantId,subjectPersonId:binding.subjectPersonId,actorPersonId:binding.responderPersonId,templateVersionId:binding.templateVersionId,wordingHash:binding.wordingHash,verifiedAt:{lte:checkedAt},validUntil:{gt:checkedAt}},select:{id:true,validUntil:true}});
 if(!proof||!proof.validUntil)return null;
 // Recheck after the external verification step: it may have taken time or raced revocation.
 const current=await deps.db.personConsentInvitationLink.findFirst({where:{id:binding.invitationId,tenantId:binding.tenantId,tokenHash,revokedAt:null,expiresAt:{gt:checkedAt}},select:{id:true}});
 if(!current)return null;
 const template=await deps.db.personConsentTemplateVersion.findFirst({where:{tenantId:binding.tenantId,id:binding.templateVersionId,wordingHash:binding.wordingHash,status:{in:["APPROVED","RETIRED"]}},select:{status:true,locale:true,wordingJson:true}});
 if(!template)return null;
 const version=verifyConsentTemplateVersion({tenantId:binding.tenantId,versionId:binding.templateVersionId},{tenantId:binding.tenantId,versionId:binding.templateVersionId,wording:template.wordingJson,wordingHash:binding.wordingHash});
 if(version.wording.locale!==template.locale)return null;
 return {...binding,authorityEvidenceId:proof.id,validUntil:new Date(Math.min(invitation.expiresAt.getTime(),verification.validUntil.getTime(),proof.validUntil.getTime())),withdrawalOnly:template.status==="RETIRED"};
}
