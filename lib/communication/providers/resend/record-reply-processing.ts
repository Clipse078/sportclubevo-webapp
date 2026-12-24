import "server-only";
import type { CommunicationAttachmentStorage } from "../../attachment-storage";
import { RecordReplyEvidenceError, validRecordReplyManifest } from "./record-reply-evidence";
import { isDirectRecordReply, parseRecipientReplyAddress } from "../../recipient-reply-address";
import { persistVerifiedRecordReply } from "../../record-inbound-persistence";
import { readRecordDocumentProgress, readVerifiedRecordInboundAttachmentContext, type VerifiedRecordInboundAttachmentInput } from "../../record-inbound-attachment-preparation";
import { importVerifiedRecordInboundAttachments } from "../../record-inbound-attachment-import";
import { scanQuarantinedRecordAttachment, type RecordByteScanner } from "../../record-inbound-attachment-scan";
import { isResendAttachmentProviderId } from "./attachment-cdn-scope";
import { normalizeResendEmailReceivedEvent } from "./received-normalization";
import { getResendWebhookEventId, verifyResendWebhookPayload } from "./webhook-verification";

type Dependencies = Pick<VerifiedRecordInboundAttachmentInput, "listReceivedAttachments" | "download"> & {
  storage: CommunicationAttachmentStorage;
  scanner?: RecordByteScanner;
};
type Status = "IGNORED" | "REVIEW_REQUIRED" | "RETRY" | "RECORDED" | "SCAN_PENDING" | "BLOCKED";

function managedEvent(event: unknown) {
  if (!event || typeof event !== "object" || !("type" in event) || event.type !== "email.received" ||
      !("data" in event) || !event.data || typeof event.data !== "object") return null;
  const data = event.data as Record<string,unknown>;
  const {cc = [], bcc = []} = data;
  if (!isResendAttachmentProviderId(data.email_id) || !Array.isArray(data.to) ||
      !Array.isArray(cc) || !Array.isArray(bcc) ||
      !isDirectRecordReply({toAddresses:data.to, ccAddresses:cc, bccAddresses:bcc}) ||
      parseRecipientReplyAddress(data.to).kind !== "CAPABILITY") return null;
  return {id:data.email_id, attachments:data.attachments};
}

/** Internal pilot only. No route or scheduler calls this function. The trusted
 * caller supplies server-owned adapters and secret, never a parsed client
 * message, sponsor id, scan result, file path or tenant. Return status only.
 * Legacy events stay in the existing handler. Never send mail on receipt. */
export async function processRecordReplyFromResend(
  input: { rawPayload: string; headers: Headers; webhookSecret: string },
  documents?: Dependencies,
): Promise<Status> {
  if (Buffer.byteLength(input.rawPayload, "utf8") > 100_000) return "IGNORED";
  const providerEventId = getResendWebhookEventId(input.headers);
  if (!providerEventId || !/^[a-zA-Z0-9_-]{1,200}$/.test(providerEventId)) return "IGNORED";
  let event: unknown;
  try {
    event = verifyResendWebhookPayload(input);
  } catch {
    return "IGNORED";
  }
  const signed = managedEvent(event);
  if (!signed) return "IGNORED";
  if (signed.attachments !== undefined && !validRecordReplyManifest(signed.attachments)) return "REVIEW_REQUIRED";

  try {
    // Re-fetch the provider copy and compare its direct recipient, sender,
    // domain authentication and message identity to the signed envelope.
    const email = await normalizeResendEmailReceivedEvent({event, providerEventId});
    if (!email || email.providerMessageId !== signed.id || email.providerEventId !== providerEventId ||
        email.recordReplyEvidence !== "RESEND_DMARC_BOUND" || !Number.isFinite(email.receivedAt.getTime())) {
      return "REVIEW_REQUIRED";
    }
    const files = email.attachments ?? [];
    if (!validRecordReplyManifest(files)) return "REVIEW_REQUIRED";
    if (signed.attachments !== undefined && (!Array.isArray(signed.attachments) ||
        signed.attachments.length !== files.length ||
        signed.attachments.some((item, index) => item?.id !== files[index]?.id))) return "REVIEW_REQUIRED";
    const receipt = await persistVerifiedRecordReply(email);
    if (receipt.kind !== "PERSISTED" && receipt.kind !== "DUPLICATE") return "REVIEW_REQUIRED";
    if (!files.length) {
      if (receipt.kind === "DUPLICATE" && !await readVerifiedRecordInboundAttachmentContext({email, receipt})) {
        return "REVIEW_REQUIRED";
      }
      return "RECORDED";
    }
    if (!documents) return "REVIEW_REQUIRED";

    const source = {email, receipt};
    let progress = receipt.kind === "PERSISTED" ? {kind:"UNLINKED" as const} :
      await readRecordDocumentProgress(source);
    if (progress?.kind === "UNLINKED") {
      const result = await importVerifiedRecordInboundAttachments({...documents, ...source});
      if (result.kind === "RETRY") return "RETRY";
      // A concurrent worker may have won the link transaction. Only the
      // fresh persisted state can authorize the scan phase.
      progress = await readRecordDocumentProgress(source);
    }
    if (progress?.kind !== "LINKED") return "REVIEW_REQUIRED";
    if (progress.pending.length && !documents.scanner) return "SCAN_PENDING";
    let blocked = progress.blocked;
    for (const attachmentId of progress.pending) {
      const outcome = await scanQuarantinedRecordAttachment({
        tenantId:receipt.tenantId, threadId:receipt.threadId, messageId:receipt.messageId,
        sponsorId:progress.sponsorId, attachmentId,
      }, documents.storage, documents.scanner);
      if (outcome === "BLOCKED") blocked++;
      else if (outcome !== "CLEARED") return "SCAN_PENDING";
    }
    return blocked ? "BLOCKED" : "RECORDED";
  } catch (error) {
    if (error instanceof RecordReplyEvidenceError) return "REVIEW_REQUIRED";
    // This may be an uncertain commit. A retry always starts with verified
    // evidence and a duplicate-safe persistence lookup. No private errors.
    return "RETRY";
  }
}
