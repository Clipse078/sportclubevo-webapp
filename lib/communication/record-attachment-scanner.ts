import "server-only";
import { randomUUID } from "node:crypto";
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
  if (scanner.providerId !== providerId) return null;
  const requestId = randomUUID();
  const controller = new AbortController();
  const deadline = Date.now() + scanTimeoutMs;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<null>(resolve => {
      timer = setTimeout(() => { controller.abort(); resolve(null); },scanTimeoutMs);
    });
    const evidence = await Promise.race([
      timeout, scanner.scan({bytes,contentType,requestId,signal:controller.signal}),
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
