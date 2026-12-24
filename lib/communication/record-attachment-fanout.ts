import "server-only";
import { matchesRecordUploadScope } from "./record-upload-scope";
import { containsReplyRoute } from "./record-route-privacy";
import type { RecordDocument } from "@/lib/communication/record-document-set";
import type { CommunicationTargetType, Prisma } from "@prisma/client";
import { isCanonicalReadyAttachment } from "@/lib/communication/attachment-integrity";
import { MAX_COMMUNICATION_ATTACHMENT_TOTAL_BYTES } from "@/lib/communication/attachment-constants";
import { MAX_RECORD_DELIVERY_RECIPIENTS, isRecordDeliveryAttemptId, requireRecordAttachmentIds, type RecordDeliveryPlan } from "@/lib/communication/record-delivery-plan";
import { CommunicationServiceError } from "@/lib/communication/errors";

type RecordScope = {
  tenantId: string;
  actorUserId: string;
  targetType: CommunicationTargetType;
  targetId: string;
};
type Mode = "NEW" | "RESERVED";

const unavailable = () => new CommunicationServiceError("INVALID_INPUT", "Mindestens ein Anhang ist nicht mehr für diese Nachricht verfügbar.");

/**
 * Validate a complete fan-out inside the caller's serializable reservation or
 * claim transaction, after fresh record-specific role and recipient checks.
 * Do not filter links by tenant: a foreign or unrelated link is a conflict,
 * not a reason to silently omit bytes. Only uploader-owned, canonical private
 * uploads/document snapshots are eligible. No inbound/signature/generated or
 * pre-existing cross-context links, including ClubMeldung.
 *
 * For a new reservation the returned data can be created only in the same
 * transaction that creates the new messages. For replay the exact recipient
 * batch must already carry every link; never append partial fan-out.
 * Does not itself mutate data or authorize delivery.
 */
export async function inspectRecordAttachmentFanout(
  tx: Prisma.TransactionClient,
  scope: RecordScope,
  plan: Pick<RecordDeliveryPlan, "batchPrefix" | "attempts">,
  attachmentIds: readonly string[],
  mode: Mode,
  inspected?: (files: readonly RecordDocument[]) => void,
) {
  const ids = requireRecordAttachmentIds(attachmentIds);
  if (!ids.length) return { linksToCreate: [] };
  if (!scope.tenantId || !scope.actorUserId || !scope.targetId ||
      !plan.attempts.length || plan.attempts.length > MAX_RECORD_DELIVERY_RECIPIENTS ||
      new Set(plan.attempts.map(attempt=>attempt.id)).size !== plan.attempts.length ||
      plan.attempts.some(attempt=>!isRecordDeliveryAttemptId(attempt.id) || !attempt.id.startsWith(plan.batchPrefix))) {
    throw unavailable();
  }

  const rows = await tx.communicationAttachment.findMany({
    where: { tenantId: scope.tenantId, id: { in: ids } },
    take: ids.length + 1,
    select: {
      id: true, tenantId: true, createdByUserId: true, sourceType: true, ingestionMetadata: true,
      storageKey: true, sanitizedFilename: true, contentType: true,
      lifecycleStatus: true, scanStatus: true, sizeBytes: true, checksumSha256: true,
      _count: { select: {
        communicationCenterMessageLinks: true, platformCommunicationLinks: true,
        personalSignatureAssetLinks: true, clubMeldungLinks: true,
      } },
      messageLinks: {
        take: MAX_RECORD_DELIVERY_RECIPIENTS + 1,
        select: {
          tenantId: true, messageId: true, sortOrder: true,
          message: { select: {
            tenantId: true, createdByUserId: true, direction: true, channel: true, provider: true, toAddresses: true,
            thread: { select: { tenantId: true, targetType: true, targetId: true } },
          } },
        },
      },
    },
  });
  const byId = new Map(rows.map(row=>[row.id,row]));
  if (rows.length !== ids.length || byId.size !== ids.length) throw unavailable();
  const attemptById = new Map(plan.attempts.map(attempt=>[attempt.id,attempt]));
  let totalBytes = 0;
  const linksToCreate: Prisma.CommunicationMessageAttachmentCreateManyInput[] = [];
  for (const [sortOrder,id] of ids.entries()) {
    const row = byId.get(id);
    if (!row || row.createdByUserId !== scope.actorUserId ||
        (row.sourceType !== "UPLOAD" && row.sourceType !== "WORKSPACE_DOCUMENT_VERSION") ||
        !isCanonicalReadyAttachment(row, scope.tenantId, id) || containsReplyRoute(row.sanitizedFilename) ||
        Object.values(row._count).some(count=>count!==0)) throw unavailable();
    totalBytes += row.sizeBytes;
    if (totalBytes > MAX_COMMUNICATION_ATTACHMENT_TOTAL_BYTES) throw unavailable();

    if (mode === "NEW") {
      // Never pin a still-pending file to new record messages. Existing
      // reservations remain readable. Dispatch rechecks CLEAN independently.
      if (row.scanStatus !== "CLEAN" || row.messageLinks.length) throw unavailable();
      // Only the sponsor upload scanner can currently produce this evidence.
      // Workspace snapshots require a separate source-access check before
      // they can enter new sponsor batches. Never rebind a generic upload.
      if (scope.targetType === "SPONSOR_ORGANISATION" &&
          (row.sourceType !== "UPLOAD" || !matchesRecordUploadScope(
            row.ingestionMetadata, scope, plan.attempts.map(attempt => attempt.email), row,
          ))) throw unavailable();
      for (const attempt of plan.attempts) {
        linksToCreate.push({ tenantId:scope.tenantId,messageId:attempt.id,attachmentId:id,sortOrder });
      }
    } else {
      if (row.messageLinks.length !== plan.attempts.length ||
          new Set(row.messageLinks.map(link=>link.messageId)).size !== plan.attempts.length) throw unavailable();
      for (const link of row.messageLinks) {
        const attempt = attemptById.get(link.messageId);
        const message = link.message;
        if (!attempt || link.tenantId !== scope.tenantId || link.sortOrder !== sortOrder ||
            message.tenantId !== scope.tenantId || message.createdByUserId !== scope.actorUserId ||
            message.direction !== "OUTBOUND" || message.channel !== "EMAIL" || message.provider !== "resend" ||
            !Array.isArray(message.toAddresses) || message.toAddresses.length !== 1 || message.toAddresses[0] !== attempt.email ||
            message.thread.tenantId !== scope.tenantId || message.thread.targetType !== scope.targetType ||
            message.thread.targetId !== scope.targetId) throw unavailable();
      }
    }
  }
  // Only the trusted transaction caller receives these private snapshots.
  inspected?.(ids.map(id=>byId.get(id)!));
  return { linksToCreate };
}
