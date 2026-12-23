import "server-only";
import { CommunicationServiceError } from "@/lib/communication/errors";
import { isCurrentRecordSender, resolveVerifiedRecordSender } from "@/lib/communication/record-send-identity";
import { canClaimSponsorRecordDelivery } from "@/lib/communication/sponsor/sponsor-record-delivery-guard";
import { planRecordDelivery } from "@/lib/communication/record-delivery-plan";
import { dispatchReviewedRecordDeliveryAttempt, type RecordDeliveryTransport } from "@/lib/communication/record-delivery-dispatch";
import { reviewSponsorRecordMessage, type SponsorRecordMessageReviewInput } from "@/lib/communication/sponsor/sponsor-record-message-review";

/**
 * Unwired adapter for a future explicit dispatch action. Fresh authenticated
 * review immediately before claiming, never use previous browser evidence.
 * Only a trusted server-side caller may supply transport and actor scope.
 * Actual mail and document fan-out remain disabled.
 */
export async function dispatchReservedSponsorRecordAttempt(
  input: SponsorRecordMessageReviewInput & { idempotencyKey: string; attemptId: string },
  transport: RecordDeliveryTransport,
) {
  const review = await reviewSponsorRecordMessage(input);
  if (review.kind !== "REVIEWED") return review;
  if (review.attachmentIds.length) {
    throw new CommunicationServiceError("INVALID_INPUT", "Die gemeinsame Anhangsreservierung ist noch nicht freigegeben.");
  }
  const sender = await resolveVerifiedRecordSender(review.tenantId);
  const scope = {
    tenantId: review.tenantId, targetType: review.targetType, targetId: review.targetId, actorUserId: review.actorUserId,
  };
  const plan = planRecordDelivery({
    ...scope, idempotencyKey: input.idempotencyKey,
    subject: review.subject, bodyText: review.bodyText, formattedFrom: sender.formattedFrom,
    recipients: review.recipients.map(recipient => recipient.email),
  });
  return dispatchReviewedRecordDeliveryAttempt({
    scope, plan, attemptId: input.attemptId, transport,
    validateTarget: async tx => {
      if (!await canClaimSponsorRecordDelivery(tx, { ...scope, tenantKey: input.tenantKey },
        plan.attempts.map(attempt => attempt.email))) return false;
      return isCurrentRecordSender(tx, scope.tenantId, sender);
    },
  });
}
