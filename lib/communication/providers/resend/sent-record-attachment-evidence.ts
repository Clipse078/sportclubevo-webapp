import "server-only";
import {createHash} from "node:crypto";
import {MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE,MAX_COMMUNICATION_ATTACHMENT_SIZE_BYTES,MAX_COMMUNICATION_ATTACHMENT_TOTAL_BYTES} from "@/lib/communication/attachment-constants";
import {isResendAttachmentProviderId,scopedResendAttachmentUrl} from "@/lib/communication/providers/resend/attachment-cdn-scope";

export type SentAttachmentSnapshot = {cid?:string;filename:string;contentType:string;sizeBytes:number;checksumSha256:string};
type Download = (url:string,init:RequestInit)=>Promise<Response>;
type Plan = {cid?:string;url:URL;expiresAt:number;filename:string;contentType:string;sizeBytes:number};
const object = (value:unknown):Record<string,unknown>|null =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Record<string,unknown> : null;
const mime = (value:string)=>value.split(";")[0].trim().toLowerCase();
const metadataKey = (file:Pick<SentAttachmentSnapshot,"filename"|"contentType"|"sizeBytes"|"cid">)=>
  JSON.stringify([file.filename,file.contentType,file.sizeBytes,file.cid??null]);
const fullKey = (file:SentAttachmentSnapshot)=>JSON.stringify([metadataKey(file),file.checksumSha256]);
function add(counts:Map<string,number>,key:string){counts.set(key,(counts.get(key)??0)+1)}
function consume(counts:Map<string,number>,key:string){
  const count=counts.get(key)??0;
  if(count===0)return false;
  if(count===1)counts.delete(key);else counts.set(key,count-1);
  return true;
}
function validMetadata(file:Pick<SentAttachmentSnapshot,"filename"|"contentType"|"sizeBytes">){
  return typeof file.filename==="string"&&file.filename.length>0&&file.filename.length<=255&&
    file.filename===file.filename.trim()&&!/[\u0000-\u001f/\\]/.test(file.filename)&&
    typeof file.contentType==="string"&&file.contentType.length<=200&&/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(file.contentType)&&
    Number.isSafeInteger(file.sizeBytes)&&file.sizeBytes>0&&file.sizeBytes<=MAX_COMMUNICATION_ATTACHMENT_SIZE_BYTES;
}

/** Unwired second evidence source. Caller must already have proved the signed
 * event, exact authenticated provider email/account, queued row scope and
 * immutable claim snapshot. The provider's list order is not authoritative.
 * Validate the complete metadata multiset before opening any CDN connection. */
function plan(input:{emailId:string;expected:readonly SentAttachmentSnapshot[];providerList:unknown}):Plan[]|null{
  if(!isResendAttachmentProviderId(input.emailId)||!Array.isArray(input.expected)||
    input.expected.length===0||input.expected.length>MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE+3||input.expected.filter(f=>!f?.cid).length>MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE||input.expected.filter(f=>f?.cid).length>3)return null;
  const counts=new Map<string,number>();
  let total=0;
  for(const file of input.expected){
    if(!file||!validMetadata(file)||typeof file.checksumSha256!=="string"||!/^[a-f0-9]{64}$/.test(file.checksumSha256))return null;
    total+=file.sizeBytes;
    add(counts,metadataKey(file));
  }
  if(total>MAX_COMMUNICATION_ATTACHMENT_TOTAL_BYTES)return null;
  const list=object(input.providerList);
  if(list?.object!=="list"||list.has_more!==false||!Array.isArray(list.data)||list.data.length!==input.expected.length)return null;
  const now=Date.now(),seen=new Set<string>(),plans:Plan[]=[];
  for(const raw of list.data){
    const entry=object(raw);
    if(!entry||!isResendAttachmentProviderId(entry.id)||seen.has(entry.id)||
      typeof entry.filename!=="string"||typeof entry.content_type!=="string"||typeof entry.size!=="number"||
      typeof entry.expires_at!=="string")return null;
    const inline=entry.content_disposition==="inline";
    if (inline ? (typeof entry.content_id!=="string"||! /^(sce|tulip|club)-v2@sportclubevo\.com$/.test(entry.content_id)) :
        (entry.content_disposition!=="attachment"||entry.content_id!==null)) return null;
    const file={...(inline?{cid:String(entry.content_id)}:{}),filename:entry.filename,contentType:entry.content_type,sizeBytes:entry.size};
    const url=scopedResendAttachmentUrl(entry.download_url,{direction:"SENT",emailId:input.emailId,attachmentId:entry.id});
    const expiry=Date.parse(entry.expires_at);
    if(!validMetadata(file)||!consume(counts,metadataKey(file))||!url||!Number.isFinite(expiry)||expiry<=now)return null;
    seen.add(entry.id);
    plans.push({...file,url,expiresAt:expiry});
  }
  return counts.size===0?plans:null;
}

/** Hash incrementally instead of retaining document bytes. Limit both the
 * connection and body via the same abort signal, and stop on excess bytes. */
async function digest(item:Plan,download:Download,deadline:number):Promise<string|null>{
  const remaining=Math.min(10_000,deadline-Date.now(),item.expiresAt-Date.now());
  if(remaining<=0)return null;
  const signal=AbortSignal.timeout(remaining);
  const res=await download(item.url.href,{method:"GET",redirect:"error",credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",signal});
  const length=res.headers.get("content-length"),type=res.headers.get("content-type");
  if(signal.aborted||!res.ok||res.status!==200||res.redirected||res.url!==item.url.href||!res.body||
     (length!==null&&(!/^\d+$/.test(length)||Number(length)!==item.sizeBytes))||
     (type!==null&&mime(type)!=="application/octet-stream"&&mime(type)!==item.contentType)){
    void res.body?.cancel().catch(()=>undefined);
    return null;
  }
  const reader=res.body.getReader(),hash=createHash("sha256");
  let total=0;
  const cancel=()=>{void reader.cancel().catch(()=>undefined)};
  signal.addEventListener("abort",cancel,{once:true});
  try{
    if(signal.aborted)return null;
    while(true){
      const {done,value}=await reader.read();
      if(signal.aborted)return null;
      if(done)break;
      if(!(value instanceof Uint8Array)||value.byteLength>item.sizeBytes-total)return null;
      total+=value.byteLength;
      hash.update(value);
    }
    return total===item.sizeBytes?hash.digest("hex"):null;
  }finally{
    signal.removeEventListener("abort",cancel);
    cancel();
    reader.releaseLock();
  }
}

/** No provider writes, record mutation, attachment bytes or signed URLs in
 * the result. Only exact complete byte evidence can return true. No claim is
 * made about malware scanning; absence of evidence is not delivery failure
 * and must never trigger a resend. */
export async function verifySentRecordAttachmentEvidence(input:{
  emailId:string;expected:readonly SentAttachmentSnapshot[];providerList:unknown;download:Download;
}):Promise<boolean>{
  const plans=plan(input);
  if(!plans)return false;
  const counts=new Map<string,number>();
  for(const file of input.expected)add(counts,fullKey(file));
  const deadline=Date.now()+20_000;
  try{
    for(const item of plans){
      const checksumSha256=await digest(item,input.download,deadline);
      if(!checksumSha256||!consume(counts,fullKey({...item,checksumSha256})))return false;
    }
    return counts.size===0;
  }catch{return false}
}
