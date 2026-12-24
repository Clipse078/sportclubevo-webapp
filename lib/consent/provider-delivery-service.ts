import type {PrismaClient} from "@prisma/client";
import {issuedConsentDeliveryMailbox} from "./self-recipient-routing";
import {normalizedConsentEmail} from "./email-code-core";
import {isConsentProviderMessageId,type ConsentDeliveryCheck} from "./provider-delivery-check";
export async function checkStoredConsentReminderDelivery(input:{tenantId:string;originalInvitationId:string;recipient:string},deps:{db:PrismaClient;check:(input:{recipient:string;messageIds:string[]})=>Promise<ConsentDeliveryCheck>}):Promise<ConsentDeliveryCheck>{
 const unknown={status:"UNKNOWN" as const,reason:"PROVIDER_RECORD_REVIEW"};
 const recipient=normalizedConsentEmail(input.recipient);
 if(!recipient)return unknown;
 const original=await deps.db.personConsentInvitationLink.findFirst({where:{tenantId:input.tenantId,id:input.originalInvitationId,revokedAt:null,responder:{tenantId:input.tenantId,isActive:true}},select:{subjectPersonId:true,responderPersonId:true,templateVersionId:true,wordingHash:true,responder:{select:{email:true}}}});
 if(!original||(!original.subjectPersonId||original.subjectPersonId!==original.responderPersonId)&&normalizedConsentEmail(original.responder.email)!==recipient)return unknown;
 const [source,last]=await Promise.all([
  deps.db.consentInvitationDelivery.findFirst({where:{tenantId:input.tenantId,invitationId:input.originalInvitationId,reminderOfInvitationId:null,state:"SENT"},select:{providerMessageId:true,envelopeJson:true}}),
  deps.db.consentInvitationDelivery.findFirst({where:{tenantId:input.tenantId,reminderOfInvitationId:input.originalInvitationId,state:"SENT"},orderBy:[{sentAt:"desc"},{updatedAt:"desc"},{id:"desc"}],select:{providerMessageId:true}})
 ]);
 if(await issuedConsentDeliveryMailbox(deps.db,input.tenantId,original,original.responder.email,source?.envelopeJson,new Date())!==recipient)return unknown;
 // Validate the stored evidence at the caller boundary, independently of the checker.
 if(!isConsentProviderMessageId(source?.providerMessageId)||last&&(!isConsentProviderMessageId(last.providerMessageId)||source.providerMessageId.toLowerCase()===last.providerMessageId.toLowerCase()))return unknown;
 return deps.check({recipient,messageIds:[source.providerMessageId,...(last?.providerMessageId?[last.providerMessageId]:[])]});
}
