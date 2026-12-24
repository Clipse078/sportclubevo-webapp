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
  return attachment.lifecycleStatus === "READY" &&
    (attachment.scanStatus === "CLEAN" || attachment.scanStatus === "PENDING") &&
    isCanonicalAttachmentIdentity(attachment, tenantId, attachmentId);
}

/** Identity alone never grants download access. The quarantined scanner must
 * validate the same private path and digest before reading pending bytes. */
export function isCanonicalAttachmentIdentity(attachment: AttachmentSnapshot, tenantId: string, attachmentId: string): boolean {
  if (attachment.tenantId !== tenantId ||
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
 * Internal byte reader only. Callers must verify the checksum or validate
 * new content before exposing bytes.
 * Preallocate at most the canonical 10 MiB attachment limit, with no unbounded
 * chunk accumulation. The provider response-body read is time bounded.
 */
export async function readExactAttachmentBytes(
  stream: ReadableStream<Uint8Array>, size: number, timeoutMs = 15_000,
) {
  if (!Number.isSafeInteger(size) || size < 1 || size > MAX_COMMUNICATION_ATTACHMENT_SIZE_BYTES ||
      !Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > 15_000) {
    void stream.cancel().catch(() => undefined);
    throw new Error("Invalid attachment read budget.");
  }
  const deadline = Date.now() + timeoutMs;
  const reader = stream.getReader();
  const bytes = new Uint8Array(size);
  let offset = 0;
  let expired = false;
  const timeout = setTimeout(() => {
    expired = true;
    void reader.cancel().catch(() => undefined);
  }, timeoutMs);
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (expired || Date.now() >= deadline) throw new Error("Stored snapshot timed out.");
      if (done) break;
      if (!(value instanceof Uint8Array) || value.byteLength > size - offset) {
        throw new Error("Stored snapshot exceeds expected length.");
      }
      bytes.set(value, offset);
      offset += value.byteLength;
    }
    if (offset !== size) {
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
export async function readVerifiedCommunicationAttachment(storage: CommunicationAttachmentStorage, attachment: AttachmentSnapshot, remainingMs = 15_000) {
  return readSnapshot(storage, attachment, remainingMs, false);
}

type PrivateFile = Pick<AttachmentSnapshot, "storageKey" | "sanitizedFilename" | "sizeBytes" | "contentType" | "checksumSha256">;

/** Only for recovering an immutable staged upload. Require the original MIME
 * and content digest. Never return quarantined bytes to the caller. */
export async function verifyStagedAttachment(storage: CommunicationAttachmentStorage, file: PrivateFile, remainingMs: number): Promise<void> {
  await readSnapshot(storage, file, remainingMs, true);
}

async function readSnapshot(storage: CommunicationAttachmentStorage, attachment: PrivateFile, remainingMs: number, strictMime: boolean) {
  // Share one budget across opening storage and consuming the body. The
  // storage adapter has no abort parameter. Cancel a late stream without
  // reading any bytes or waiting for the provider's cancellation callback.
  if (!Number.isFinite(remainingMs) || remainingMs <= 0) throw new Error("Stored snapshot timed out.");
  const budget = Math.min(remainingMs, 15_000);
  const deadline = Date.now() + budget;
  let expired = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const {storageKey, sanitizedFilename, contentType, sizeBytes, checksumSha256} = attachment;
  const opening = storage.download({
    storageKey, filename: sanitizedFilename, contentType,
  }).then(download => {
    if (!expired && Date.now() < deadline) return download;
    void download.stream.cancel().catch(() => undefined);
    return null;
  });
  const timeout = new Promise<null>(resolve => {
    timer = setTimeout(() => { expired = true; resolve(null); }, budget);
  });
  const download = await Promise.race([opening, timeout]).finally(() => clearTimeout(timer));
  if (!download) throw new Error("Stored snapshot timed out.");
  if (strictMime && download.contentType !== contentType) {
    void download.stream.cancel().catch(() => undefined);
    throw new Error("Stored snapshot type mismatch.");
  }
  if (download.sizeBytes !== sizeBytes) {
    void download.stream.cancel().catch(() => undefined);
    throw new Error("Stored snapshot size mismatch.");
  }
  const bytes = await readExactAttachmentBytes(download.stream, sizeBytes, Math.min(budget, deadline - Date.now()));
  if (createHash("sha256").update(bytes).digest("hex") !== checksumSha256) {
    throw new Error("Stored snapshot integrity mismatch.");
  }
  return bytes;
}
