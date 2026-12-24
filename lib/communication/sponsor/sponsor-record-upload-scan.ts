import "server-only";
import { recordUploadScope } from "../record-upload-scope";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import type { CommunicationAttachmentStorage } from "../attachment-storage";
import { isCanonicalAttachmentIdentity, readVerifiedCommunicationAttachment } from "../attachment-integrity";
import { scanBytes, recordScanState, validScannerId, type RecordByteScanner } from "../record-attachment-scanner";
import { containsReplyRoute } from "../record-route-privacy";
import { canClaimSponsorRecordDelivery } from "./sponsor-record-delivery-guard";
import { SPONSOR_CONTEXT_MAX_EXPLICIT_RECIPIENTS } from "./sponsor-context-recipient-selection";

type Target = {
  tenantId: string; tenantKey: string; actorUserId: string; targetId: string;
  attachmentId: string; selectedEmails: readonly string[];
};
type Result = "CLEARED" | "BLOCKED" | "UNAVAILABLE" | "RETRY";

/** Internal pre-reservation scan. Actor and tenant come from authenticated
 * server context. Only unlinked uploads by this actor are eligible. No
 * workspace, signature or inbound files, and no mailbox or send operation.
 * Clearance binds bytes to this audience and sponsor. The reservation
 * must authorize again. */
export async function scanSponsorRecordUpload(
  target: Target, storage: CommunicationAttachmentStorage, scanner?: RecordByteScanner,
): Promise<Result> {
  const providerId = scanner?.providerId;
  if (!scanner || !validScannerId(providerId) ||
      ![target.tenantId,target.tenantKey,target.actorUserId,target.targetId,target.attachmentId].every(
        id => typeof id === "string" && /^[A-Za-z0-9_-]{1,128}$/.test(id)) ||
      !Array.isArray(target.selectedEmails) || !target.selectedEmails.length ||
      target.selectedEmails.length > SPONSOR_CONTEXT_MAX_EXPLICIT_RECIPIENTS ||
      target.selectedEmails.some(email=>typeof email !== "string" || email.length > 320 || containsReplyRoute(email))) {
    return "UNAVAILABLE";
  }
  const {tenantId,tenantKey,actorUserId,targetId,attachmentId} = target;
  const recipients = [...target.selectedEmails];
  const authorize = (tx: Prisma.TransactionClient) =>
    canClaimSponsorRecordDelivery(tx,{tenantId,tenantKey,actorUserId,targetId},recipients);
  const where = {
    id:attachmentId, tenantId, createdByUserId:actorUserId, sourceType:"UPLOAD",
    // Do not overwrite existing upload provenance or another scan's receipt.
    ingestionMetadata:{equals:Prisma.DbNull},
    sourceDocumentId:null, sourceDocumentVersionId:null, lifecycleStatus:"READY", scanStatus:"PENDING",
    messageLinks:{none:{}}, platformCommunicationLinks:{none:{}}, communicationCenterMessageLinks:{none:{}},
    personalSignatureAssetLinks:{none:{}}, clubMeldungLinks:{none:{}},
  } satisfies Prisma.CommunicationAttachmentWhereInput;
  try {
    const row = await prisma.$transaction(async tx => {
      if (!await authorize(tx)) return null;
      return tx.communicationAttachment.findFirst({where, select:{
        id:true,tenantId:true,createdByUserId:true,sourceType:true,storageKey:true,sanitizedFilename:true,
        contentType:true,sizeBytes:true,checksumSha256:true,lifecycleStatus:true,scanStatus:true,ingestionMetadata:true,
      }});
    },{isolationLevel:"Serializable"});
    if (!row || row.ingestionMetadata !== null || row.id !== attachmentId || row.createdByUserId !== actorUserId || row.sourceType !== "UPLOAD" ||
        row.scanStatus !== "PENDING" || row.lifecycleStatus !== "READY" ||
        !isCanonicalAttachmentIdentity(row,tenantId,attachmentId) || containsReplyRoute(row.sanitizedFilename)) {
      return "UNAVAILABLE";
    }
    const bytes = await readVerifiedCommunicationAttachment(storage,row);
    const verdict = await scanBytes(scanner,providerId,bytes,row.contentType,row.checksumSha256);
    if (verdict !== "CLEAN" && verdict !== "INFECTED" && verdict !== "UNSCANNABLE") return "RETRY";
    const state = recordScanState(verdict);
    return await prisma.$transaction(async tx => {
      if (!await authorize(tx)) return "UNAVAILABLE" as const;
      const changed = await tx.communicationAttachment.updateMany({
        where:{...where,storageKey:row.storageKey,sanitizedFilename:row.sanitizedFilename,
          contentType:row.contentType,sizeBytes:row.sizeBytes,checksumSha256:row.checksumSha256},
        data: verdict === "CLEAN" ? {
          ...state,
          ingestionMetadata: recordUploadScope({
            tenantId, actorUserId, targetType:"SPONSOR_ORGANISATION", targetId,
          }, recipients, row),
        } : state,
      });
      if (changed.count !== 1) return "UNAVAILABLE" as const;
      await writeAuditRecord(tx,{
        tenantId,actorUserId,moduleKey:"communication",entityType:"CommunicationAttachment",
        entityId:attachmentId,action:"RECORD_OUTBOUND_ATTACHMENT_SCANNED",afterJson:{...state,targetId},
      });
      return verdict === "CLEAN" ? "CLEARED" as const : "BLOCKED" as const;
    },{isolationLevel:"Serializable"});
  } catch {
    return "RETRY";
  }
}
