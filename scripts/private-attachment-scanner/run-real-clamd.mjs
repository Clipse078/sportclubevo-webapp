// CI smoke: actual ClamAV engine, isolated synthetic database, no live document or public network.
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { createHash, randomUUID, randomBytes } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as delay } from 'node:timers/promises';
import { createScanGateway, scanLocalClamd } from './clamd-gateway.mjs';
const root=await mkdtemp(join(tmpdir(),'sce-clamd-ci-')), db=join(root,'db'), socket=join(root,'clamd.sock'), config=join(root,'clamd.conf');
const marked=Buffer.from('SportClubEvo harmless synthetic scan marker 2026'), clean=Buffer.from('SportClubEvo harmless ordinary document bytes');
let daemon,server;
try {
  await mkdir(db);
  await writeFile(join(db,'fixture.hdb'),`${createHash('md5').update(marked).digest('hex')}:${marked.length}:SCE.Synthetic.Marker\n`);
  await writeFile(config,[`DatabaseDirectory ${db}`,`LocalSocket ${socket}`,'LocalSocketMode 600','Foreground yes','StreamMaxLength 10M','MaxFileSize 10M','MaxScanSize 100M','AlertExceedsMax yes','AlertEncrypted yes','MaxThreads 2','ReadTimeout 10','CommandReadTimeout 5',''].join('\n'));
  daemon=spawn('clamd',['-c',config],{stdio:['ignore','inherit','inherit']});
  let exited=false; daemon.on('exit',()=>{exited=true;});
  let ready=false;
  for(let i=0;i<30&&!exited;i++){ if(await scanLocalClamd(clean,socket,{timeoutMs:1000})==='CLEAN'){ready=true;break;}await delay(1000); }
  assert.equal(ready,true,'ClamAV with isolated fixture signatures must be ready');
  assert.equal(await scanLocalClamd(marked,socket),'INFECTED');
  const token=randomBytes(32).toString('base64url');
  server=createScanGateway({token,socketPath:socket});server.listen(0,'127.0.0.1');await once(server,'listening');const url=`http://127.0.0.1:${server.address().port}/v1/scan`;
  for(const [body,expected] of [[clean,'CLEAN'],[marked,'INFECTED']]){
    const requestId=randomUUID();const r=await fetch(url,{method:'POST',headers:{authorization:`Bearer ${token}`,'content-type':'application/octet-stream','x-scan-request-id':requestId},body});
    assert.equal(r.status,200);assert.deepEqual(await r.json(),{providerId:'clamav-private',requestId,checksumSha256:createHash('sha256').update(body).digest('hex'),outcome:expected});
  }
  const unauthorized=await fetch(url,{method:'POST',headers:{authorization:`Bearer ${'B'.repeat(43)}`,'content-type':'application/octet-stream','x-scan-request-id':randomUUID()},body:clean});assert.equal(unauthorized.status,401);
  console.log('Actual ClamAV fixture scan: clean, synthetic marker detected, two gateway receipts and unauthorized response verified. Production signatures/service not assessed.');
}finally {
  if(server)await new Promise(resolve=>server.close(resolve));
  if(daemon && daemon.exitCode===null && daemon.signalCode===null){daemon.kill('SIGTERM');await Promise.race([once(daemon,'exit'),delay(3000)]);if(daemon.exitCode===null&&daemon.signalCode===null)daemon.kill('SIGKILL');}
  await rm(root,{recursive:true,force:true});
}
