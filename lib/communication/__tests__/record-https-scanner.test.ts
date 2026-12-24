import { test, vi } from 'vitest';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
vi.mock('server-only',()=>({}));
import { createRecordHttpsScanner, configuredRecordByteScanner } from '../record-https-scanner';
const token='A'.repeat(43), bytes=Buffer.from('synthetic fixture'), id=randomUUID();
const digest=createHash('sha256').update(bytes).digest('hex');
const good={providerId:'clamav-private',requestId:id,checksumSha256:digest,outcome:'CLEAN'};
const cfg={origin:'https://scanner.invalid',token};
const input={bytes,contentType:'text/plain',requestId:id,signal:AbortSignal.timeout(5000)};
const response = (v,status=200)=>new Response(JSON.stringify(v),{status,headers:{'content-type':'application/json'}});

test('configuration refuses missing token, cleartext, URL credentials, mutable path or query',()=>{
 for(const origin of ['http://scanner.invalid','https://x:y@scanner.invalid','https://scanner.invalid/other','https://scanner.invalid/?q=1'])assert.equal(createRecordHttpsScanner({origin,token}),undefined);
 assert.equal(createRecordHttpsScanner({origin:cfg.origin,token:'abc'}),undefined);
});
test('client uses HTTPS fixed route, private auth, no redirect, exact body and no filename',async()=>{
 const scanner=createRecordHttpsScanner(cfg,async(url,opts)=>{assert.ok(opts); assert.equal(url,'https://scanner.invalid/v1/scan');assert.equal(opts.redirect,'error');assert.equal((opts.headers as Record<string,string>).authorization,`Bearer ${token}`);assert.equal((opts.headers as Record<string,string>)['x-scan-request-id'],id);assert.deepEqual(Buffer.from(opts.body as Uint8Array),bytes);return response(good);});
 assert.equal((await scanner!.scan(input)).outcome,'CLEAN');
});
test('client rejects bad HTTP, response match, digest, unknown verdict, malformed JSON, and giant body',async()=>{
 const replies=[response(good,503),response({...good,requestId:randomUUID()}),response({...good,checksumSha256:'0'.repeat(64)}),response({...good,providerId:'fake'}),response({...good,outcome:'SAFE'}),response({...good,unexpected:true}),new Response('wrong',{headers:{'content-type':'application/json'}}),new Response('a'.repeat(4097),{headers:{'content-type':'application/json'}})];
 for(const reply of replies){assert.equal((await createRecordHttpsScanner(cfg,async()=>reply)!.scan({...input,signal:AbortSignal.timeout(5000)})).outcome,'FAILED');}
 assert.equal((await createRecordHttpsScanner(cfg,async()=>{throw Error('timeout');})!.scan(input)).outcome,'FAILED');
});


test('environment does not activate scanner without exact provider selection',()=>{
 assert.equal(configuredRecordByteScanner({SCE_RECORD_SCANNER_ORIGIN:cfg.origin,SCE_RECORD_SCANNER_TOKEN:token}),undefined);
 assert.equal(configuredRecordByteScanner({SCE_RECORD_SCANNER_PROVIDER:'clamav-private',SCE_RECORD_SCANNER_ORIGIN:cfg.origin,SCE_RECORD_SCANNER_TOKEN:token})?.providerId,'clamav-private');
});

import { scanBytes } from '../record-attachment-scanner';
test('real shared scan boundary validates the private adapter receipt and returns only the trusted result',async()=>{
 for (const outcome of ['CLEAN','INFECTED','UNSCANNABLE'] as const) {
  const adapter=createRecordHttpsScanner(cfg,async(_url,opts)=>response({providerId:'clamav-private',requestId:(opts!.headers as Record<string,string>)['x-scan-request-id'],checksumSha256:digest,outcome}))!;
  assert.equal(await scanBytes(adapter,'clamav-private',bytes,'text/plain',digest),outcome);
 }
 const adapter=createRecordHttpsScanner(cfg,async(_url,opts)=>response({providerId:'clamav-private',requestId:(opts!.headers as Record<string,string>)['x-scan-request-id'],checksumSha256:'0'.repeat(64),outcome:'CLEAN'}))!;
 assert.equal(await scanBytes(adapter,'clamav-private',bytes,'text/plain',digest),'FAILED');
});
