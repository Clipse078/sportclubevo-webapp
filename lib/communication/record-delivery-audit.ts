import "server-only";
import type {CommunicationTargetType,Prisma} from "@prisma/client";
import {writeAuditRecord} from "@/lib/audit/audit-record";

/** Canonical status-only, transactional audit for record delivery confirmation.
 * No external email content, addresses, provider identifiers or secrets.
 */
export async function writeRecordDeliveryConfirmationAudit(tx:Prisma.TransactionClient,input:{
  tenantId:string;targetType:CommunicationTargetType;targetId:string;threadId:string;attemptId:string;
  sentAt:Date;confirmation:"PROVIDER_ACCEPTED"|"PROVIDER_RECOVERY";
}){
  const sponsor=input.targetType==="SPONSOR_ORGANISATION";
  await writeAuditRecord(tx,{tenantId:input.tenantId,actorUserId:null,
    moduleKey:sponsor?"sponsoring":"communication",entityType:sponsor?"SponsorOrganisation":"CommunicationMessage",
    entityId:sponsor?input.targetId:input.attemptId,action:"EMAIL_SENT",
    afterJson:{communicationEntityId:input.attemptId,threadId:input.threadId,targetType:input.targetType,targetId:input.targetId,
      status:"SENT",confirmation:input.confirmation,sentAt:input.sentAt}});
}
