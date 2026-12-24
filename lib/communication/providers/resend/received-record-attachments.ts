import { privateRouteSafeFilename } from "@/lib/communication/record-route-privacy";
import "server-only";
import {createHash} from "node:crypto";
import {readExactAttachmentBytes} from "@/lib/communication/attachment-integrity";
import {validateCommunicationAttachment,validateCommunicationAttachmentSet,MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE,MAX_COMMUNICATION_ATTACHMENT_SIZE_BYTES} from "@/lib/communication/attachment-validation";
import {readLegacyCommunicationAttachments} from "@/lib/communication/attachment-metadata";
import type {CommunicationAttachmentMetadata} from "@/lib/communication/attachment-metadata";

import {isResendAttachmentProviderId,scopedResendAttachmentUrl} from "@/lib/communication/providers/resend/attachment-cdn-scope";
export {isResendAttachmentProviderId} from "@/lib/communication/providers/resend/attachment-cdn-scope";
const DOWNLOAD_TIMEOUT_MS=10_000;
const BATCH_DOWNLOAD_TIMEOUT_MS=20_000;
type Download= (url:string,init:RequestInit)=>Promise<Response>;
type PreparedFile={
  providerAttachmentId:string;originalFilename:string;sanitizedFilename:string;
  contentType:string;sizeBytes:number;checksumSha256:string;buffer:Uint8Array;
};
type AttachmentPreparation={kind:"PREPARED";files:PreparedFile[]}|{kind:"UNAVAILABLE"};
const unavailable=():AttachmentPreparation=>({kind:"UNAVAILABLE"});
function object(value:unknown):Record<string,unknown>|null {
  return value&&typeof value==="object"&&!Array.isArray(value)?value as Record<string,unknown>:null;
}
function mimeType(value:string):string{return value.split(";")[0].trim().toLowerCase()}

type DownloadPlan={id:string;filename:string;contentType:string;sizeBytes:number;url:URL;expiresAt:number};

/** Only a server-authenticated, tenant/record-bound received message may
 * reach this helper. Both sources must be for that exact provider email:
 * persisted normalized verified metadata and a complete authenticated list.
 * All metadata is checked before any bytes are read. Missing IDs, extra
 * entries, duplicates, unknown/expired URLs, and over-limit sets fail closed.
 */
export function planReceivedRecordAttachments(input:{
  emailId:string;persistedVerifiedMetadata:unknown;providerList:unknown;now?:Date;
}):DownloadPlan[]|null{
  if(!isResendAttachmentProviderId(input.emailId))return null;
  const raw=input.persistedVerifiedMetadata;
  if(raw!==null&&raw!==undefined&&(!Array.isArray(raw)||raw.length>MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE))return null;
  const metadata:CommunicationAttachmentMetadata[]=readLegacyCommunicationAttachments(raw);
  if(raw!==null&&raw!==undefined&&(!Array.isArray(raw)||raw.length!==metadata.length))return null;
  const list=object(input.providerList);
  if(!list||list.object!=="list"||list.has_more!==false||!Array.isArray(list.data)||
    metadata.length!==list.data.length||metadata.length>MAX_COMMUNICATION_ATTACHMENTS_PER_MESSAGE)return null;
  const byId=new Map(metadata.map(item=>[item.id,item]));
  if(byId.size!==metadata.length)return null;
  const now=(input.now??new Date()).getTime();
  const plans:DownloadPlan[]=[];
  const seen=new Set<string>();
  for(const entry of list.data){
    const file=object(entry);
    if(!file||!isResendAttachmentProviderId(file.id)||seen.has(file.id))return null;
    const expected=byId.get(file.id);
    if(!expected||typeof file.filename!=="string"||file.filename.length>255||!file.filename.trim()||
      typeof file.content_type!=="string"||file.content_type.length>200||
      typeof file.size!=="number"||!Number.isSafeInteger(file.size)||file.size<=0||
      file.size>MAX_COMMUNICATION_ATTACHMENT_SIZE_BYTES||
      (expected.filename!==null&&expected.filename!==file.filename)||
      (expected.contentType!==null&&mimeType(expected.contentType)!==mimeType(file.content_type))||
      (expected.size!==null&&expected.size!==file.size)||
      (expected.contentId!==null&&expected.contentId!==file.content_id)||
      (expected.contentDisposition!==null&&expected.contentDisposition!==file.content_disposition)||
      typeof file.expires_at!=="string")return null;
    const expiry=Date.parse(file.expires_at);
    const url=scopedResendAttachmentUrl(file.download_url,{direction:"RECEIVED",emailId:input.emailId,attachmentId:file.id});
    if(!url||!Number.isFinite(expiry)||expiry<=now)return null;
    seen.add(file.id);
    plans.push({id:file.id,filename:file.filename,contentType:file.content_type,sizeBytes:file.size,url,expiresAt:expiry});
  }
  try{validateCommunicationAttachmentSet(plans)}catch{return null}
  // Ordinal is the original verified message metadata order, not CDN list order.
  const mapped=new Map(plans.map(p=>[p.id,p]));
  return metadata.map(m=>mapped.get(m.id)!);
}

/** Internal bounded byte preparation. No access token is ever forwarded to
 * the CDN, no redirects, no storage/provider writes, no partial files returned.
 * Reuses canonical attachment content validation and immutable checksum.
 * Future persistence must quarantine inbound bytes until scan/acceptance
 * policy is satisfied, and bind links atomically before offering download.
 */
export async function prepareReceivedRecordAttachmentBytes(input:{
  emailId:string;persistedVerifiedMetadata:unknown;providerList:unknown;download:Download;
}):Promise<AttachmentPreparation>{
  const plans=planReceivedRecordAttachments(input);
  if(!plans)return unavailable();
  const files:PreparedFile[]=[];
  const deadline=Date.now()+BATCH_DOWNLOAD_TIMEOUT_MS;
  try {
    for(const item of plans){
      const now=Date.now(),remaining=deadline-now;
      if(item.expiresAt<=now||remaining<=0)return unavailable();
      const fileDeadline=Math.min(now+DOWNLOAD_TIMEOUT_MS,deadline,item.expiresAt);
      const res=await input.download(item.url.href,{method:"GET",redirect:"error",credentials:"omit",cache:"no-store",
        referrerPolicy:"no-referrer",signal:AbortSignal.timeout(fileDeadline-now)});
      if(!res.ok||res.status!==200||res.redirected||res.url!==item.url.href||!res.body){
        void res.body?.cancel().catch(()=>undefined);
        return unavailable();
      }
      const length=res.headers.get("content-length"),type=res.headers.get("content-type");
      if((length!==null&&(!/^\d+$/.test(length)||Number(length)!==item.sizeBytes))||
        (type!==null&&mimeType(type)!=="application/octet-stream"&&mimeType(type)!==mimeType(item.contentType))){
        void res.body.cancel().catch(()=>undefined);
        return unavailable();
      }
      const bytes=await readExactAttachmentBytes(res.body,item.sizeBytes,fileDeadline-Date.now());
      const validated=await validateCommunicationAttachment({filename:item.filename,declaredContentType:item.contentType,buffer:bytes});
      // Validate the original extension and provider evidence first. A
      // forwarded Reply-To must never enter a storage key, download filename
      // or file-access audit. Preserve only the validated file extension.
      const name = validated.sanitizedFilename.replace(/[\p{Cf}]/gu,"");
      const safeName = privateRouteSafeFilename(name, item.filename);
      files.push({providerAttachmentId:item.id,...validated,
        originalFilename:safeName,sanitizedFilename:safeName,checksumSha256:createHash("sha256").update(bytes).digest("hex"),buffer:bytes});
    }
    return {kind:"PREPARED",files};
  }catch{return unavailable()}
}
