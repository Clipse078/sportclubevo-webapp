import {normalizedConsentEmail} from "./email-code-core";
export type ConsentDeliveryCheck={status:"ALLOWED"|"BLOCKED"|"UNKNOWN";reason:string};
type Input={recipient:string;messageIds:readonly string[]};
const unknown=(reason="PROVIDER_UNAVAILABLE"):ConsentDeliveryCheck=>({status:"UNKNOWN",reason});
export const isConsentProviderMessageId=(value:unknown):value is string=>typeof value==="string"&&/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
const MAX_PROVIDER_BODY_BYTES=262144;
function unambiguousProviderJson(source:string):unknown{
 const value:unknown=JSON.parse(source);
 // As in independent receipt verification, inspect the validated source as
 // well: JSON.parse silently keeps the last duplicate object member.
 const objects:Set<string>[]=[];
 for(const [token] of source.matchAll(/"(?:[^"\\]|\\.)*"\s*:?|[{}]/g)){
  if(token==="{")objects.push(new Set());
  else if(token==="}")objects.pop();
  else if(token.endsWith(":")){
   const key=JSON.parse(token.slice(0,-1)) as string,keys=objects.at(-1);
   if(!keys||keys.has(key))throw Error("Ambiguous provider response");
   keys.add(key);
  }
 }
 return value;
}
async function boundedProviderJson(response:Response):Promise<unknown>{
 const length=response.headers.get("content-length"),body=response.body;
 if(!body||length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_PROVIDER_BODY_BYTES)){
  if(body)void body.cancel().catch(()=>{});
  throw Error("Provider response unavailable");
 }
 const reader=body.getReader(),parts:Uint8Array[]=[];let total=0;
 try{
  for(;;){
   const chunk=await reader.read();if(chunk.done)break;
   total+=chunk.value.byteLength;
   if(total>MAX_PROVIDER_BODY_BYTES)throw Error("Provider response too large");
   parts.push(chunk.value);
  }
 }catch(error){
  // Do not wait on an untrusted stream's cancellation before failing closed.
  void reader.cancel().catch(()=>{});throw error;
 }finally{reader.releaseLock();}
 const bytes=new Uint8Array(total);let offset=0;
 for(const part of parts){bytes.set(part,offset);offset+=part.byteLength;}
 return unambiguousProviderJson(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
}
/** Read-only fixed-origin REST adapter. Never returns provider message bodies or recipient lists. */
export async function checkConsentProviderDelivery(input:Input,deps:{enabled:boolean;apiKey:string|undefined;fetch:typeof fetch}):Promise<ConsentDeliveryCheck>{
 const recipient=normalizedConsentEmail(input.recipient);
 if(!deps.enabled||!deps.apiKey?.trim()||!recipient||!Array.isArray(input.messageIds)||input.messageIds.length<1||input.messageIds.length>2)return unknown();
 // A delivery record cannot prove two distinct messages, even if the UUID casing differs.
 const ids=[...input.messageIds];
 if(ids.some(id=>!isConsentProviderMessageId(id)))return unknown();
 if(ids.length===2&&ids[0].toLowerCase()===ids[1].toLowerCase())return unknown("PROVIDER_RECORD_REVIEW");
 async function get(path:string){
  const response=await deps.fetch("https://api.resend.com"+path,{method:"GET",headers:{Authorization:"Bearer "+deps.apiKey,"Accept":"application/json"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(5000)});
  const data=await boundedProviderJson(response);return {status:response.status,data};
 }
 try{
  const suppression=await get("/suppressions/"+encodeURIComponent(recipient));
  if(suppression.status===200){
   const value=suppression.data as {object?:unknown;email?:unknown};
   if(value?.object!=="suppression"||typeof value.email!=="string"||value.email.toLowerCase()!==recipient.toLowerCase())return unknown();
   return {status:"BLOCKED",reason:"PROVIDER_SUPPRESSED"};
  }
  const absent=suppression.data as {message?:unknown};
  if(suppression.status!==404||absent?.message!=="Suppression not found")return unknown();
  for(const id of ids){
   const response=await get("/emails/"+encodeURIComponent(id));
   if(response.status!==200)return unknown();
   const email=response.data as {object?:unknown;id?:unknown;to?:unknown;cc?:unknown;bcc?:unknown;last_event?:unknown};
   if(email?.object!=="email"||email.id!==id||!Array.isArray(email.to)||email.to.length!==1||normalizedConsentEmail(email.to[0])!==recipient)return unknown("PROVIDER_RECIPIENT_REVIEW");
   // Confirm a single recipient across all delivery fields for each message.
   if(!Array.isArray(email.cc)||email.cc.length!==0||!Array.isArray(email.bcc)||email.bcc.length!==0)return unknown("PROVIDER_RECIPIENT_REVIEW");
   if(typeof email.last_event!=="string")return unknown("PROVIDER_DELIVERY_UNCONFIRMED");
   if(["bounced","complained","suppressed","failed","canceled"].includes(email.last_event))return {status:"BLOCKED",reason:"PROVIDER_DELIVERY_BLOCKED"};
   if(!["delivered","opened","clicked"].includes(email.last_event))return unknown("PROVIDER_DELIVERY_UNCONFIRMED");
  }
  return {status:"ALLOWED",reason:"PROVIDER_CONFIRMED"};
 }catch{return unknown();}
}

