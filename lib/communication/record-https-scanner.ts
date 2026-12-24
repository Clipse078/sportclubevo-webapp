import "server-only";
import type { RecordByteScanner } from "./record-attachment-scanner";
import { createHash } from 'node:crypto';

import {MAX_COMMUNICATION_ATTACHMENT_SIZE_BYTES as MAX_BYTES} from "./attachment-constants";
const MAX_REPLY = 4096;
const PATH = '/v1/scan';
const PROVIDER = 'clamav-private';
const sha256 = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

type Evidence = {providerId: string; requestId: string; checksumSha256: string} & (
  {outcome:'CLEAN'} | {outcome:'INFECTED'} | {outcome:'UNSCANNABLE'; reasonClass:string} | {outcome:'FAILED'; errorClass:string}
);

// Server-owned configuration only. Never build the scanner URL from file, tenant or request data.
export function createRecordHttpsScanner(config: {origin?:string; token?:string}, request: typeof fetch = fetch): RecordByteScanner | undefined {
  const {origin,token} = config;
  if (!origin || !token || !/^[A-Za-z0-9_-]{43,128}$/.test(token)) return undefined;
  let endpoint: URL;
  try {
    endpoint = new URL(origin);
    if (endpoint.protocol !== 'https:' || endpoint.username || endpoint.password || endpoint.pathname !== '/' || endpoint.search || endpoint.hash) return undefined;
    endpoint.pathname = PATH;
  } catch { return undefined; }
  return {
    providerId: PROVIDER,
    async scan(input:{bytes:Uint8Array;contentType:string;requestId:string;signal:AbortSignal}):Promise<Evidence> {
      const {bytes,requestId,signal} = input;
      const checksumSha256 = bytes.byteLength <= MAX_BYTES ? sha256(bytes) : '';
      const rejected = ():Evidence => ({providerId:PROVIDER,requestId,checksumSha256,outcome:'FAILED',errorClass:'SCAN_SERVICE_UNAVAILABLE'});
      if (signal.aborted || bytes.byteLength < 1 || bytes.byteLength > MAX_BYTES || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(requestId)) return rejected();
      try {
        const r = await request(endpoint.toString(), {
          method:'POST', redirect:'error', cache:'no-store', credentials:'omit', referrerPolicy:'no-referrer', signal,
          headers:{authorization:`Bearer ${token}`,'content-type':'application/octet-stream','x-scan-request-id':requestId},
          body:new Uint8Array(bytes)
        });
        if (r.status !== 200 || r.redirected || !r.body || !/^application\/json(?:;|$)/i.test(r.headers.get('content-type') ?? '')) {
          void r.body?.cancel().catch(()=>undefined); return rejected();
        }
        const reader = r.body.getReader();
        const chunks:Uint8Array[] = [];
        let length = 0;
        try {
          while (true) {
            const next = await reader.read();
            if (next.done) break;
            length += next.value.byteLength;
            if (length > MAX_REPLY) { void reader.cancel().catch(()=>undefined); return rejected(); }
            chunks.push(next.value);
          }
        } finally { reader.releaseLock(); }
        const result:unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (!result || typeof result !== 'object' || Array.isArray(result)) return rejected();
        const v = result as Record<string,unknown>;
        if (Object.keys(v).sort().join(',') !== 'checksumSha256,outcome,providerId,requestId' || v.providerId !== PROVIDER || v.requestId !== requestId || v.checksumSha256 !== checksumSha256) return rejected();
        if (v.outcome === 'CLEAN' || v.outcome === 'INFECTED') return {providerId:PROVIDER,requestId,checksumSha256,outcome:v.outcome};
        if (v.outcome === 'UNSCANNABLE') return {providerId:PROVIDER,requestId,checksumSha256,outcome:'UNSCANNABLE',reasonClass:'SCAN_ENGINE_LIMIT'};
        return rejected();
      } catch { return rejected(); }
    }
  };
}

/** Only a trusted worker may explicitly opt into the configured provider.
 * No route or scheduler is enabled by importing this module. */
export function configuredRecordByteScanner(env: NodeJS.ProcessEnv = process.env) {
  return env.SCE_RECORD_SCANNER_PROVIDER === PROVIDER
    ? createRecordHttpsScanner({origin: env.SCE_RECORD_SCANNER_ORIGIN, token: env.SCE_RECORD_SCANNER_TOKEN})
    : undefined;
}
