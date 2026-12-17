import type {ConsentPublicFlowTransport,PublicConsentState} from "./public-flow-types";
import type {SealedConsentReceipt} from "./receipt-core";
/** Invitation stays in memory. Cookie session is HttpOnly; no local/session storage or URL query token. */
export function consentPublicFlowTransport(endpoint:string,token:string):ConsentPublicFlowTransport{
 const target=new URL(endpoint,window.location.origin);
 if(target.origin!==window.location.origin||target.search||target.hash||target.username||target.password||!/^[A-Za-z0-9_-]{43}$/.test(token))throw Error("Consent endpoint unavailable");
 async function call(action:string,fields:Record<string,unknown>={}){
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),30000);
  try{
   const response=await fetch(target.href,{method:"POST",signal:controller.signal,credentials:"same-origin",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,token,...fields})});
   const data=await response.json() as Record<string,unknown>;
   if(!response.ok||!data||data.ok!==true)return null;return data;
  }finally{clearTimeout(timeout);}
 }
 return {
  state:async()=>{const data=await call("state");return data?.state as PublicConsentState??{stage:"UNAVAILABLE"};},
  sendCode:async()=>Boolean(await call("send-code")),
  verifyCode:async code=>Boolean(await call("verify-code",{code})),
  declare:async input=>{const data=await call("declare",input);return data as Awaited<ReturnType<ConsentPublicFlowTransport["declare"]>>??{ok:false};},
  submit:async answers=>{const data=await call("submit",answers);return data?.receipt?{ok:true,receipt:data.receipt as SealedConsentReceipt}:{ok:false,reason:"retry"};},
 };
}
