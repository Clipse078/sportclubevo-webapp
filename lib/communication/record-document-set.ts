import "server-only";
import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { isCanonicalReadyAttachment, type AttachmentSnapshot } from "@/lib/communication/attachment-integrity";
import { MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE, MAX_COMMUNICATION_ATTACHMENT_TOTAL_BYTES } from "@/lib/communication/attachment-constants";

export type RecordDocument = AttachmentSnapshot & {
  id: string; createdByUserId: string | null; sourceType: string;
};
export type DocumentBinding = {
  tenantId: string; targetType: string; targetId: string; actorUserId: string;
  attemptId: string; recipient: string; replyTo: string;
};

export const documentLinkSelection = {
  orderBy: { sortOrder: "asc" },
  take: MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE + 1,
  select: {
    tenantId: true, messageId: true, sortOrder: true, attachmentId: true,
    attachment: { select: {
      id: true, tenantId: true, storageKey: true, sanitizedFilename: true, contentType: true,
      sizeBytes: true, checksumSha256: true, lifecycleStatus: true, scanStatus: true,
      sourceType: true, createdByUserId: true,
    } },
  },
} as const;

/** Versioned, non-display metadata. The legacy list reader ignores objects.
 * Scope and ordered file identities are frozen at reservation. No file bytes,
 * private paths, email addresses or reply capabilities in the stored value. */
export function documentStamp(scope: DocumentBinding, files: readonly RecordDocument[]) {
  const canonical = [
    scope.tenantId, scope.targetType, scope.targetId, scope.actorUserId,
    scope.attemptId, scope.recipient, scope.replyTo,
    files.map(file => [file.id, file.sourceType, file.sanitizedFilename,
      file.contentType, file.sizeBytes, file.checksumSha256]),
  ];
  return {recordDocumentSetV1: createHash("sha256").update(JSON.stringify(canonical)).digest("hex")};
}

export function matchesDocumentStamp(raw: unknown, scope: DocumentBinding, files: readonly RecordDocument[]) {
  if (!files.length) return raw == null;
  return !!raw && typeof raw === "object" && !Array.isArray(raw) && Object.keys(raw).length === 1 &&
    "recordDocumentSetV1" in raw && raw.recordDocumentSetV1 === documentStamp(scope,files).recordDocumentSetV1;
}

export function readBoundDocuments(scope: DocumentBinding, raw: unknown, links: readonly {
  tenantId: string; messageId: string; attachmentId: string; sortOrder: number; attachment: RecordDocument;
}[]): RecordDocument[] | null {
  if (links.length > MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE) return null;
  const files: RecordDocument[] = [];
  const seen = new Set<string>();
  let total = 0;
  for (const link of links) {
    const file = link.attachment;
    if (!file || link.tenantId !== scope.tenantId || link.messageId !== scope.attemptId ||
        link.attachmentId !== file.id || link.sortOrder !== files.length || seen.has(file.id) ||
        file.createdByUserId !== scope.actorUserId ||
        (file.sourceType !== "UPLOAD" && file.sourceType !== "WORKSPACE_DOCUMENT_VERSION") ||
        !isCanonicalReadyAttachment(file,scope.tenantId,file.id)) return null;
    total += file.sizeBytes;
    if (total > MAX_COMMUNICATION_ATTACHMENT_TOTAL_BYTES) return null;
    seen.add(file.id);
    files.push(file);
  }
  return matchesDocumentStamp(raw,scope,files) ? files : null;
}

/** Recheck each exact association and reject extras in the conditional write.
 * Unique message/file and message/ordinal constraints preclude duplicates. */
export function boundDocumentWhere(scope: DocumentBinding, files: readonly RecordDocument[]): Prisma.CommunicationMessageWhereInput {
  if (!files.length) return {attachmentLinks:{none:{}}};
  const expected: Prisma.CommunicationMessageAttachmentWhereInput[] = files.map((file,sortOrder)=>({
    tenantId: scope.tenantId, messageId: scope.attemptId, attachmentId: file.id, sortOrder,
    attachment: {is:{
      tenantId:scope.tenantId, createdByUserId:scope.actorUserId, id:file.id,
      sourceType:file.sourceType === "UPLOAD" ? "UPLOAD" : "WORKSPACE_DOCUMENT_VERSION",
      storageKey:file.storageKey, sanitizedFilename:file.sanitizedFilename, contentType:file.contentType,
      sizeBytes:file.sizeBytes, checksumSha256:file.checksumSha256,
      lifecycleStatus:"READY", scanStatus:file.scanStatus === "CLEAN" ? "CLEAN" : "PENDING",
    }},
  }));
  return {
    attachments:{equals:documentStamp(scope,files)},
    attachmentLinks:{every:{OR:expected}},
    AND:expected.map(some=>({attachmentLinks:{some}})),
  };
}
