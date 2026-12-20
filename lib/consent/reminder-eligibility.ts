import type {Prisma} from "@prisma/client";
import {currentConsentSelfRoute} from "./self-recipient-routing";
import {CLUB_IMAGE_CATEGORIES} from "./club-images";
import {hasUnresolvedConsentAuthorityReview} from "./declaration-service";
import {verifyConsentTemplateVersion} from "./template-version";
// A manual round has a distinct, immutable queue key. The key is already
// bound into the preparation, approval and delivery fingerprints.
export function isManualReminderRound(key:unknown):boolean{
 return typeof key==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}-manual$/.test(key);
}
export type ConsentReminderLimits={minIntervalSeconds:number;maxReminders:number};
export function readConsentReminderLimits(env:Record<string,string|undefined>):ConsentReminderLimits|null{
 const interval=env.SCE_CONSENT_REMINDER_MIN_INTERVAL_SECONDS??"",count=env.SCE_CONSENT_REMINDER_MAX_COUNT??"";
 if(!/^[1-9][0-9]*$/.test(interval)||!/^[1-9][0-9]*$/.test(count))return null;
 const minIntervalSeconds=Number(interval),maxReminders=Number(count);
 return Number.isSafeInteger(minIntervalSeconds)&&minIntervalSeconds<=31536000&&Number.isSafeInteger(maxReminders)&&maxReminders<=100?{minIntervalSeconds,maxReminders}:null;
}
export async function assessConsentReminder(tenantId:string,originalInvitationId:string,limits:ConsentReminderLimits,db:Prisma.TransactionClient,now:Date,currentDeliveryId?:string,roundKey?:string|null){
 if(!Number.isFinite(now.getTime())||!readConsentReminderLimits({SCE_CONSENT_REMINDER_MIN_INTERVAL_SECONDS:String(limits.minIntervalSeconds),SCE_CONSENT_REMINDER_MAX_COUNT:String(limits.maxReminders)}))throw Error("Reminder limits unavailable");
 const held=(reason:string)=>({eligible:false as const,reason,reminderCount:null as number|null,lastReminderAt:null as string|null,nextEligibleAt:null as string|null});
 const original=await db.personConsentInvitationLink.findFirst({where:{tenantId,id:originalInvitationId,revokedAt:null,subject:{tenantId,isActive:true},responder:{tenantId,isActive:true},template:{status:"APPROVED"}},select:{subjectPersonId:true,responderPersonId:true,templateVersionId:true,wordingHash:true,template:{select:{wordingHash:true,wordingJson:true}}}});
 if(!original)return held("INVITATION_REVOKED");
 if(original.subjectPersonId===original.responderPersonId&&!await currentConsentSelfRoute(db,tenantId,original.subjectPersonId,original.templateVersionId,original.wordingHash,now))return held("SELF_CONTACT_REVIEW");
 const wording=verifyConsentTemplateVersion({tenantId,versionId:original.templateVersionId},{tenantId,versionId:original.templateVersionId,wording:original.template.wordingJson,wordingHash:original.wordingHash});
 if(original.template.wordingHash!==original.wordingHash||wording.wording.choiceMode!=="CLUB_MEDIA")return held("POLICY_REVIEW");
 if(await db.personConsentDecision.findFirst({where:{tenantId,personId:original.subjectPersonId,category:{in:[...CLUB_IMAGE_CATEGORIES]}},select:{id:true}}))return held("RESPONSE_RECORDED");
 if(await hasUnresolvedConsentAuthorityReview(db,tenantId,original.subjectPersonId))return held("AUTHORITY_REVIEW");
 if(original.subjectPersonId!==original.responderPersonId&&!await db.guardianRelationship.findFirst({where:{tenantId,childPersonId:original.subjectPersonId,guardianPersonId:original.responderPersonId},select:{id:true}}))return held("RELATIONSHIP_REVIEW");
 const sent=await db.consentInvitationDelivery.findFirst({where:{tenantId,invitationId:originalInvitationId,reminderOfInvitationId:null,state:"SENT"},select:{sentAt:true,updatedAt:true}});
 if(!sent)return held("ORIGINAL_NOT_CONFIRMED_SENT");
 // Exclude the retry before pagination so the 101st other row still detects overflow.
 const history=await db.consentInvitationDelivery.findMany({where:{tenantId,reminderOfInvitationId:originalInvitationId,
  ...(currentDeliveryId?{id:{not:currentDeliveryId}}:{})},orderBy:{createdAt:"desc"},take:101,select:{id:true,state:true,attempts:true,sentAt:true,updatedAt:true}});
 if(history.length>100)return held("REMINDER_HISTORY_REVIEW");
 const others=history.filter(row=>row.id!==currentDeliveryId);
 const completed=others.filter(row=>row.state==="SENT"),reminderCount=completed.length;
 const lastReminder=completed.reduce<Date|null>((last,row)=>{const time=row.sentAt??row.updatedAt;return !last||time>last?time:last;},null);
 const originalSentAt=sent.sentAt??sent.updatedAt;
 const lastContact=lastReminder&&lastReminder>originalSentAt?lastReminder:originalSentAt;
 if(!(lastContact instanceof Date)||!Number.isFinite(lastContact.getTime())||lastContact>now)return held("REMINDER_HISTORY_REVIEW");
 const next=new Date(lastContact.getTime()+limits.minIntervalSeconds*1000);
 const base={original,reminderCount,lastReminderAt:lastReminder?.toISOString()??null,nextEligibleAt:next.toISOString()};
 if(others.some(row=>["PREPARED","SENDING","UNCERTAIN"].includes(row.state)||row.attempts>0&&row.state!=="SENT"))return {...base,eligible:false as const,reason:"REMINDER_PENDING"};
 if(reminderCount>=limits.maxReminders)return {...base,eligible:false as const,reason:"REMINDER_LIMIT"};
 if(now<next&&!isManualReminderRound(roundKey))return {...base,eligible:false as const,reason:"REMINDER_COOLDOWN"};
 return {...base,eligible:true as const,reason:"NO_RESPONSE"};
}
export async function requireConsentReminder(tenantId:string,originalInvitationId:string,limits:ConsentReminderLimits|undefined,db:Prisma.TransactionClient,now:Date,currentDeliveryId?:string,roundKey?:string|null){
 if(!limits)throw Error("Reminder limits unavailable");
 const result=await assessConsentReminder(tenantId,originalInvitationId,limits,db,now,currentDeliveryId,roundKey);
 if(!result.eligible)throw Error("Reminder held: "+result.reason);
 return result.original;
}
