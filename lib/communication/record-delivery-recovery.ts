import "server-only";
import { communicationIsDraftOnly } from "@/lib/communication/acceptance-draft-policy";
import { createHash } from "node:crypto";
import { sponsorLogos } from "./sponsor/sponsor-logos";
import { sponsorEmailHtml } from "./sponsor/sponsor-email-html";
import { readRecordProviderEvidence } from "./providers/resend/record-provider-read";
import { matchesRecordParent, recordParentWhere } from "./record-reply-source";
import { boundDocumentWhere, documentLinkSelection, readBoundDocuments } from "@/lib/communication/record-document-set";
import { prisma } from "@/lib/db/prisma";
import { writeRecordDeliveryConfirmationAudit } from "@/lib/communication/record-delivery-audit";
import { getResendWebhookEventId, verifyResendWebhookPayload } from "@/lib/communication/providers/resend/webhook-verification";
import { parseVerifiedRecordSentEvent, retrievedRecordDocumentsMatch, retrievedRecordSentEmailMatches, signedEventMatchesRecord } from "@/lib/communication/providers/resend/record-delivery-receipt";

type RecoveryResult = {kind:"IGNORED"|"RETRY"|"CONFIRMED"|"ALREADY_CONFIRMED"|"CONFLICT"};
/**
 * Unwired receipt recovery for the sponsor pilot. No send/retry
 * path, no client data or supplied tenant authority. The raw signed webhook
 * proves the event; an independent authenticated provider retrieval proves
 * the exact envelope, text, reply capability and complete attachment bytes.
 * Transactional confirmation and audit; invalid evidence cannot mutate SCE.
 */
export async function recoverRecordDeliveryFromResend(input: {
  /** Trusted server fetch only. Never derived from an incoming request. */
  downloadSentAttachment?: (url:string,init:RequestInit)=>Promise<Response>;
  rawPayload: string; headers: Headers; webhookSecret: string;
  retrieveSentEvidence: (emailId:string)=>Promise<{email:unknown;attachments:unknown}>;
}): Promise<RecoveryResult> {
  if(communicationIsDraftOnly())return {kind:"IGNORED"};
  if (Buffer.byteLength(input.rawPayload,"utf8") > 100_000) return {kind:"IGNORED"};
  let verified: unknown;
  try {
    verified = verifyResendWebhookPayload({rawPayload:input.rawPayload,headers:input.headers,webhookSecret:input.webhookSecret});
  } catch {
    return {kind:"IGNORED"};
  }
  const eventId = getResendWebhookEventId(input.headers);
  const event = parseVerifiedRecordSentEvent(verified);
  if (!event || !eventId || !/^[A-Za-z0-9_-]{1,200}$/.test(eventId)) return {kind:"IGNORED"};
  const {retrieveSentEvidence,downloadSentAttachment} = input;
  const row = await prisma.communicationMessage.findFirst({
    where: {id:event.attemptId,provider:"resend",direction:"OUTBOUND",channel:"EMAIL",
      status:{in:["QUEUED","SENT","DELIVERED"]},thread:{targetType:"SPONSOR_ORGANISATION"}},
    select:{id:true,tenantId:true,threadId:true,createdByUserId:true,createdAt:true,
      thread:{select:{id:true,tenantId:true,targetType:true,targetId:true,tenant:{select:{key:true,name:true,logoUrl:true}}}},
      status:true,subject:true,bodyText:true,bodyHtml:true,fromAddress:true,toAddresses:true,
      replyToAddress:true,inReplyTo:true,references:true,providerMessageId:true,providerEventId:true,messageIdHeader:true,sentAt:true,
      attachments:true,attachmentLinks:documentLinkSelection},
  });
  if (!row || row.tenantId !== row.thread.tenantId || row.threadId !== row.thread.id ||
      row.thread.targetType !== "SPONSOR_ORGANISATION" || !row.createdByUserId || row.bodyHtml !== null ||
      !matchesRecordParent(row,row.inReplyTo ?? null) || !signedEventMatchesRecord(event,row)) return {kind:"IGNORED"};
  const binding = {
    tenantId:row.tenantId,targetType:row.thread.targetType,targetId:row.thread.targetId,
    actorUserId:row.createdByUserId,attemptId:row.id,recipient:event.to,replyTo:row.replyToAddress ?? "",
  };
  const documents=readBoundDocuments(binding,row.attachments,row.attachmentLinks);
  if (!documents) return {kind:"IGNORED"};
  if (row.status !== "QUEUED") {
    // A previous exact confirmation wins; the incoming event cannot change
    // the accepted provider ID or regress DELIVERED to SENT.
    // Direct acceptance can predate any Message-ID header. Once a verified
    // receipt has established one, a different header cannot be a replay.
    const sameHeader = row.messageIdHeader === null || row.messageIdHeader === event.messageIdHeader;
    return {kind:row.providerMessageId === event.providerMessageId && row.sentAt && sameHeader
      ? "ALREADY_CONFIRMED" : "CONFLICT"};
  }
  if (row.providerMessageId !== null || row.providerEventId !== null || row.messageIdHeader !== null || row.sentAt !== null) return {kind:"CONFLICT"};
  let evidence;
  try {
    evidence=await readRecordProviderEvidence(retrieveSentEvidence(event.providerMessageId));
  } catch {
    return {kind:"RETRY"};
  }
  if (!evidence) return {kind:"CONFLICT"};
  const branded = typeof row.bodyText==="string" &&
    (evidence.email as {html?:unknown}|null)?.html===sponsorEmailHtml(row.bodyText,row.thread.tenant);
  if (documents.length || branded) {
    if (!downloadSentAttachment) return {kind:"RETRY"};
    const logos=branded?sponsorLogos(row.thread.tenant).map(file=>({
      filename:file.filename,cid:file.cid,contentType:file.contentType,sizeBytes:file.content.length,
      checksumSha256:createHash("sha256").update(file.content).digest("hex")
    })):[];
    const expected=[...logos,...documents.map(file=>({
      filename:file.sanitizedFilename, contentType:file.contentType,
      sizeBytes:file.sizeBytes, checksumSha256:file.checksumSha256,
    }))];
    if (!await retrievedRecordDocumentsMatch(event,{...row,brand:row.thread.tenant},evidence,expected,downloadSentAttachment)) {
      // An expired URL or interrupted read is inconclusive. Keep QUEUED.
      // Only receipt processing may retry. It cannot re-dispatch mail.
      return {kind:"RETRY"};
    }
  } else if (!retrievedRecordSentEmailMatches(event,{...row,brand:row.thread.tenant},evidence)) return {kind:"CONFLICT"};
  try {
    return await prisma.$transaction(async tx=>{
      // Historical receipt is not a new communication action. A sponsor may
      // since have been archived, but the same tenant-owned record must exist.
      const sponsor=await tx.sponsorOrganisation.findFirst({
        where:{id:row.thread.targetId,tenantId:row.tenantId},select:{id:true},
      });
      if (!sponsor) return {kind:"IGNORED" as const};
      const result=await tx.communicationMessage.updateMany({
        where:{id:row.id,tenantId:row.tenantId,threadId:row.threadId,
          thread:{tenantId:row.tenantId,targetType:"SPONSOR_ORGANISATION",targetId:row.thread.targetId},
          createdByUserId:row.createdByUserId,createdAt:row.createdAt,
          provider:"resend",direction:"OUTBOUND",channel:"EMAIL",status:"QUEUED",
          providerMessageId:null,providerEventId:null,messageIdHeader:null,sentAt:null,
          subject:row.subject,bodyText:row.bodyText,bodyHtml:null,fromAddress:row.fromAddress,
          toAddresses:{equals:[event.to]},replyToAddress:row.replyToAddress,
          ...recordParentWhere(row.inReplyTo ?? null),...boundDocumentWhere(binding,documents)},
        data:{status:"SENT",providerMessageId:event.providerMessageId,providerEventId:eventId,
          messageIdHeader:event.messageIdHeader,sentAt:event.sentAt,deliveryError:null},
      });
      if (result.count !== 1) return {kind:"RETRY" as const};
      // Use the canonical durable writer in the same transaction. No body,
      // addresses, provider IDs, routing secrets or attachments in the audit.
      await writeRecordDeliveryConfirmationAudit(tx,{tenantId:row.tenantId,threadId:row.threadId,
        targetType:row.thread.targetType,targetId:row.thread.targetId,attemptId:row.id,
        sentAt:event.sentAt,confirmation:"PROVIDER_RECOVERY"});
      return {kind:"CONFIRMED" as const};
    },{isolationLevel:"Serializable"});
  } catch(error) {
    if (error && typeof error==="object" && "code" in error && error.code==="P2002") return {kind:"CONFLICT"};
    // Unique/conflicting provider IDs are not re-associated; transient DB or
    // audit errors may retry receipt processing only, never the delivery.
    return {kind:"RETRY"};
  }
}
