import "server-only";
import { readRecordProviderEvidence } from "./providers/resend/record-provider-read";
import {recordInboundIdentity, recordInboundAttachmentId} from "@/lib/communication/record-inbound-identity";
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

async function readVerifiedReceipt(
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
      attachmentLinks:{orderBy:{sortOrder:"asc"}, take:MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE + 1,
        select:{tenantId:true, attachmentId:true, sortOrder:true,
          attachment:{select:{id:true, tenantId:true, sourceType:true, lifecycleStatus:true, scanStatus:true}}}}},
  });
  const validMetadataShape=(value:unknown)=>value==null||(Array.isArray(value)&&value.length<=MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE);
  if(!row||!validMetadataShape(row.attachments)||!validMetadataShape(email.attachments)||row.tenantId!==receipt.tenantId||row.threadId!==receipt.threadId||
    row.thread.tenantId!==receipt.tenantId||row.thread.targetType!=="SPONSOR_ORGANISATION"||row.thread.targetId!==thread.targetId||
    !row.providerEventId||row.subject!==(email.subject?.trim()||null)||row.bodyText!==(email.bodyText??null)||
    row.bodyHtml!==(email.bodyHtml??null)||
    JSON.stringify(readLegacyCommunicationAttachments(row.attachments))!==JSON.stringify(readLegacyCommunicationAttachments(email.attachments)))return unavailable;
  return {targetId:thread.targetId,metadata:row.attachments,links:row.attachmentLinks};
}

/** Import and its transactional rechecks must still reject ANY existing link. */
export async function readVerifiedRecordInboundAttachmentContext(
  input: Pick<VerifiedRecordInboundAttachmentInput,"receipt"|"email">,
  db: Pick<Prisma.TransactionClient, "communicationMessage"|"sponsorOrganisation"> = prisma,
) {
  const context = await readVerifiedReceipt(input, db);
  return context && context.links.length === 0 ? {targetId:context.targetId, metadata:context.metadata} : null;
}

/** A replay can resume pending scans only for a complete, ordered, receipt-bound set.
 * Never trust a provider attachment id supplied as a storage identifier. */
export async function readRecordDocumentProgress(
  input: Pick<VerifiedRecordInboundAttachmentInput,"receipt"|"email">,
) {
  const context = await readVerifiedReceipt(input);
  if (!context) return null;
  const {receipt, email} = input;
  const expected = email.attachments ?? [];
  if (!expected.length || expected.some(file => !isResendAttachmentProviderId(file.id)) ||
      new Set(expected.map(file => file.id)).size !== expected.length) return null;
  if (!context.links.length) return {kind:"UNLINKED" as const};
  if (context.links.length !== expected.length) return null;
  const pending: string[] = [];
  let blocked = 0;
  for (const [index, link] of context.links.entries()) {
    const file = link.attachment;
    const id = recordInboundAttachmentId(receipt, email.providerMessageId, expected[index]!.id);
    if (!file || link.sortOrder !== index || link.tenantId !== receipt.tenantId ||
        file.tenantId !== receipt.tenantId || file.sourceType !== "INBOUND" ||
        link.attachmentId !== id || file.id !== id) return null;
    if (file.lifecycleStatus === "READY" && file.scanStatus === "CLEAN") continue;
    if (file.lifecycleStatus !== "QUARANTINED") return null;
    if (file.scanStatus === "PENDING") pending.push(id);
    else if (file.scanStatus === "QUARANTINED" || file.scanStatus === "FAILED") blocked++;
    else return null;
  }
  return {kind:"LINKED" as const, sponsorId:context.targetId, pending, blocked};
}

export async function prepareVerifiedRecordInboundAttachments(input:VerifiedRecordInboundAttachmentInput){
  const unavailable={kind:"UNAVAILABLE" as const};
  const context=await readVerifiedRecordInboundAttachmentContext(input);
  if(!context)return unavailable;
  const {email}=input;
  let providerList;
  try {
    providerList = await readRecordProviderEvidence(input.listReceivedAttachments(email.providerMessageId));
  } catch {
    // No bytes or reservation on an interrupted provider lookup. A verified
    // replay has to prove the original receipt and complete manifest again.
    return {kind:"RETRY" as const};
  }
  const prepared=await prepareReceivedRecordAttachmentBytes({emailId:email.providerMessageId,persistedVerifiedMetadata:context.metadata,providerList,download:input.download});
  return prepared.kind==="PREPARED" ? {...prepared,targetId:context.targetId} : prepared;
}
