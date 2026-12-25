import "server-only";
import { legacySponsorEmailHtml } from "../../sponsor/legacy-sponsor-email-html";
import { sponsorEmailHtml } from "../../sponsor/sponsor-email-html";
import { matchesRecordParent, safeRecordParent } from "@/lib/communication/record-reply-source";
import { verifySentRecordAttachmentEvidence, type SentAttachmentSnapshot } from "@/lib/communication/providers/resend/sent-record-attachment-evidence";
import { RECORD_DELIVERY_ATTEMPT_TAG, isRecordDeliveryAttemptId } from "@/lib/communication/record-delivery-plan";
import { normalizeRecipientReplyMailbox, parseRecipientReplyAddress } from "@/lib/communication/recipient-reply-address";

function object(value: unknown): Record<string,unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Record<string,unknown> : null;
}
function singletonAddress(value: unknown): string | null {
  return Array.isArray(value) && value.length === 1 && typeof value[0] === "string"
    ? normalizeRecipientReplyMailbox(value[0]) : null;
}
function emptyArray(value: unknown): boolean {
  return Array.isArray(value) && value.length === 0;
}
function validMessageId(value: unknown): value is string {
  return typeof value === "string" && value.startsWith("<") && safeRecordParent(value) === value;
}
export type SignedRecordSentEvent = {
  attemptId: string; providerMessageId: string; messageIdHeader: string;
  sentAt: Date; from: string; to: string; subject: string;
};
export type TextRecordDeliverySnapshot = {
  tenantId?: string;
  brand?: import("../../sponsor/sponsor-email-html").SponsorBrand;
  id: string; fromAddress: string | null; toAddresses: unknown; subject: string | null;
  inReplyTo?: string | null; references?: unknown;
  bodyText: string | null; replyToAddress: string | null; createdAt: Date;
};
/** Only call with the output of Standard Webhooks signature verification.
 * A signed lookup tag locates a record but does not authorize association.
 * Only sent events can establish the actual sent timestamp in this slice.
 */
export function parseVerifiedRecordSentEvent(value: unknown, now = new Date()): SignedRecordSentEvent | null {
  const event = object(value), data = object(event?.data), tags = object(data?.tags);
  const attemptId = tags?.[RECORD_DELIVERY_ATTEMPT_TAG];
  const to = singletonAddress(data?.to);
  if (event?.type !== "email.sent" || !data || !isRecordDeliveryAttemptId(attemptId) ||
      typeof data.email_id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(data.email_id) ||
      !validMessageId(data.message_id) || typeof data.from !== "string" ||
      !normalizeRecipientReplyMailbox(data.from) || !to || typeof data.subject !== "string" ||
      typeof event.created_at !== "string" || !/^\d{4}-\d{2}-\d{2}T/.test(event.created_at) ||
      data.broadcast_id != null || data.template_id != null) return null;
  const sentAt = new Date(event.created_at);
  if (!Number.isFinite(sentAt.getTime()) || sentAt.getTime() > now.getTime() + 300_000) return null;
  return {attemptId,providerMessageId:data.email_id,messageIdHeader:data.message_id,
    sentAt,from:data.from,to,subject:data.subject};
}
export function signedEventMatchesRecord(event: SignedRecordSentEvent, row: TextRecordDeliverySnapshot): boolean {
  return event.attemptId === row.id && event.from === row.fromAddress && event.subject === row.subject &&
    event.to === singletonAddress(row.toAddresses) &&
    event.sentAt.getTime() >= row.createdAt.getTime() - 60_000;
}

/** The second evidence source MUST come from the authenticated sending API,
 * from the same provider/account and the same email ID. The callback is a
 * server integration seam, never a client-provided payload. Reject incomplete
 * attachment listing and any differences instead of guessing.
 */
function threadEvidenceMatches(row: TextRecordDeliverySnapshot, raw: unknown): boolean {
  const parent = row.inReplyTo ?? null;
  if (!matchesRecordParent(row,parent)) return false;
  if (raw == null) return parent === null;
  const headers = object(raw);
  if (!headers) return false;
  // Only the independently retrieved message may attest these fields. A
  // missing or ambiguous value cannot confirm a threaded attempt.
  for (const key of ["in-reply-to","references"]) {
    const fields = Object.keys(headers).filter(name => name.trim().toLowerCase() === key);
    if (parent === null ? fields.length !== 0 :
        fields.length !== 1 || headers[fields[0]!] !== parent) return false;
  }
  return true;
}

function envelopeMatches(
  event: SignedRecordSentEvent, row: TextRecordDeliverySnapshot,
  retrieved: {email: unknown; attachments: unknown}, expectedCount: number, branded=false,
): boolean {
  if (!signedEventMatchesRecord(event,row)) return false;
  const email = object(retrieved.email), attachments = object(retrieved.attachments);
  if (!email || email.object !== "email" || email.id !== event.providerMessageId ||
      email.message_id !== event.messageIdHeader || !threadEvidenceMatches(row,email.headers) ||
      email.from !== row.fromAddress || singletonAddress(email.to) !== event.to ||
      email.subject !== row.subject || typeof row.bodyText !== "string" ||
      email.text !== row.bodyText || (email.html !== null && (!row.tenantId ||
        !row.brand || !process.env.SCE_SPONSOR_DELIVERY_TENANT?.split(",").includes(row.tenantId) ||
        email.html !== (branded?sponsorEmailHtml:legacySponsorEmailHtml)(row.bodyText,row.brand))) ||
      !emptyArray(email.cc) || !emptyArray(email.bcc) ||
      email.scheduled_at !== null || (email.last_event !== "sent" && email.last_event !== "delivered") ||
      attachments?.object !== "list" || attachments.has_more !== false || !Array.isArray(attachments.data) || attachments.data.length !== expectedCount ||
      !Array.isArray(email.reply_to) || email.reply_to.length !== 1 || typeof email.reply_to[0] !== "string" ||
      !row.replyToAddress || email.reply_to[0] !== row.replyToAddress ||
      parseRecipientReplyAddress([row.replyToAddress]).kind !== "CAPABILITY" ||
      !Array.isArray(email.tags)) return false;
  const matchingTags = email.tags.map(object).filter(tag=>tag?.name === RECORD_DELIVERY_ATTEMPT_TAG);
  return matchingTags.length === 1 && matchingTags[0]?.value === event.attemptId;
}

/** The original text-only contract never accepts provider attachments. */
export function retrievedRecordSentEmailMatches(
  event: SignedRecordSentEvent, row: TextRecordDeliverySnapshot,
  retrieved: {email: unknown; attachments: unknown},
): boolean {
  return envelopeMatches(event,row,retrieved,0);
}

export async function retrievedRecordDocumentsMatch(
  event: SignedRecordSentEvent, row: TextRecordDeliverySnapshot,
  retrieved: {email: unknown; attachments: unknown},
  expected: readonly SentAttachmentSnapshot[],
  download: (url:string,init:RequestInit)=>Promise<Response>,
) {
  const branded=expected.some(file=>!!file.cid);
  if (branded && !object(retrieved.email)?.html) return false;
  if (!expected.length || !envelopeMatches(event,row,retrieved,expected.length,branded)) return false;
  return verifySentRecordAttachmentEvidence({
    emailId:event.providerMessageId, expected, providerList:retrieved.attachments, download,
  });
}
