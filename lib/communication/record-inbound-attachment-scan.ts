import "server-only";
import { scanBytes, recordScanState, validScannerId, type RecordByteScanner } from "./record-attachment-scanner";
export type { RecordByteScanner } from "./record-attachment-scanner";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { isCanonicalAttachmentIdentity, readVerifiedCommunicationAttachment } from "./attachment-integrity";
import type { CommunicationAttachmentStorage } from "./attachment-storage";
import { recordInboundAttachmentId } from "./record-inbound-identity";
import { isNativeReplySourceId } from "./record-reply-source";
import { isResendAttachmentProviderId } from "./providers/resend/attachment-cdn-scope";

type ScanTarget = {
  tenantId: string; sponsorId: string; threadId: string; messageId: string; attachmentId: string;
};

type Result = "CLEARED" | "BLOCKED" | "UNAVAILABLE" | "RETRY";
const unavailable = "UNAVAILABLE" as const;

function receiptWhere(target: ScanTarget) {
  const { tenantId, threadId, messageId, sponsorId, attachmentId } = target;
  const link = {
    tenantId, messageId, message: {
      tenantId, threadId, channel:"EMAIL", direction:"INBOUND", status:"RECEIVED",
      provider:"resend", providerEventId:{not:null}, providerMessageId:{not:null},
      thread: { tenantId, targetType:"SPONSOR_ORGANISATION", targetId:sponsorId, tenant:{status:"ACTIVE"} },
    },
  } satisfies Prisma.CommunicationMessageAttachmentWhereInput;
  return {
    id:attachmentId, tenantId, lifecycleStatus:"QUARANTINED", scanStatus:"PENDING", sourceType:"INBOUND",
    createdByUserId:null, sourceDocumentId:null, sourceDocumentVersionId:null,
    // Unique message/attachment pair plus some + every means exactly one link.
    messageLinks:{some:link,every:link}, platformCommunicationLinks:{none:{}},
    communicationCenterMessageLinks:{none:{}}, personalSignatureAssetLinks:{none:{}}, clubMeldungLinks:{none:{}},
  } satisfies Prisma.CommunicationAttachmentWhereInput;
}

/** Internal worker primitive only. No route, scheduled job, or browser call.
 * Never accept a caller-supplied verdict. No network I/O in the transaction.
 * Null/unconfigured/failed evidence leaves the file inaccessible. */
export async function scanQuarantinedRecordAttachment(
  target: ScanTarget, storage: CommunicationAttachmentStorage, scanner?: RecordByteScanner,
): Promise<Result> {
  const providerId = scanner?.providerId;
  if (!scanner || !validScannerId(providerId) ||
      !target.tenantId || !target.sponsorId || !target.threadId ||
      !isNativeReplySourceId(target.messageId) || !/^inbound-[a-f0-9]{64}$/.test(target.attachmentId)) return unavailable;
  target = { ...target };
  const where = receiptWhere(target);
  const sponsor = { where: {tenantId:target.tenantId, id:target.sponsorId}, select:{id:true} };
  try {
    const row = await prisma.communicationAttachment.findFirst({
      where, select: {
        id:true, tenantId:true, storageKey:true, sanitizedFilename:true, contentType:true, sizeBytes:true,
        checksumSha256:true, lifecycleStatus:true, scanStatus:true, ingestionMetadata:true,
      },
    });
    if (!row || row.id !== target.attachmentId || row.lifecycleStatus !== "QUARANTINED" ||
        row.scanStatus !== "PENDING" || !isCanonicalAttachmentIdentity(row,target.tenantId,row.id)) return unavailable;
    const meta = row.ingestionMetadata;
    if (!meta || typeof meta !== "object" || Array.isArray(meta) || Object.keys(meta).length !== 4 ||
        meta.provider !== "resend" || meta.inboundMessageId !== target.messageId ||
        !isResendAttachmentProviderId(meta.providerMessageId) || !isResendAttachmentProviderId(meta.providerAttachmentId) ||
        recordInboundAttachmentId(target,meta.providerMessageId,meta.providerAttachmentId) !== row.id) return unavailable;
    const { providerMessageId, providerAttachmentId } = meta;
    const source = { where: { id:target.messageId, ...where.messageLinks.some.message, providerMessageId }, select:{id:true} };
    if (!await prisma.sponsorOrganisation.findFirst(sponsor) || !await prisma.communicationMessage.findFirst(source)) {
      return unavailable;
    }
    const bytes = await readVerifiedCommunicationAttachment(storage,row);
    const result = await scanBytes(scanner,providerId,bytes,row.contentType,row.checksumSha256);
    if (result !== "CLEAN" && result !== "INFECTED" && result !== "UNSCANNABLE") return "RETRY";
    const state = recordScanState(result);
    return await prisma.$transaction(async tx => {
      if (!await tx.sponsorOrganisation.findFirst(sponsor) || !await tx.communicationMessage.findFirst(source)) {
        return unavailable;
      }
      const changed = await tx.communicationAttachment.updateMany({
        where: { ...where, storageKey:row.storageKey, sanitizedFilename:row.sanitizedFilename,
          sizeBytes:row.sizeBytes, contentType:row.contentType, checksumSha256:row.checksumSha256,
          ingestionMetadata:{equals:{provider:"resend", inboundMessageId:target.messageId,
            providerMessageId, providerAttachmentId}},
        },
        data:state,
      });
      if (changed.count !== 1) return unavailable;
      await writeAuditRecord(tx,{
        tenantId:target.tenantId, actorUserId:null, moduleKey:"communication",
        entityType:"CommunicationAttachment",entityId:row.id,action:"RECORD_INBOUND_ATTACHMENT_SCANNED",
        afterJson:{...state, messageId:target.messageId},
      });
      return result === "CLEAN" ? "CLEARED" as const : "BLOCKED" as const;
    },{isolationLevel:"Serializable"});
  } catch {
    return "RETRY";
  }
}
