import { createHash, randomUUID } from 'node:crypto';
import assert from 'node:assert/strict';
const {SCE_RECORD_SCANNER_ORIGIN:origin,SCE_RECORD_SCANNER_TOKEN:token}=process.env;
const url=new URL(origin);
assert(url.protocol==='https:' && url.origin===origin && /^[A-Za-z0-9_-]{43,128}$/.test(token||''));
url.pathname='/v1/scan';
const bytes=Buffer.from('SCE scanner acceptance '+randomUUID());
const id=randomUUID();
async function send(key){
 return fetch(url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(25000),
 headers:{authorization:'Bearer '+key,'content-type':'application/octet-stream','x-scan-request-id':id},body:bytes});
}
assert.equal((await send(randomUUID())).status,401);
const response=await send(token);
assert.equal(response.status,200);
const receipt=await response.json();
assert.equal(receipt.providerId,'clamav-private');
assert.equal(receipt.outcome,'CLEAN');
assert.equal(receipt.requestId,id);
assert.equal(receipt.checksumSha256,createHash('sha256').update(bytes).digest('hex'));
console.log('TLS, invalid credential rejection, clean verdict and receipt verified');
