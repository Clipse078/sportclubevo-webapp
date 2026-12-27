import {requireCurrentConsentAccess} from "./write-service";
import type {ConsentWriteDependencies} from "./write-service";
import {hasUnresolvedConsentAuthorityReview} from "./declaration-service";
import {selfRecipientContactFingerprint} from "./self-recipient-routing";
import {readAuthorityPolicyWording,authorityPolicyHash} from "./authority-policy";
import {verifyConsentTemplateVersion} from "./template-version";
import {normalizedConsentEmail} from "./email-code-core";
export async function reviewConsentSelfRecipient(command:{tenantId:string;personId:string;templateVersionId:string;wordingHash:string;reason:string;confirmed:boolean;revoke?:boolean},deps:ConsentWriteDependencies&{now:()=>Date}){
 const actor=await deps.authorize("VERIFY_AUTHORITY");
 if(!actor||actor.tenantId!==command.tenantId)throw Error("Self recipient review access denied");
 if(command.confirmed!==true||command.revoke!==undefined&&typeof command.revoke!=="boolean"||![command.personId,command.templateVersionId].every(v=>typeof v==="string"&&v.trim()&&v.length<=180)||!/^[a-f0-9]{64}$/.test(command.wordingHash)||typeof command.reason!=="string"||!command.reason.trim()||command.reason.length>2000||/[\u0000-\u001f\u007f]/.test(command.reason))throw Error("Invalid self recipient review");
 return deps.db.$transaction(async tx=>{
  await requireCurrentConsentAccess(deps,"VERIFY_AUTHORITY",tx,actor);
  await tx.$queryRaw`SELECT "id" FROM "Person" WHERE "tenantId"=${command.tenantId} AND "id"=${command.personId} FOR UPDATE`;
  const now=deps.now();if(!Number.isFinite(+now))throw Error("Self recipient clock unavailable");
  const [subject,reviewer]=await Promise.all([
   tx.person.findFirst({where:{tenantId:command.tenantId,id:command.personId,isActive:true},select:{id:true,firstName:true,lastName:true,email:true,dateOfBirth:true}}),
   tx.person.findFirst({where:{tenantId:command.tenantId,id:actor.actorPersonId,isActive:true},select:{id:true,userId:true}})
  ]);
  if(!subject||!reviewer)throw Error("Self recipient person unavailable");
  let reviewedBinding:Record<string,string>={};
  if(command.revoke){
   await tx.consentSelfRecipientRoute.updateMany({where:{tenantId:command.tenantId,subjectPersonId:subject.id},data:{revokedAt:now}});
  }else{
   if(!normalizedConsentEmail(subject.email)||await hasUnresolvedConsentAuthorityReview(tx,command.tenantId,subject.id))throw Error("Self recipient requires review");
   const [template,policies]=await Promise.all([
    tx.personConsentTemplateVersion.findFirst({where:{tenantId:command.tenantId,id:command.templateVersionId,wordingHash:command.wordingHash,status:"APPROVED"},select:{wordingJson:true}}),
    tx.personConsentAuthorityPolicyVersion.findMany({where:{tenantId:command.tenantId,status:"APPROVED"},take:21,select:{id:true,wordingHash:true,wordingJson:true}})
   ]);
   if(!template||policies.length!==1||verifyConsentTemplateVersion({tenantId:command.tenantId,versionId:command.templateVersionId},{tenantId:command.tenantId,versionId:command.templateVersionId,wording:template.wordingJson,wordingHash:command.wordingHash}).wording.choiceMode!=="CLUB_MEDIA")throw Error("Self recipient policy unavailable");
   const policy=policies[0],wording=readAuthorityPolicyWording(policy.wordingJson);
   if(!wording.allowSelfDeclarations||authorityPolicyHash(wording)!==policy.wordingHash)throw Error("Self recipient policy unavailable");
   const data={reviewedByPersonId:reviewer.id,templateVersionId:command.templateVersionId,wordingHash:command.wordingHash,policyVersionId:policy.id,policyWordingHash:policy.wordingHash,reason:command.reason.trim(),contactFingerprint:selfRecipientContactFingerprint(subject),reviewedAt:now,validUntil:new Date(+now+604800000),revokedAt:null};
   reviewedBinding={policyVersionId:policy.id,policyWordingHash:policy.wordingHash,contactFingerprint:data.contactFingerprint,validUntil:data.validUntil.toISOString()};
   await tx.consentSelfRecipientRoute.upsert({where:{tenantId_subjectPersonId:{tenantId:command.tenantId,subjectPersonId:subject.id}},create:{tenantId:command.tenantId,subjectPersonId:subject.id,...data},update:data});
  }
  await tx.auditLog.create({data:{tenantId:command.tenantId,actorUserId:reviewer.userId,moduleKey:"people",entityType:"ConsentSelfRecipientRoute",entityId:subject.id,action:command.revoke?"consent.self-route.revoke":"consent.self-route.review",metadataJson:{...reviewedBinding,reviewedByPersonId:reviewer.id,templateVersionId:command.templateVersionId,wordingHash:command.wordingHash,reason:command.reason.trim(),routingOnly:true}}});
  return {reviewed:!command.revoke,validUntil:command.revoke?null:new Date(+now+604800000).toISOString()};
 },{isolationLevel:"Serializable",timeout:15000});
}
