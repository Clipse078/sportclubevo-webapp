import "server-only";
import { createHash } from "node:crypto";

type Scope = {tenantId: string; actorUserId: string; targetType: string; targetId: string};
type Upload = {id: string; sanitizedFilename: string; contentType: string; sizeBytes: number; checksumSha256: string};

/**
 * Equality check between server-side scan and first reservation. The receipt
 * grants no permission and is never accepted from client input. Bind the
 * canonical audience without storing addresses in upload metadata or audit.
 * Each actual message gets its own independent delivery stamp afterwards.
 */
export function recordUploadScope(scope: Scope, addresses: readonly string[], file: Upload) {
  const snapshot = [
    scope.tenantId, scope.actorUserId, scope.targetType, scope.targetId, [...addresses].sort(),
    file.id, file.sanitizedFilename, file.contentType, file.sizeBytes, file.checksumSha256,
  ];
  return {recordUploadV1: createHash("sha256").update(JSON.stringify(snapshot)).digest("hex")};
}

export function matchesRecordUploadScope(value: unknown, scope: Scope, addresses: readonly string[], file: Upload) {
  return !!value && typeof value === "object" && !Array.isArray(value) &&
    Object.keys(value).length === 1 && "recordUploadV1" in value &&
    value.recordUploadV1 === recordUploadScope(scope, addresses, file).recordUploadV1;
}
