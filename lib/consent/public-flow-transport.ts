import {canonicalReceiptJson} from "./receipt-json";
import type {ConsentPublicFlowTransport,PublicConsentState} from "./public-flow-types";
import type {SealedConsentReceipt} from "./receipt-core";
/** The server verifies the signature. Check the returned download belongs to this submission
 * before replacing the review screen, so a broken response can retry the same request. */
function matchesReceipt(input:unknown,tenantId:string,answers:Parameters<ConsentPublicFlowTransport["submit"]>[0]):input is SealedConsentReceipt{
 if(!input||typeof input!=="object"||Array.isArray(input))return false;
 const receipt=input as Partial<SealedConsentReceipt>,payload=receipt.payload;
 // The payload hash does not cover extra envelope fields. Match the offline verifier
 // and the intersection of the signer and trusted registry key ID constraints.
 const fields=["format","keyId","payloadHash","signature","payload"];
 if(Object.keys(receipt).length!==fields.length||fields.some(key=>!Object.hasOwn(receipt,key)))return false;
 if(receipt.format!=="SCE-CONSENT-RECEIPT-1"||typeof receipt.keyId!=="string"||!/^[A-Za-z0-9_-]{1,80}$/.test(receipt.keyId)||
  typeof receipt.payloadHash!=="string"||!/^[a-f0-9]{64}$/.test(receipt.payloadHash)||
  typeof receipt.signature!=="string"||!/^[A-Za-z0-9_-]{85}[AQgw]$/.test(receipt.signature))return false;
 if(!payload||payload.version!==1||payload.tenantId!==tenantId||payload.requestKey!==answers.requestKey||
  typeof payload.subjectName!=="string"||!payload.subjectName.trim()||typeof payload.actorName!=="string"||!payload.actorName.trim()||
  typeof payload.submittedAt!=="string"||!Number.isFinite(Date.parse(payload.submittedAt))||new Date(payload.submittedAt).toISOString()!==payload.submittedAt||
  !payload.template?.wording||!payload.authority?.answer||!payload.authority.wording||!payload.audit)return false;
 if(!Array.isArray(payload.choices)||payload.choices.length!==answers.selections.length||!payload.choices.length)return false;
 const remaining=new Map(answers.selections.map(s=>[s.category,s.decision]));
 for(const choice of payload.choices){
  if(!choice||remaining.get(choice.category)!==choice.decision||!remaining.delete(choice.category))return false;
 }
 return remaining.size===0;
}
/** Invitation stays in memory. Cookie session is HttpOnly; no local/session storage or URL query token. */
export function consentPublicFlowTransport(endpoint:string,token:string):ConsentPublicFlowTransport{
 const target=new URL(endpoint,window.location.origin);
 if(target.origin!==window.location.origin||target.search||target.hash||target.username||target.password||!/^[A-Za-z0-9_-]{43}$/.test(token))throw Error("Consent endpoint unavailable");
 const tenantId=decodeURIComponent(target.pathname.split("/").at(-1)??"");
 async function call(action:string,fields:Record<string,unknown>={}){
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),30000);
  try{
   const response=await fetch(target.href,{method:"POST",signal:controller.signal,credentials:"same-origin",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,token,...fields})});
   const data=await response.json() as Record<string,unknown>;
   if(action==="submit"&&response.status===403&&data?.ok===false&&data.reason==="unavailable")return data;
   if(!response.ok||!data||data.ok!==true)return null;return data;
  }finally{clearTimeout(timeout);}
 }
 return {
  state:async()=>{const data=await call("state");return data?.state as PublicConsentState??{stage:"UNAVAILABLE"};},
  sendCode:async()=>Boolean(await call("send-code")),
  verifyCode:async code=>Boolean(await call("verify-code",{code})),
  declare:async input=>{const data=await call("declare",input);return data as Awaited<ReturnType<ConsentPublicFlowTransport["declare"]>>??{ok:false};},
  submit:async answers=>{
   const result=await call("submit",answers);
   if(result?.ok===false)return {ok:false,reason:"unavailable"};
   const receipt=result?.receipt;
   if(!matchesReceipt(receipt,tenantId,answers))return {ok:false,reason:"retry"};
   const bytes=new TextEncoder().encode(canonicalReceiptJson(receipt.payload));
   const digest=await crypto.subtle.digest("SHA-256",bytes);
   const hash=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
   return hash===receipt.payloadHash?{ok:true,receipt}:{ok:false,reason:"retry"};
  },
 };
}
