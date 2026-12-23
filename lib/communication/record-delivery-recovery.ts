import "server-only";
import { prisma } from "@/lib/db/prisma";
import { writeRecordDeliveryConfirmationAudit } from "@/lib/communication/record-delivery-audit";
import { getResendWebhookEventId, verifyResendWebhookPayload } from "@/lib/communication/providers/resend/webhook-verification";
import { parseVerifiedRecordSentEvent, retrievedRecordSentEmailMatches, signedEventMatchesRecord } from "@/lib/communication/providers/resend/record-delivery-receipt";

type RecoveryResult = {kind:"IGNORED"|"RETRY"|"CONFIRMED"|"ALREADY_CONFIRMED"|"CONFLICT"};
/**
 * Unwired receipt recovery for the text-only sponsor pilot. No send/retry
 * path, no client data or supplied tenant authority. The raw signed webhook
 * proves the event; an independent authenticated provider retrieval proves
 * the exact envelope, text, reply capability and absence of attachments.
 * Transactional confirmation and audit; invalid evidence cannot mutate SCE.
 */
export async function recoverRecordDeliveryFromResend(input: {
  rawPayload: string; headers: Headers; webhookSecret: string;
  retrieveSentEvidence: (emailId:string)=>Promise<{email:unknown;attachments:unknown}>;
}): Promise<RecoveryResult> {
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
  const row = await prisma.communicationMessage.findFirst({
    where: {id:event.attemptId,provider:"resend",direction:"OUTBOUND",channel:"EMAIL",
      status:{in:["QUEUED","SENT","DELIVERED"]},thread:{targetType:"SPONSOR_ORGANISATION"}},
    select:{id:true,tenantId:true,threadId:true,createdByUserId:true,createdAt:true,
      thread:{select:{id:true,tenantId:true,targetType:true,targetId:true}},
      status:true,subject:true,bodyText:true,bodyHtml:true,fromAddress:true,toAddresses:true,
      replyToAddress:true,providerMessageId:true,providerEventId:true,messageIdHeader:true,sentAt:true,
      attachmentLinks:{select:{id:true},take:1}},
  });
  if (!row || row.tenantId !== row.thread.tenantId || row.threadId !== row.thread.id ||
      row.thread.targetType !== "SPONSOR_ORGANISATION" || !row.createdByUserId || row.bodyHtml !== null ||
      row.attachmentLinks.length !== 0 || !signedEventMatchesRecord(event,row)) return {kind:"IGNORED"};
  if (row.status !== "QUEUED") {
    // A previous exact confirmation wins; the incoming event cannot change
    // the accepted provider ID or regress DELIVERED to SENT.
    return {kind:row.providerMessageId === event.providerMessageId && row.sentAt ? "ALREADY_CONFIRMED" : "CONFLICT"};
  }
  if (row.providerMessageId !== null || row.providerEventId !== null || row.messageIdHeader !== null || row.sentAt !== null) return {kind:"CONFLICT"};
  let evidence;
  try {
    evidence=await input.retrieveSentEvidence(event.providerMessageId);
  } catch {
    return {kind:"RETRY"};
  }
  if (!evidence || !retrievedRecordSentEmailMatches(event,row,evidence)) return {kind:"CONFLICT"};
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
          toAddresses:{equals:[event.to]},replyToAddress:row.replyToAddress,attachmentLinks:{none:{}}},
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
