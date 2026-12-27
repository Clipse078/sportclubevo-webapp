import { privateRouteSafeFilename } from "@/lib/communication/record-route-privacy";
import { isCanonicalReadyAttachment, readVerifiedCommunicationAttachment } from "@/lib/communication/attachment-integrity";
import { logAction } from "@/lib/audit/log-action";
import {
  communicationAttachmentStorage,
  type CommunicationAttachmentStorage,
} from "@/lib/communication/attachment-storage";
import {
  CommunicationAttachmentServiceError,
} from "@/lib/communication/attachment-service";
import { authorizeCommunicationAttachmentAccess } from "@/lib/communication/attachment-authorization";
import { isCommunicationAttachmentPreviewSupported } from "@/lib/communication/attachment-preview-policy";

export type DownloadCommunicationAttachmentResult = {
  stream: ReadableStream<Uint8Array>;
  filename: string;
  contentType: string;
  sizeBytes: number;
  inline: boolean;
};

export async function downloadCommunicationAttachment(input: {
  tenantId: string;
  tenantKey?: string;
  actorUserId: string;
  attachmentId: string;
  disposition?: "attachment" | "inline";
  storage?: CommunicationAttachmentStorage;
}): Promise<DownloadCommunicationAttachmentResult> {
  const attachment = await authorizeCommunicationAttachmentAccess({
    tenantId: input.tenantId,
    tenantKey: input.tenantKey,
    actorUserId: input.actorUserId,
    attachmentId: input.attachmentId,
  });

  // Authorize first, then reject an invalid immutable private object locator.
  if (attachment.id !== input.attachmentId.trim() ||
      !isCanonicalReadyAttachment(attachment, input.tenantId.trim(), attachment.id)) {
    throw new CommunicationAttachmentServiceError(
      "ATTACHMENT_UNAVAILABLE", "Der Anhang ist nicht zum Download freigegeben.",
    );
  }

  const inlineRequested = input.disposition === "inline";
  if (inlineRequested && !isCommunicationAttachmentPreviewSupported(attachment.contentType)) {
    throw new CommunicationAttachmentServiceError(
      "INVALID_INPUT",
      "Für diesen Dateityp ist keine Vorschau verfügbar.",
    );
  }

  let bytes: Uint8Array;
  try {
    bytes = await readVerifiedCommunicationAttachment(input.storage ?? communicationAttachmentStorage, attachment);
  } catch {
    throw new CommunicationAttachmentServiceError(
      "STORAGE_FAILED",
      "Der Anhang konnte nicht geladen werden.",
    );
  }

  const fresh=await authorizeCommunicationAttachmentAccess({
    tenantId:input.tenantId,tenantKey:input.tenantKey,actorUserId:input.actorUserId,attachmentId:input.attachmentId,
  });
  if (fresh.id!==attachment.id || !isCanonicalReadyAttachment(fresh,input.tenantId.trim(),attachment.id) ||
      fresh.storageKey!==attachment.storageKey || fresh.sizeBytes!==attachment.sizeBytes ||
      fresh.checksumSha256!==attachment.checksumSha256 || fresh.contentType!==attachment.contentType ||
      fresh.sanitizedFilename!==attachment.sanitizedFilename) {
    throw new CommunicationAttachmentServiceError("ATTACHMENT_UNAVAILABLE","Der Anhang ist nicht zum Download freigegeben.");
  }
  const filename = privateRouteSafeFilename(attachment.sanitizedFilename);
  await logAction({
    tenantId: input.tenantId,
    actorUserId: input.actorUserId,
    moduleKey: "communication",
    entityType: "CommunicationAttachment",
    entityId: attachment.id,
    action: inlineRequested
      ? "COMMUNICATION_ATTACHMENT_PREVIEWED"
      : "COMMUNICATION_ATTACHMENT_DOWNLOADED",
    afterJson: {
      filename,
      contentType: attachment.contentType,
      sizeBytes: attachment.sizeBytes,
    },
  });

  return {
    stream: new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(bytes); controller.close(); } }),
    filename,
    contentType: attachment.contentType,
    sizeBytes: attachment.sizeBytes,
    inline: inlineRequested,
  };
}

