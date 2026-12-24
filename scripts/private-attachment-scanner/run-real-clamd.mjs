// CI smoke: actual ClamAV engine, isolated synthetic database, no live document or public network.
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { createHash, randomUUID, randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { request as httpRequest } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { createScanGateway, scanLocalClamd, verifyClamdReadiness } from './clamd-gateway.mjs';
const root=await mkdtemp(join(tmpdir(),'sce-clamd-ci-')), db=join(root,'db'), socket=join(root,'clamd.sock'), config=join(root,'clamd.conf');
const marked=Buffer.from('SportClubEvo harmless synthetic scan marker 2026'), clean=Buffer.from('SportClubEvo harmless ordinary document bytes');
let daemon,server;
try {
  await mkdir(db);
  await writeFile(join(db,'fixture.hdb'),`${createHash('md5').update(marked).digest('hex')}:${marked.length}:SCE.Synthetic.Marker\n`);
  await writeFile(config,[`DatabaseDirectory ${db}`,`LocalSocket ${socket}`,'LocalSocketMode 600','Foreground yes','StreamMaxLength 10M','MaxFileSize 20M','MaxScanSize 100M','AlertExceedsMax yes','AlertEncrypted yes','MaxThreads 2','ReadTimeout 10','CommandReadTimeout 5',''].join('\n'));
  daemon=spawn('clamd',['-c',config],{stdio:['ignore','inherit','inherit']});
  let exited=false; daemon.on('exit',()=>{exited=true;});
  let ready=false;
  for(let i=0;i<30&&!exited;i++){ if(await scanLocalClamd(clean,socket,{timeoutMs:1000})==='CLEAN'){ready=true;break;}await delay(1000); }
  assert.equal(ready,true,'ClamAV with isolated fixture signatures must be ready');
  assert.equal(await scanLocalClamd(marked,socket),'INFECTED');
  assert.equal(await verifyClamdReadiness(socket),false,'synthetic signatures must not satisfy the production daily database gate');
  const token=randomBytes(32).toString('base64url');
  server=createScanGateway({token,socketPath:socket});server.listen(0,'127.0.0.1');await once(server,'listening');
  const refused=await fetch(`http://127.0.0.1:${server.address().port}/v1/scan`,{method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/octet-stream','x-scan-request-id':randomUUID()},body:clean});
  assert.equal(refused.status,503,'default gateway must not clear files with a synthetic-only signature database');
  await new Promise(resolve=>server.close(resolve));server=undefined;
  server=createScanGateway({token,socketPath:socket,verifyReady:async()=>true});server.listen(0,'127.0.0.1');await once(server,'listening');const url=`http://127.0.0.1:${server.address().port}/v1/scan`;
  for(const [body,expected] of [[clean,'CLEAN'],[marked,'INFECTED']]){
    const requestId=randomUUID();const r=await fetch(url,{method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/octet-stream','x-scan-request-id':requestId},body});
    assert.equal(r.status,200);assert.deepEqual(await r.json(),{providerId:'clamav-private',requestId,checksumSha256:createHash('sha256').update(body).digest('hex'),outcome:expected});
  }
  const sizes=[1024,1024*1024,10*1024*1024];
  for(const size of sizes){
    const body=Buffer.alloc(size,0x61),requestId=randomUUID(),started=performance.now();
    const r=await fetch(url,{method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/octet-stream','x-scan-request-id':requestId},body});
    assert.equal(r.status,200);assert.deepEqual(await r.json(),{providerId:'clamav-private',requestId,checksumSha256:createHash('sha256').update(body).digest('hex'),outcome:'CLEAN'});
    console.log(`Synthetic ClamAV gateway ${size} bytes: ${(performance.now()-started).toFixed(1)}ms (single CI sample, synthetic signature only)`);
  }
  const oversized=await new Promise((resolve,reject)=>{const req=httpRequest(url,{method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/octet-stream','content-length':String(10*1024*1024+1),'x-scan-request-id':randomUUID()}},res=>{res.resume();res.once('end',()=>resolve(res.statusCode));});req.on('error',reject);req.setTimeout(3000,()=>req.destroy(Error('oversize header check timed out')));req.end();});
  assert.equal(oversized,400);
  const unauthorized=await fetch(url,{method:'POST',headers:{authorization:`Bearer ${'B'.repeat(43)}`,'content-type':'application/octet-stream','x-scan-request-id':randomUUID()},body:clean});assert.equal(unauthorized.status,401);
  console.log('Actual ClamAV fixture scan: clean, synthetic marker detected, two gateway receipts and unauthorized response verified. Default production freshness gate rejected the synthetic-only database. Production official signatures/service not assessed.');
}finally {
  if(server)await new Promise(resolve=>server.close(resolve));
  if(daemon && daemon.exitCode===null && daemon.signalCode===null){daemon.kill('SIGTERM');await Promise.race([once(daemon,'exit'),delay(3000)]);if(daemon.exitCode===null&&daemon.signalCode===null)daemon.kill('SIGKILL');}
  await rm(root,{recursive:true,force:true});
}
