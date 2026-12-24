import { createServer } from 'node:http';
import { createConnection } from 'node:net';
import { createHash, timingSafeEqual } from 'node:crypto';

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_RESULT = 4096;
const PROVIDER = 'clamav-private';
const validRequestId = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/;
const MAX_SIGNATURE_AGE_MS = 48*60*60*1000;
const CLOCK_SKEW_MS = 5*60*1000;
const SCAN_RESERVE_MS = 30_000;

export function parseClamdVerdict(result) {
  if (!Buffer.isBuffer(result) || result.length > MAX_RESULT || result.indexOf(0) !== result.length-1 || result.length<2) return 'FAILED';
  const line=result.subarray(0,-1).toString('utf8');
  if (line==='stream: OK') return 'CLEAN';
  if (/^stream: [\w.()-]+ FOUND$/.test(line)) return /Heuristics\.(?:Limits|Encrypted)/.test(line)?'UNSCANNABLE':'INFECTED';
  return 'FAILED';
}

// The daemon must run with TZ=UTC. Unknown format or missing daily database fails closed.
export function freshClamdDatabase(reply, now=Date.now()) {
  if (!Buffer.isBuffer(reply) || reply.length > MAX_RESULT || reply.indexOf(0)!==reply.length-1) return false;
  const m=reply.subarray(0,-1).toString('utf8').match(/^ClamAV [\w.-]+\/([1-9]\d{0,10})\/([A-Za-z]{3} [A-Za-z]{3} {1,2}\d{1,2} \d{2}:\d{2}:\d{2} \d{4})\n?$/);
  if(!m)return false;
  const t=Date.parse(m[2]+' UTC');
  return Number.isFinite(t)&&t<=now+CLOCK_SKEW_MS&&now-t+SCAN_RESERVE_MS<MAX_SIGNATURE_AGE_MS;
}

// ClamD's Unix socket stays local. No unauthenticated TCP scanner is exposed.
function readClamdReply(socketPath, command, timeoutMs) {
  return new Promise(resolve=>{
    const socket=createConnection({path:socketPath});
    let result=Buffer.alloc(0),settled=false;
    const finish=value=>{if(settled)return;settled=true;clearTimeout(timer);socket.destroy();resolve(value);};
    const timer=setTimeout(()=>finish(null),timeoutMs);
    socket.once('connect',()=>{try{command(socket);}catch{finish(null);}});
    socket.on('data',chunk=>{
      if(result.length+chunk.length>MAX_RESULT)return finish(null);
      result=Buffer.concat([result,chunk]);
      const end=result.indexOf(0);if(end>=0&&end!==result.length-1)finish(null);
    });
    socket.on('error',()=>finish(null));socket.on('end',()=>finish(result));socket.on('close',()=>finish(null));
  });
}

export async function verifyClamdReadiness(socketPath) {
  try{return freshClamdDatabase(await readClamdReply(socketPath,socket=>socket.write('zVERSION\0'),2_000));}
  catch{return false;}
}

export async function scanLocalClamd(bytes, socketPath, {timeoutMs=20_000}={}) {
  if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>MAX_BYTES)return 'FAILED';
  try {
    const reply=await readClamdReply(socketPath,socket=>{
      const size=Buffer.alloc(4);size.writeUInt32BE(bytes.length);
      socket.write('zINSTREAM\0');socket.write(size);socket.write(bytes);socket.write(Buffer.alloc(4));
    },timeoutMs);
    return parseClamdVerdict(reply);
  } catch{return 'FAILED';}
}

// Bind to loopback behind operator-controlled TLS ingress. No attachment content, filenames or identities are logged.
export function createScanGateway({token,socketPath,maxConcurrent=2,scanTimeoutMs=20_000,verifyReady=verifyClamdReadiness}) {
  if (typeof token!=='string'||! /^[A-Za-z0-9_-]{43,128}$/.test(token)||typeof socketPath!=='string'||!socketPath.startsWith('/')||!Number.isInteger(maxConcurrent)||maxConcurrent<1||maxConcurrent>8) throw Error('Invalid scanner settings');
  const expected=Buffer.from(`Bearer ${token}`), json=(res,status,payload)=>{res.writeHead(status,{'content-type':'application/json','cache-control':'no-store','connection':'close'});res.end(JSON.stringify(payload));};
  let active=0;
  const server=createServer({requestTimeout:25_000,headersTimeout:5_000,keepAliveTimeout:1_000,maxHeaderSize:8192},async(req,res)=>{
    const auth=Buffer.from(req.headers.authorization??'');
    if (req.url!=='/v1/scan'||req.method!=='POST'||auth.length!==expected.length||!timingSafeEqual(auth,expected)) return json(res,401,{error:'unauthorized'});
    const requestId=req.headers['x-scan-request-id'], contentLength=req.headers['content-length'];
    if (typeof requestId!=='string'||!validRequestId.test(requestId)||req.headers['content-type']!=='application/octet-stream'||typeof contentLength!=='string'||!/^\d{1,8}$/.test(contentLength)||Number(contentLength)<1||Number(contentLength)>MAX_BYTES||req.headers['transfer-encoding']||req.headers['content-encoding']) return json(res,400,{error:'invalid_request'});
    if (active>=maxConcurrent) return json(res,503,{error:'busy'});
    active++;
    const timer=setTimeout(()=>req.destroy(),25_000);
    try {
      if(!await verifyReady(socketPath))return json(res,503,{error:'scan_unavailable'});
      const chunks=[];let size=0;
      for await (const chunk of req) {size+=chunk.length;if(size>MAX_BYTES||size>Number(contentLength)){req.destroy();return;}chunks.push(chunk);}
      if(size!==Number(contentLength)||req.aborted)return json(res,400,{error:'invalid_request'});
      const bytes=Buffer.concat(chunks,size),checksumSha256=createHash('sha256').update(bytes).digest('hex');
      clearTimeout(timer);
      const outcome=await scanLocalClamd(bytes,socketPath,{timeoutMs:scanTimeoutMs});
      if(outcome==='FAILED'||(outcome==='CLEAN'&&!await verifyReady(socketPath)))return json(res,503,{error:'scan_unavailable'});
      return json(res,200,{providerId:PROVIDER,requestId,checksumSha256,outcome});
    } catch {if(!res.headersSent)json(res,503,{error:'scan_unavailable'});}
    finally { clearTimeout(timer); active--; }
  });
  server.maxConnections=16;
  return server;
}
