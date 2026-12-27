import "server-only";
import { communicationIsDraftOnly, ACCEPTANCE_DRAFT_ONLY_NOTICE } from "@/lib/communication/acceptance-draft-policy";
import { CommunicationServiceError } from "@/lib/communication/errors";
import { isCurrentRecordSender, resolveVerifiedRecordSender } from "@/lib/communication/record-send-identity";
import { canClaimSponsorRecordDelivery } from "@/lib/communication/sponsor/sponsor-record-delivery-guard";
import { planRecordDelivery, requireRecordAttachmentIds } from "@/lib/communication/record-delivery-plan";
import { dispatchReviewedRecordDeliveryAttempt, type RecordDeliveryTransport, type RecordDocumentDelivery } from "@/lib/communication/record-delivery-dispatch";
import { reviewSponsorRecordMessage, type SponsorRecordMessageReviewInput } from "@/lib/communication/sponsor/sponsor-record-message-review";

/**
 * Unwired adapter for a future explicit dispatch action. Fresh authenticated
 * review immediately before claiming, never use previous browser evidence.
 * Only a trusted server-side caller may supply transport and actor scope.
 * Actual mail and document fan-out remain disabled.
 */
export async function dispatchReservedSponsorRecordAttempt(
  input: SponsorRecordMessageReviewInput & { idempotencyKey: string; attemptId: string; replyToMessageId?: string },
  transport: RecordDeliveryTransport,
  documents?: RecordDocumentDelivery,
) {
  if(communicationIsDraftOnly())throw new CommunicationServiceError("SEND_FORBIDDEN",ACCEPTANCE_DRAFT_ONLY_NOTICE);
  const ids = requireRecordAttachmentIds(input.attachmentIds);
  input = {...input, attachmentIds: ids, selectedEmails: [...input.selectedEmails]};
  const review = ids.length && documents
    ? await reviewSponsorRecordMessage(input,{deferAttachmentValidationToReservation:true})
    : await reviewSponsorRecordMessage(input);
  if (review.kind !== "REVIEWED") return review;
  if ((ids.length && !documents) || ids.length !== review.attachmentIds.length ||
      ids.some((id,index)=>id!==review.attachmentIds[index])) {
    throw new CommunicationServiceError("INVALID_INPUT", "Die gemeinsame Anhangsreservierung ist noch nicht freigegeben.");
  }
  const sender = await resolveVerifiedRecordSender(review.tenantId);
  const scope = {
    tenantId: review.tenantId, targetType: review.targetType, targetId: review.targetId, actorUserId: review.actorUserId,
  };
  const plan = planRecordDelivery({
    ...scope, idempotencyKey: input.idempotencyKey,
    subject: review.subject, bodyText: review.bodyText, formattedFrom: sender.formattedFrom,
    recipients: review.recipients.map(recipient => recipient.email), attachmentIds: ids,
  });
  return dispatchReviewedRecordDeliveryAttempt({
    scope, plan, attemptId: input.attemptId, transport, documents, replyToMessageId:input.replyToMessageId,
    validateTarget: async tx => {
      if (!await canClaimSponsorRecordDelivery(tx, { ...scope, tenantKey: input.tenantKey },
        plan.attempts.map(attempt => attempt.email))) return false;
      return isCurrentRecordSender(tx, scope.tenantId, sender);
    },
  });
}
