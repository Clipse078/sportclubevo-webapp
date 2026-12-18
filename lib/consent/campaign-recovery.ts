import type {Prisma} from "@prisma/client";
import {consentCampaignQueueFingerprint,validateConsentCampaignKey} from "./campaign-queue-review";

/** Authorized staff recovery projection only. No current mail config, plaintext address or token is needed. */
export async function loadConsentCampaignRecovery(tenantId:string,campaignKey:string,db:Prisma.TransactionClient){
 validateConsentCampaignKey(campaignKey);
 const rows=await db.consentInvitationDelivery.findMany({where:{tenantId,campaignKey},orderBy:[{createdAt:"asc"},{id:"asc"}],take:26,
 select:{id:true,dedupeKey:true,expiresAt:true,state:true,attempts:true,providerCheckState:true,providerCheckReason:true,reminderOfInvitationId:true,invitation:{select:{subject:{select:{id:true,firstName:true,lastName:true,displayName:true,imageUrl:true}},responder:{select:{id:true,firstName:true,lastName:true,displayName:true,imageUrl:true}}}}}});
 const fingerprint=consentCampaignQueueFingerprint(tenantId,campaignKey,rows);
 const identity=(person:{id:string;firstName:string;lastName:string;displayName:string|null;imageUrl:string|null})=>({id:person.id,name:person.displayName?.trim()||[person.firstName,person.lastName].join(" "),imageUrl:person.imageUrl});
 return {fingerprint,items:rows.map(row=>({id:row.id,state:row.state,attempts:row.attempts,providerCheckState:row.providerCheckState,providerCheckReason:row.providerCheckReason,isReminder:!!row.reminderOfInvitationId,subject:identity(row.invitation.subject),responder:identity(row.invitation.responder),email:null,expiresAt:row.expiresAt.toISOString(),reviewed:false}))};
}
