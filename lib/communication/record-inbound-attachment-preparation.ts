import "server-only";
import {recordInboundIdentity} from "@/lib/communication/record-inbound-identity";
import type { Prisma } from "@prisma/client";
import {prisma} from "@/lib/db/prisma";
import {isResendAttachmentProviderId,prepareReceivedRecordAttachmentBytes} from "@/lib/communication/providers/resend/received-record-attachments";
import type {NormalizedInboundEmail} from "@/lib/communication/inbound-email-types";
import {resolveRecipientReplyThread} from "@/lib/communication/recipient-reply-capability";
import {isDirectRecordReply,parseRecipientReplyAddress} from "@/lib/communication/recipient-reply-address";
import {MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE} from "@/lib/communication/attachment-constants";
import {readLegacyCommunicationAttachments} from "@/lib/communication/attachment-metadata";

/**
 * Trusted server-only boundary after verified recipient-specific inbound
 * persistence. The receipt originates from persistInboundEmailReply, never
 * from a client. Query the exact persisted tenant, thread and message
 * snapshot again. Nothing is saved; actual provider and storage adapters are
 * not wired. No attachment URL or bytes are published to any UI.
 */
export type VerifiedRecordInboundAttachmentInput = {
  receipt:{tenantId:string;threadId:string;messageId:string};
  email:NormalizedInboundEmail;
  listReceivedAttachments:(providerEmailId:string)=>Promise<unknown>;
  download:(url:string,init:RequestInit)=>Promise<Response>;
};

export async function readVerifiedRecordInboundAttachmentContext(
  input: Pick<VerifiedRecordInboundAttachmentInput,"receipt"|"email">,
  db: Pick<Prisma.TransactionClient, "communicationMessage"|"sponsorOrganisation"> = prisma,
){
  const {receipt,email}=input;
  const unavailable=null;
  const capability=parseRecipientReplyAddress(email.toAddresses);
  if(email.provider!=="resend"||email.recordReplyEvidence!=="RESEND_DMARC_BOUND"||
    !email.providerEventId||!isResendAttachmentProviderId(email.providerMessageId)||!email.fromAddress||
    capability.kind!=="CAPABILITY" || !isDirectRecordReply(email) ||
    recordInboundIdentity(receipt,capability.address,email.fromAddress,email.providerMessageId)!==receipt.messageId)return unavailable;
  // The capability is not serialized into the persisted inbound recipient
  // projection. Resolve the accepted singleton parent again and compare it
  // to the receipt, so even inconsistent persisted records cannot import
  // another sponsor/tenant's files.
  const parent={address:capability.address,fromAddress:email.fromAddress,provider:email.provider};
  const thread=await (db===prisma ? resolveRecipientReplyThread(parent) : resolveRecipientReplyThread(parent,db));
  if(!thread||thread.tenantId!==receipt.tenantId||thread.id!==receipt.threadId||
    thread.targetType!=="SPONSOR_ORGANISATION")return unavailable;
  const row=await db.communicationMessage.findFirst({
    where:{id:receipt.messageId,tenantId:receipt.tenantId,threadId:receipt.threadId,
      thread:{tenantId:receipt.tenantId,targetType:"SPONSOR_ORGANISATION",targetId:thread.targetId,tenant:{status:"ACTIVE"}},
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
  return {targetId:thread.targetId,metadata:row.attachments};
}

export async function prepareVerifiedRecordInboundAttachments(input:VerifiedRecordInboundAttachmentInput){
  const unavailable={kind:"UNAVAILABLE" as const};
  const context=await readVerifiedRecordInboundAttachmentContext(input);
  if(!context)return unavailable;
  const {email}=input;
  let providerList;
  try{providerList=await input.listReceivedAttachments(email.providerMessageId)}catch{return unavailable}
  const prepared=await prepareReceivedRecordAttachmentBytes({emailId:email.providerMessageId,persistedVerifiedMetadata:context.metadata,providerList,download:input.download});
  return prepared.kind==="PREPARED" ? {...prepared,targetId:context.targetId} : prepared;
}
