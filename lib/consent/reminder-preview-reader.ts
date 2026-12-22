import {issuedConsentDeliveryMailbox} from "./self-recipient-routing";
import type {Prisma} from "@prisma/client";
import {CLUB_IMAGE_CATEGORIES} from "./club-images";
import {previewConsentReminderCandidates} from "./reminder-preview";
import {validateConsentCampaignKey} from "./campaign-queue-review";
import {readConsentAuthorityReviewHolds} from "./authority-review-holds";
import {verifyConsentTemplateVersion} from "./template-version";
/** Read-only candidate preview, not delivery eligibility or reminder history. */
export async function readConsentReminderPreview(tenantId:string,campaignKey:string,db:Prisma.TransactionClient,now:Date){
 validateConsentCampaignKey(campaignKey);
 const rows=await db.consentInvitationDelivery.findMany({where:{tenantId,campaignKey},orderBy:{id:"asc"},take:26,select:{id:true,state:true,envelopeJson:true,reminderOfInvitationId:true,invitationId:true,invitation:{select:{subjectPersonId:true,responderPersonId:true,templateVersionId:true,wordingHash:true,revokedAt:true,expiresAt:true,subject:{select:{id:true,firstName:true,lastName:true,displayName:true,imageUrl:true,isActive:true}},responder:{select:{id:true,firstName:true,lastName:true,displayName:true,imageUrl:true,isActive:true,email:true}},template:{select:{status:true,wordingHash:true,wordingJson:true}}}}}});
 if(!rows.length||rows.length>25)throw Error("Reminder preview unavailable");
 const subjects=[...new Set(rows.map(r=>r.invitation.subjectPersonId))];
 const [history,holds,relationships]=await Promise.all([db.personConsentDecision.findMany({where:{tenantId,personId:{in:subjects},category:{in:[...CLUB_IMAGE_CATEGORIES]}},orderBy:[{personId:"asc"},{category:"asc"},{sequence:"desc"}],take:2501,select:{tenantId:true,personId:true,category:true,decision:true,sequence:true}}),
  readConsentAuthorityReviewHolds(db,tenantId,subjects),
  db.guardianRelationship.findMany({where:{tenantId,OR:rows.filter(row=>row.invitation.subjectPersonId!==row.invitation.responderPersonId).map(row=>({childPersonId:row.invitation.subjectPersonId,guardianPersonId:row.invitation.responderPersonId}))},take:2501,select:{childPersonId:true,guardianPersonId:true}})
 ]);
 if(relationships.length>2500)throw Error("Reminder associations require review");
 const associatedPairs=new Set(relationships.map(row=>JSON.stringify([row.childPersonId,row.guardianPersonId])));
 if(history.length>2500)throw Error("Reminder response history requires review");
 const candidates=await Promise.all(rows.map(async row=>{
  const link=row.invitation;
  const template=verifyConsentTemplateVersion({tenantId,versionId:link.templateVersionId},{tenantId,versionId:link.templateVersionId,wording:link.template.wordingJson,wordingHash:link.wordingHash});
  if(link.template.wordingHash!==link.wordingHash||template.wording.choiceMode!=="CLUB_MEDIA")throw Error("Reminder policy requires review");
  const associated=link.subjectPersonId===link.responderPersonId||associatedPairs.has(JSON.stringify([link.subjectPersonId,link.responderPersonId]));
  return {tenantId,deliveryId:row.id,invitationId:row.reminderOfInvitationId??row.invitationId,subjectPersonId:link.subjectPersonId,responderPersonId:link.responderPersonId,templateVersionId:link.templateVersionId,wordingHash:link.wordingHash,sourceState:row.state,revoked:!!link.revokedAt||link.template.status!=="APPROVED",expiresAt:link.expiresAt,active:link.subject.isActive&&link.responder.isActive,associated,hasOpenReview:holds.get(link.subjectPersonId)!,email:await issuedConsentDeliveryMailbox(db,tenantId,link,link.responder.email,row.envelopeJson,now)};
 }));
 const result=previewConsentReminderCandidates(tenantId,candidates,history,now);
 const identity=(p:{id:string;firstName:string;lastName:string;displayName:string|null;imageUrl:string|null})=>({id:p.id,name:p.displayName?.trim()||[p.firstName,p.lastName].join(" "),imageUrl:p.imageUrl});
 const identities=new Map(rows.map(r=>[r.id,{subject:identity(r.invitation.subject),responder:identity(r.invitation.responder)}]));
 return {...result,rows:result.rows.map(row=>({...row,...identities.get(row.deliveryId)!})),checkedAt:now.toISOString()};
}
