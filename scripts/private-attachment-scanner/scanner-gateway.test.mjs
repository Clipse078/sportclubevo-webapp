import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { once } from 'node:events';
import { createScanGateway, scanLocalClamd, parseClamdVerdict, freshClamdDatabase } from './clamd-gateway.mjs';
const token='A'.repeat(43), bytes=Buffer.from('synthetic fixture'), id=randomUUID();
const digest=createHash('sha256').update(bytes).digest('hex');
const good={providerId:'clamav-private',requestId:id,checksumSha256:digest,outcome:'CLEAN'};
async function withClamd(verdict, work) {
 const dir=await mkdtemp(join(tmpdir(),'sce-scanner-test-'));const path=join(dir,'clamd.sock');
 const sockets=new Set();const server=createServer(socket=>{sockets.add(socket);socket.once('close',()=>sockets.delete(socket));let data=Buffer.alloc(0);socket.on('data',chunk=>{data=Buffer.concat([data,chunk]);if(data.length>=bytes.length+18){assert.equal(data.subarray(0,10).toString(),'zINSTREAM\0');assert.equal(data.readUInt32BE(10),bytes.length);assert.deepEqual(data.subarray(14,14+bytes.length),bytes);assert.equal(data.readUInt32BE(14+bytes.length),0);if(verdict!==null)socket.end(verdict);}});});
 server.listen(path);await once(server,'listening');try{await work(path);}finally{for(const s of sockets)s.destroy();await new Promise(resolve=>server.close(resolve));await rm(dir,{recursive:true,force:true});}
}
for(const [verdict, expected] of [['stream: OK\0','CLEAN'],['stream: Test.Marker FOUND\0','INFECTED'],['stream: Heuristics.Limits.Exceeded FOUND\0','UNSCANNABLE'],['stream: Heuristics.Encrypted.Zip FOUND\0','UNSCANNABLE'],['INSTREAM size limit exceeded. ERROR\0','FAILED'],['stream: OK\0junk','FAILED'],[null,'FAILED']]) {
 test(`Unix-socket protocol ${expected}: ${String(verdict).slice(0,35)}`,async()=>withClamd(verdict,async path=>assert.equal(await scanLocalClamd(bytes,path,{timeoutMs:verdict===null?100:2_000}),expected)));
}
test('private gateway checks auth before passing bytes, and returns actual byte digest',async()=>withClamd('stream: OK\0',async path=>{
 const server=createScanGateway({token,socketPath:path,verifyReady:async()=>true});server.listen(0,'127.0.0.1');await once(server,'listening');const origin=`http://127.0.0.1:${server.address().port}`;
 try {const req=(auth=token,reqId=id,body=bytes)=>fetch(`${origin}/v1/scan`,{method:'POST',headers:{authorization:`Bearer ${auth}`,'content-type':'application/octet-stream','x-scan-request-id':reqId},body});
 assert.equal((await req('B'.repeat(43))).status,401);assert.equal((await req(token,'invalid')).status,400);const r=await req();assert.equal(r.status,200);assert.deepEqual(await r.json(),good);
 }finally{await new Promise(resolve=>server.close(resolve));}
}));

test('verdict parser refuses incomplete, trailing, malformed or over-limit replies',()=>{
 for(const [value,expected] of [['stream: OK\0','CLEAN'],['stream: Test.Marker FOUND\0','INFECTED'],['stream: Heuristics.Encrypted.Zip FOUND\0','UNSCANNABLE'],['stream: Heuristics.Limits.Exceeded FOUND\0','UNSCANNABLE'],['INSTREAM size limit exceeded. ERROR\0','FAILED'],['stream: OK\0junk','FAILED'],['stream: OK','FAILED'],['','FAILED'],['x'.repeat(4097),'FAILED']])assert.equal(parseClamdVerdict(Buffer.from(value)),expected);
});

test('freshness refuses missing, stale, future, malformed or unrecognized daily database',()=>{
  const now=Date.parse('2026-12-24T08:00:00Z');
  for(const [value,expected] of [['ClamAV 1.4.3/12345/Thu Dec 24 07:00:00 2026\0',true],['ClamAV 1.4.3/12345/Tue Dec 22 07:00:00 2026\0',false],['ClamAV 1.4.3/12346/Fri Dec 25 07:00:00 2026\0',false],['ClamAV 1.4.3\0',false],['ClamAV 1.4.3/0/Thu Dec 24 07:00:00 2026\0',false],['COMMAND UNAVAILABLE\0',false]])assert.equal(freshClamdDatabase(Buffer.from(value),now),expected);
});
