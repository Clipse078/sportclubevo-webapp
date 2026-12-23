import "server-only";
import { createHash } from "node:crypto";
import { MAX_COMMUNICATION_ATTACHMENT_SIZE_BYTES } from "@/lib/communication/attachment-constants";
import { getCommunicationStorageKey, type CommunicationAttachmentStorage } from "@/lib/communication/attachment-storage";

export type AttachmentSnapshot = {
  tenantId: string; storageKey: string; sanitizedFilename: string; contentType: string;
  sizeBytes: number; checksumSha256: string; lifecycleStatus: string; scanStatus: string;
};

/** Same immutable snapshot policy for record delivery and private previews.
 * Keep legacy READY/PENDING usable while no scanner is integrated; this is
 * content integrity, not a claim of malware safety. */
export function isCanonicalReadyAttachment(attachment: AttachmentSnapshot, tenantId: string, attachmentId: string): boolean {
  if (attachment.tenantId !== tenantId || attachment.lifecycleStatus !== "READY" ||
      (attachment.scanStatus !== "CLEAN" && attachment.scanStatus !== "PENDING") ||
      !Number.isSafeInteger(attachment.sizeBytes) || attachment.sizeBytes <= 0 ||
      attachment.sizeBytes > MAX_COMMUNICATION_ATTACHMENT_SIZE_BYTES ||
      !/^[a-f0-9]{64}$/.test(attachment.checksumSha256)) return false;
  try {
    return attachment.storageKey === getCommunicationStorageKey({
      tenantId, attachmentId, filename: attachment.sanitizedFilename,
    });
  } catch {
    return false;
  }
}

/**
 * Do not expose any private bytes before the immutable snapshot is verified.
 * Preallocate at most the canonical 10 MiB attachment limit, with no unbounded
 * chunk accumulation. The provider response-body read is time bounded.
 */
async function readVerifiedBytes(stream: ReadableStream<Uint8Array>, size: number, checksum: string) {
  const reader = stream.getReader();
  const bytes = new Uint8Array(size);
  let offset = 0;
  let expired = false;
  const timeout = setTimeout(() => {
    expired = true;
    void reader.cancel().catch(() => undefined);
  }, 15_000);
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (expired) throw new Error("Stored snapshot timed out.");
      if (done) break;
      if (!(value instanceof Uint8Array) || value.byteLength > size - offset) {
        throw new Error("Stored snapshot exceeds expected length.");
      }
      bytes.set(value, offset);
      offset += value.byteLength;
    }
    if (offset !== size || createHash("sha256").update(bytes).digest("hex") !== checksum) {
      throw new Error("Stored snapshot integrity mismatch.");
    }
    return bytes;
  } catch (error) {
    void reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    clearTimeout(timeout);
    reader.releaseLock();
  }
}

/** Caller verifies the complete snapshot and access scope before this read. */
export async function readVerifiedCommunicationAttachment(storage: CommunicationAttachmentStorage, attachment: AttachmentSnapshot) {
  const download = await storage.download({
    storageKey: attachment.storageKey,
    filename: attachment.sanitizedFilename,
    contentType: attachment.contentType,
  });
  if (download.sizeBytes !== attachment.sizeBytes) {
    void download.stream.cancel().catch(() => undefined);
    throw new Error("Stored snapshot size mismatch.");
  }
  return readVerifiedBytes(download.stream, attachment.sizeBytes, attachment.checksumSha256);
}
