import { MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE } from "@/lib/communication/attachment-constants";
import { createHash } from "node:crypto";
import type { CommunicationTargetType } from "@prisma/client";
import { CommunicationServiceError } from "@/lib/communication/errors";
import { normalizeCommunicationRecipientEmail } from "@/lib/communication/known-email-candidates";

export const MAX_RECORD_DELIVERY_RECIPIENTS = 25;
const BATCH_ID_PREFIX = "record-delivery-";
export const RECORD_DELIVERY_ATTEMPT_TAG = "sce_record_attempt";
export function isRecordDeliveryAttemptId(value: unknown): value is string {
  return typeof value === "string" && /^record-delivery-[a-f0-9]{64}-(?:0[0-9]|1[0-9]|2[0-4])$/.test(value);
}

export function requireRecordAttachmentIds(raw: readonly string[]): string[] {
  if (!Array.isArray(raw) || raw.length > MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE ||
      raw.some(id => typeof id !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(id)) ||
      new Set(raw).size !== raw.length) throw new CommunicationServiceError("INVALID_INPUT", "Bitte die ausgewählten Anhänge prüfen.");
  return [...raw];
}

/** Shared between initial planning and actor-bound status recovery. */
export function recordBatchPrefix(input: {
  tenantId: string; targetType: CommunicationTargetType; targetId: string;
  actorUserId: string; idempotencyKey: string;
}) {
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(input.idempotencyKey) ||
      !input.tenantId || !input.targetId || !input.actorUserId) {
    throw new CommunicationServiceError("INVALID_INPUT", "Ungültige Nachrichtenanforderung.");
  }
  return BATCH_ID_PREFIX + createHash("sha256").update(JSON.stringify([
    input.tenantId, input.targetType, input.targetId, input.actorUserId, input.idempotencyKey,
  ])).digest("hex") + "-";
}

/**
 * A single idempotency key represents a single reviewed message, NOT an
 * individual recipient or a retry. Deterministic message IDs are scoped to
 * the authenticated actor and record, and the recipient ordering is stable.
 */
export function planRecordDelivery(input: {
  tenantId: string; targetType: CommunicationTargetType; targetId: string; actorUserId: string;
  idempotencyKey: string; subject: string; bodyText: string; formattedFrom: string;
  recipients: readonly string[];
  attachmentIds?: readonly string[];
}) {
  if (!input.recipients.length || input.recipients.length > MAX_RECORD_DELIVERY_RECIPIENTS) {
    throw new CommunicationServiceError("INVALID_INPUT", "Ungültige Nachrichtenanforderung.");
  }
  const recipients = input.recipients.map(normalizeCommunicationRecipientEmail);
  if (recipients.some(address => !address)) {
    throw new CommunicationServiceError("INVALID_INPUT", "Empfängeradresse ist ungültig.");
  }
  const sorted = [...new Set(recipients as string[])].sort();
  const attachmentIds = requireRecordAttachmentIds(input.attachmentIds ?? []);
  const batchPrefix = recordBatchPrefix(input);
  return {
    batchPrefix, attachmentIds, subject: input.subject, bodyText: input.bodyText, formattedFrom: input.formattedFrom,
    attempts: sorted.map((email, index) => ({ id: batchPrefix + String(index).padStart(2, "0"), email })),
  };
}

export type RecordDeliveryPlan = ReturnType<typeof planRecordDelivery>;

export type ExistingRecordDeliveryAttempt = {
  id: string; direction: string; channel: string; createdByUserId: string | null; status: string;
  subject: string | null; bodyText: string | null; fromAddress: string | null;
  toAddresses: unknown; provider: string | null; attachmentLinks: readonly unknown[];
};

/** Exact scope and immutable payload match; no partial reuse or silent additional attempts. */
export function matchReservedRecordDelivery(
  plan: RecordDeliveryPlan, actorUserId: string, existing: readonly ExistingRecordDeliveryAttempt[],
) {
  if (existing.length === 0) return { kind: "NOT_RESERVED" as const };
  const byId = new Map(existing.map(row => [row.id, row]));
  if (existing.length !== plan.attempts.length || plan.attempts.some(attempt => {
    const row = byId.get(attempt.id);
    return !row || row.direction !== "OUTBOUND" || row.channel !== "EMAIL" ||
      row.createdByUserId !== actorUserId || row.provider !== "resend" ||
      row.subject !== plan.subject || row.bodyText !== plan.bodyText ||
      row.fromAddress !== plan.formattedFrom ||
      !Array.isArray(row.toAddresses) || row.toAddresses.length !== 1 || row.toAddresses[0] !== attempt.email ||
      row.attachmentLinks.length !== plan.attachmentIds.length ||
      row.attachmentLinks.some((link, index) => {
        if (!link || typeof link !== "object" || !("attachmentId" in link) || !("sortOrder" in link)) return true;
        return link.attachmentId !== plan.attachmentIds[index] || link.sortOrder !== index;
      });
  })) {
    return { kind: "CONFLICT" as const };
  }
  return {
    kind: "RESERVED" as const,
    attempts: plan.attempts.map(attempt => ({
      id: attempt.id,
      recipient: attempt.email,
      status: byId.get(attempt.id)!.status,
    })),
  };
}


