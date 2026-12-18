import {ConsentDecisionConflictError} from "./decision-conflict";
import {isConsentCategory} from "./categories";
import {consentLinkTokenHash} from "./invitation-links";
import type {VerifiedConsentFormView} from "./form-view";
import {ConsentSubmissionAccessError,type ConsentInvitationAnswers} from "./invitation-submission";
export type ConsentPublicHandlerDependencies={
 allowedOrigin:string;
 throttle:(request:Request,tokenHash:string)=>Promise<{allowed:boolean;retryAfterSeconds?:number}>;
 readView:(tenantId:string,token:string)=>Promise<VerifiedConsentFormView|null>;
 submit:(tenantId:string,token:string,answers:ConsentInvitationAnswers)=>Promise<{ok:true;receipt?:import("./receipt-core").SealedConsentReceipt}|{ok:false;reason:"unavailable"|"retry"}>;
};
const MAX_BODY_BYTES=16384;
const headers={"Cache-Control":"private, no-store, max-age=0","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow"};
function response(status:number,body:unknown,extra:Record<string,string>={}){
 return Response.json(body,{status,headers:{...headers,...extra}});
}
async function boundedJson(request:Request):Promise<unknown>{
 const length=request.headers.get("content-length");
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>MAX_BODY_BYTES))throw Error("Invalid request length");
 if(!request.body)throw Error("Missing request");
 const reader=request.body.getReader(),parts:Uint8Array[]=[];let total=0;
 try{
  for(;;){const chunk=await reader.read();if(chunk.done)break;total+=chunk.value.byteLength;
   if(total>MAX_BODY_BYTES){await reader.cancel();throw Error("Request too large");}parts.push(chunk.value);
  }
 }finally{reader.releaseLock();}
 const data=new Uint8Array(total);let offset=0;for(const part of parts){data.set(part,offset);offset+=part.byteLength;}
 return JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(data));
}
function record(value:unknown):value is Record<string,unknown>{return Boolean(value)&&typeof value==="object"&&!Array.isArray(value);}
function onlyKeys(value:Record<string,unknown>,keys:readonly string[]){return Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));}
/** Method-independent HTTP boundary. Provider, tenant route and shared throttling must be wired explicitly. */
export async function handleConsentPublicRequest(request:Request,tenantId:string,deps:ConsentPublicHandlerDependencies){
 if(request.method!=="POST")return response(405,{ok:false,reason:"unavailable"},{Allow:"POST"});
 let origin:URL;
 try{origin=new URL(deps.allowedOrigin);}catch{return response(503,{ok:false,reason:"unavailable"});}
 if(origin.origin!==deps.allowedOrigin||origin.username||origin.password||(origin.protocol!=="https:"&&!(origin.protocol==="http:"&&["localhost","127.0.0.1"].includes(origin.hostname))))return response(503,{ok:false,reason:"unavailable"});
 if(request.headers.get("origin")!==deps.allowedOrigin)return response(403,{ok:false,reason:"unavailable"});
 if(!tenantId||tenantId.length>180||/[\u0000-\u001f\u007f]/.test(tenantId))return response(403,{ok:false,reason:"unavailable"});
 if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return response(415,{ok:false,reason:"unavailable"});
 let payload:unknown;try{payload=await boundedJson(request);}catch{return response(400,{ok:false,reason:"unavailable"});}
 if(!record(payload)||typeof payload.token!=="string")return response(400,{ok:false,reason:"unavailable"});
 const tokenHash=consentLinkTokenHash(payload.token);
 if(!tokenHash)return response(400,{ok:false,reason:"unavailable"});
 const view=payload.action==="view"&&onlyKeys(payload,["action","token"]);
 const save=payload.action==="submit"&&onlyKeys(payload,["action","token","requestKey","selections"]);
 if(!view&&!save)return response(400,{ok:false,reason:"unavailable"});
 let answers:ConsentInvitationAnswers|undefined;
 if(save){
  if(typeof payload.requestKey!=="string"||!payload.requestKey.trim()||payload.requestKey.length>180||/[\u0000-\u001f\u007f]/.test(payload.requestKey)||!Array.isArray(payload.selections)||payload.selections.length<1||payload.selections.length>9)return response(400,{ok:false,reason:"unavailable"});
  const categories=new Set<string>();
  for(const selection of payload.selections){
   if(!record(selection)||!onlyKeys(selection,["category","decision"])||!isConsentCategory(selection.category)||typeof selection.decision!=="string"||!["GRANTED","DENIED","WITHDRAWN"].includes(selection.decision)||categories.has(selection.category))return response(400,{ok:false,reason:"unavailable"});
   categories.add(selection.category);
  }
  answers={requestKey:payload.requestKey,selections:payload.selections as ConsentInvitationAnswers["selections"]};
 }
 try{
  const rate=await deps.throttle(request,tokenHash);
  if(!rate.allowed)return response(429,{ok:false,reason:"retry"},{"Retry-After":String(Number.isFinite(rate.retryAfterSeconds)?Math.min(3600,Math.max(1,Math.ceil(rate.retryAfterSeconds!))):60)});
  if(view){const data=await deps.readView(tenantId,payload.token);return data?response(200,{ok:true,view:data}):response(403,{ok:false,reason:"unavailable"});}
  const saved=await deps.submit(tenantId,payload.token,answers!);
  if(!saved||saved.ok!==true)return response(saved?.reason==="unavailable"?403:503,{ok:false,reason:saved?.reason==="unavailable"?"unavailable":"retry"});
  return response(200,{ok:true,...(saved.receipt?{receipt:saved.receipt}:{})});
 }catch(error){
  if(error instanceof ConsentSubmissionAccessError||error instanceof ConsentDecisionConflictError)return response(403,{ok:false,reason:"unavailable"});
  return response(503,{ok:false,reason:"retry"});
 }
}
