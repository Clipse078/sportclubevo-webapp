import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import type { RecordDeliveryPlan } from "./record-delivery-plan";
import type { RecordDocument } from "./record-document-set";
import type { RecordReplySource } from "./record-reply-source";
import { CommunicationServiceError } from "./errors";

// Only the server constructs this evidence from an authorized transaction.
// Never accept a client-provided sender, source, file manifest or key.
export type RecordReviewEvidence = {
  plan: RecordDeliveryPlan;
  tenantKey: string;
  senderIdentityId: string;
  replyToMessageId?: string;
  source: RecordReplySource | null;
  files: readonly RecordDocument[];
};

export const RECORD_CONFIRMATION_WINDOW_MS = 10 * 60_000;

function reject(): never {
  throw new CommunicationServiceError("INVALID_INPUT", "Bitte die Nachricht erneut prüfen.");
}

function sign(review: RecordReviewEvidence, key: Uint8Array, expiresAt: number) {
  if (!(key instanceof Uint8Array) || key.byteLength < 32) reject();
  const { plan, source, files } = review;
  if (!plan.attempts.length || files.length !== plan.attachmentIds.length ||
      files.some((file, i) => file.id !== plan.attachmentIds[i] || file.scanStatus !== "CLEAN") ||
      Boolean(review.replyToMessageId) !== Boolean(source)) reject();

  // batchPrefix already binds the actor, tenant, target type, record and
  // idempotency key. Bind the remaining mutable data in delivery order.
  return createHmac("sha256", key).update("sce-record-review-v1\n").update(JSON.stringify([
    expiresAt, plan.batchPrefix, review.tenantKey, review.senderIdentityId, plan.formattedFrom,
    plan.subject, plan.bodyText, plan.attempts.map(a => a.email),
    source && [review.replyToMessageId, source.threadId, source.parent, source.sender],
    files.map(file => [file.id, file.sourceType, file.sanitizedFilename, file.contentType,
      file.sizeBytes, file.checksumSha256]),
  ])).digest();
}

/** Return only presentation fields and a short-lived opaque proof. The proof
 * is neither access authorization nor a substitute for explicit send intent. */
export function previewRecordDelivery(review: RecordReviewEvidence, key: Uint8Array) {
  const expiresAt = Date.now() + RECORD_CONFIRMATION_WINDOW_MS;
  const signature = sign(review, key, expiresAt);
  return {
    kind: "PREVIEW" as const, expiresAt,
    confirmation: expiresAt + "." + signature.toString("hex"),
    from: review.plan.formattedFrom,
    recipients: review.plan.attempts.map(attempt => attempt.email),
    subject: review.plan.subject, bodyText: review.plan.bodyText,
    isReply: !!review.source,
    files: review.files.map(file => ({
      filename: file.sanitizedFilename, contentType: file.contentType, sizeBytes: file.sizeBytes,
    })),
  };
}

/** Recompute from fresh evidence under the same transaction as reservation.
 * Lookup of an existing batch remains separately authorized and read-only. */
export function requireRecordConfirmation(review: RecordReviewEvidence, key: Uint8Array, token: unknown) {
  if (typeof token !== "string" || !/^\d{13}\.[a-f0-9]{64}$/.test(token)) reject();
  const expiresAt = Number(token.slice(0,13));
  const now = Date.now();
  if (expiresAt <= now || expiresAt > now + RECORD_CONFIRMATION_WINDOW_MS ||
      !timingSafeEqual(sign(review, key, expiresAt), Buffer.from(token.slice(14), "hex"))) reject();
}
