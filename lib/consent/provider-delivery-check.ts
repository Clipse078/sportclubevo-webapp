import {normalizedConsentEmail} from "./email-code-core";
export type ConsentDeliveryCheck={status:"ALLOWED"|"BLOCKED"|"UNKNOWN";reason:string};
type Input={recipient:string;messageIds:readonly string[]};
const unknown=(reason="PROVIDER_UNAVAILABLE"):ConsentDeliveryCheck=>({status:"UNKNOWN",reason});
const uuid=(value:string)=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(value);
/** Read-only fixed-origin REST adapter. Never returns provider message bodies or recipient lists. */
export async function checkConsentProviderDelivery(input:Input,deps:{enabled:boolean;apiKey:string|undefined;fetch:typeof fetch}):Promise<ConsentDeliveryCheck>{
 const recipient=normalizedConsentEmail(input.recipient);
 if(!deps.enabled||!deps.apiKey?.trim()||!recipient||!Array.isArray(input.messageIds)||input.messageIds.length<1||input.messageIds.length>2)return unknown();
 // A delivery record cannot prove two distinct messages, even if the UUID casing differs.
 const ids=[...input.messageIds];
 if(ids.some(id=>typeof id!=="string"||!uuid(id)))return unknown();
 if(ids.length===2&&ids[0].toLowerCase()===ids[1].toLowerCase())return unknown("PROVIDER_RECORD_REVIEW");
 async function get(path:string){
  const response=await deps.fetch("https://api.resend.com"+path,{method:"GET",headers:{Authorization:"Bearer "+deps.apiKey,"Accept":"application/json"},cache:"no-store",redirect:"error",signal:AbortSignal.timeout(5000)});
  const raw=await response.text();if(raw.length>262144)throw Error("Provider response too large");
  const data:unknown=JSON.parse(raw);return {status:response.status,data};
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
