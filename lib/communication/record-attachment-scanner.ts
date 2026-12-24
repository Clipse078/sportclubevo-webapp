import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { MAX_COMMUNICATION_ATTACHMENT_SIZE_BYTES } from "./attachment-constants";
import type { WorkspaceMalwareScannerProviderResult } from "@/lib/workspace/malware-scan/scanner-provider";

/** Trusted server integration only. Reuse the scanner outcome contract but
 * never misrepresent a message attachment as a workspace document version.
 * The adapter must authenticate its service and return a digest calculated
 * over the bytes it actually scanned. No production adapter is installed. */
export type RecordByteScanner = {
  readonly providerId: string;
  scan(input: { bytes: Uint8Array; contentType: string; requestId: string; signal: AbortSignal }):
    Promise<WorkspaceMalwareScannerProviderResult & { requestId: string; checksumSha256: string }>;
};

const scanTimeoutMs = 30_000;

export function validScannerId(id: unknown): id is string {
  return typeof id === "string" && /^[a-zA-Z0-9_-]{1,64}$/.test(id) && id.toLowerCase() !== "unconfigured";
}

export async function scanBytes(scanner: RecordByteScanner, providerId: string, bytes: Uint8Array, contentType: string, checksum: string) {
  // The shared boundary must not rely on every future caller having fetched
  // and checked the same immutable snapshot. Never expose unbounded or
  // substituted bytes to a scanner, even if it echoes the expected digest.
  if (!validScannerId(providerId) || scanner.providerId !== providerId ||
      !(bytes instanceof Uint8Array) || bytes.byteLength < 1 ||
      bytes.byteLength > MAX_COMMUNICATION_ATTACHMENT_SIZE_BYTES ||
      typeof contentType !== "string" || contentType.length > 200 ||
      !/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(contentType) ||
      typeof checksum !== "string" || !/^[a-f0-9]{64}$/.test(checksum)) return null;
  // Snapshot before the asynchronous provider call. A future caller may
  // reuse or mutate its buffer while the trusted scanner is working.
  const snapshot = Uint8Array.from(bytes);
  if (createHash("sha256").update(snapshot).digest("hex") !== checksum) return null;
  const requestId = randomUUID();
  const controller = new AbortController();
  const deadline = Date.now() + scanTimeoutMs;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<null>(resolve => {
      timer = setTimeout(() => { controller.abort(); resolve(null); },scanTimeoutMs);
    });
    const evidence = await Promise.race([
      timeout, scanner.scan({bytes:snapshot,contentType,requestId,signal:controller.signal}),
    ]);
    if (!evidence || Date.now() >= deadline || evidence.requestId !== requestId ||
        scanner.providerId !== providerId || evidence.providerId !== providerId || evidence.checksumSha256 !== checksum) return null;
    return evidence.outcome;
  } finally {
    clearTimeout(timer);
  }
}

export function recordScanState(result: "CLEAN" | "INFECTED" | "UNSCANNABLE") {
  return result === "CLEAN"
    ? {lifecycleStatus:"READY",scanStatus:"CLEAN"} as const
    : {lifecycleStatus:"QUARANTINED",scanStatus:result === "INFECTED" ? "QUARANTINED" : "FAILED"} as const;
}
