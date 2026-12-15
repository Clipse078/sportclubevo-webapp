import type {Prisma} from "@prisma/client";
import {CLUB_IMAGE_CATEGORIES} from "./club-images";
import {previewConsentReminderCandidates} from "./reminder-preview";
import {validateConsentCampaignKey} from "./campaign-queue-review";
import {hasUnresolvedConsentAuthorityReview} from "./declaration-service";
import {verifyConsentTemplateVersion} from "./template-version";
/** Read-only candidate preview, not delivery eligibility or reminder history. */
export async function readConsentReminderPreview(tenantId:string,campaignKey:string,db:Prisma.TransactionClient,now:Date){
 validateConsentCampaignKey(campaignKey);
 const rows=await db.consentInvitationDelivery.findMany({where:{tenantId,campaignKey},orderBy:{id:"asc"},take:26,select:{id:true,state:true,reminderOfInvitationId:true,invitationId:true,invitation:{select:{subjectPersonId:true,responderPersonId:true,templateVersionId:true,wordingHash:true,revokedAt:true,expiresAt:true,subject:{select:{id:true,firstName:true,lastName:true,displayName:true,imageUrl:true,isActive:true}},responder:{select:{id:true,firstName:true,lastName:true,displayName:true,imageUrl:true,isActive:true,email:true}},template:{select:{status:true,wordingHash:true,wordingJson:true}}}}}});
 if(!rows.length||rows.length>25)throw Error("Reminder preview unavailable");
 const subjects=[...new Set(rows.map(r=>r.invitation.subjectPersonId))];
 const history=await db.personConsentDecision.findMany({where:{tenantId,personId:{in:subjects},category:{in:[...CLUB_IMAGE_CATEGORIES]}},orderBy:[{personId:"asc"},{category:"asc"},{sequence:"desc"}],take:2501,select:{tenantId:true,personId:true,category:true,decision:true,sequence:true}});
 if(history.length>2500)throw Error("Reminder response history requires review");
 const holds=new Map(await Promise.all(subjects.map(async id=>[id,await hasUnresolvedConsentAuthorityReview(db,tenantId,id)] as const)));
 const candidates=await Promise.all(rows.map(async row=>{
  const link=row.invitation;
  const template=verifyConsentTemplateVersion({tenantId,versionId:link.templateVersionId},{tenantId,versionId:link.templateVersionId,wording:link.template.wordingJson,wordingHash:link.wordingHash});
  if(link.template.wordingHash!==link.wordingHash||template.wording.choiceMode!=="CLUB_MEDIA")throw Error("Reminder policy requires review");
  const associated=link.subjectPersonId===link.responderPersonId||!!await db.guardianRelationship.findFirst({where:{tenantId,childPersonId:link.subjectPersonId,guardianPersonId:link.responderPersonId},select:{id:true}});
  return {tenantId,deliveryId:row.id,invitationId:row.reminderOfInvitationId??row.invitationId,subjectPersonId:link.subjectPersonId,responderPersonId:link.responderPersonId,templateVersionId:link.templateVersionId,wordingHash:link.wordingHash,sourceState:row.state,revoked:!!link.revokedAt||link.template.status!=="APPROVED",expiresAt:link.expiresAt,active:link.subject.isActive&&link.responder.isActive,associated,hasOpenReview:holds.get(link.subjectPersonId)!,email:link.responder.email};
 }));
 const result=previewConsentReminderCandidates(tenantId,candidates,history,now);
 const identity=(p:{id:string;firstName:string;lastName:string;displayName:string|null;imageUrl:string|null})=>({id:p.id,name:p.displayName?.trim()||[p.firstName,p.lastName].join(" "),imageUrl:p.imageUrl});
 const identities=new Map(rows.map(r=>[r.id,{subject:identity(r.invitation.subject),responder:identity(r.invitation.responder)}]));
 return {...result,rows:result.rows.map(row=>({...row,...identities.get(row.deliveryId)!})),checkedAt:now.toISOString()};
}
