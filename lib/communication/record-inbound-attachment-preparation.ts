import "server-only";
import {prisma} from "@/lib/db/prisma";
import {isResendAttachmentProviderId,prepareReceivedRecordAttachmentBytes} from "@/lib/communication/providers/resend/received-record-attachments";
import type {NormalizedInboundEmail} from "@/lib/communication/inbound-email-types";
import {resolveRecipientReplyThread} from "@/lib/communication/recipient-reply-capability";
import {parseRecipientReplyAddress} from "@/lib/communication/recipient-reply-address";
import {MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE} from "@/lib/communication/attachment-constants";
import {readLegacyCommunicationAttachments} from "@/lib/communication/attachment-metadata";

/**
 * Trusted server-only boundary after verified recipient-specific inbound
 * persistence. The receipt originates from persistInboundEmailReply, never
 * from a client. Query the exact persisted tenant, thread and message
 * snapshot again. Nothing is saved; actual provider and storage adapters are
 * not wired. No attachment URL or bytes are published to any UI.
 */
export async function prepareVerifiedRecordInboundAttachments(input:{
  receipt:{tenantId:string;threadId:string;messageId:string};
  email:NormalizedInboundEmail;
  listReceivedAttachments:(providerEmailId:string)=>Promise<unknown>;
  download:(url:string,init:RequestInit)=>Promise<Response>;
}){
  const {receipt,email}=input;
  const unavailable={kind:"UNAVAILABLE" as const};
  const capability=parseRecipientReplyAddress(email.toAddresses);
  if(email.provider!=="resend"||email.recordReplyEvidence!=="RESEND_DMARC_BOUND"||
    !email.providerEventId||!isResendAttachmentProviderId(email.providerMessageId)||!email.fromAddress||
    capability.kind!=="CAPABILITY")return unavailable;
  // The capability is not serialized into the persisted inbound recipient
  // projection. Resolve the accepted singleton parent again and compare it
  // to the receipt, so even inconsistent persisted records cannot import
  // another sponsor/tenant's files.
  const thread=await resolveRecipientReplyThread({address:capability.address,fromAddress:email.fromAddress,provider:email.provider});
  if(!thread||thread.tenantId!==receipt.tenantId||thread.id!==receipt.threadId||
    thread.targetType!=="SPONSOR_ORGANISATION")return unavailable;
  const row=await prisma.communicationMessage.findFirst({
    where:{id:receipt.messageId,tenantId:receipt.tenantId,threadId:receipt.threadId,
      thread:{tenantId:receipt.tenantId,targetType:"SPONSOR_ORGANISATION"},
      provider:"resend",providerMessageId:email.providerMessageId,direction:"INBOUND",channel:"EMAIL",status:"RECEIVED",
      fromAddress:email.fromAddress},
    select:{tenantId:true,threadId:true,providerEventId:true,attachments:true,
      subject:true,bodyText:true,bodyHtml:true,thread:{select:{tenantId:true,targetType:true,targetId:true}},
      attachmentLinks:{select:{id:true},take:1}},
  });
  const validMetadataShape=(value:unknown)=>value==null||(Array.isArray(value)&&value.length<=MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE);
  if(!row||!validMetadataShape(row.attachments)||!validMetadataShape(email.attachments)||row.tenantId!==receipt.tenantId||row.threadId!==receipt.threadId||
    row.thread.tenantId!==receipt.tenantId||row.thread.targetType!=="SPONSOR_ORGANISATION"||row.thread.targetId!==thread.targetId||
    !row.providerEventId||row.subject!==(email.subject?.trim()||null)||row.bodyText!==(email.bodyText??null)||
    row.bodyHtml!==(email.bodyHtml??null)||row.attachmentLinks.length!==0||
    JSON.stringify(readLegacyCommunicationAttachments(row.attachments))!==JSON.stringify(readLegacyCommunicationAttachments(email.attachments)))return unavailable;
  let providerList;
  try{providerList=await input.listReceivedAttachments(email.providerMessageId)}catch{return unavailable}
  return prepareReceivedRecordAttachmentBytes({emailId:email.providerMessageId,persistedVerifiedMetadata:row.attachments,providerList,download:input.download});
}
