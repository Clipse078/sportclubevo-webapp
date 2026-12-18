import {readAuthorityAnswer} from "./authority-policy";
import {consentLinkTokenHash} from "./invitation-links";
import {handleConsentPublicRequest,type ConsentPublicHandlerDependencies} from "./public-http";
import type {PublicConsentState} from "./public-flow-types";
export type ConsentPublicJourneyDependencies=ConsentPublicHandlerDependencies & {
 state:(request:Request,tenantId:string,token:string)=>Promise<PublicConsentState>;
 sendCode:(request:Request,tenantId:string,token:string)=>Promise<boolean>;
 /** Implementations return an HttpOnly Secure SameSite=Strict session cookie; never a token in JSON. */
 verifyCode:(request:Request,tenantId:string,token:string,code:string)=>Promise<{ok:boolean;sessionCookie?:string}>;
 declare:(request:Request,tenantId:string,token:string,input:{requestKey:string;answer:ReturnType<typeof readAuthorityAnswer>})=>Promise<{ok:true;outcome:"ACCEPTED"|"REVIEW_REQUIRED"|"WAITING_REVIEW"|"DECLINED"}|{ok:false}>;
};
const headers={"Cache-Control":"private, no-store, max-age=0","Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff","X-Robots-Tag":"noindex, nofollow"};
function reply(status:number,body:unknown,extra:Record<string,string>={}){return Response.json(body,{status,headers:{...headers,...extra}});}
const id=(value:unknown):value is string=>typeof value==="string"&&!!value.trim()&&value.length<=180&&!/[\u0000-\u001f\u007f]/.test(value);
/** Shared strict public boundary. Tenant/runtime and cookie authentication remain server owned. */
export async function handleConsentPublicJourney(request:Request,tenantId:string,deps:ConsentPublicJourneyDependencies){
 if(request.method!=="POST")return reply(405,{ok:false},{Allow:"POST"});
 let origin:URL;try{origin=new URL(deps.allowedOrigin);}catch{return reply(503,{ok:false});}
 if(origin.origin!==deps.allowedOrigin||origin.username||origin.password||(origin.protocol!=="https:"&&!(origin.protocol==="http:"&&["localhost","127.0.0.1"].includes(origin.hostname))))return reply(503,{ok:false});
 if(request.headers.get("origin")!==deps.allowedOrigin||!id(tenantId))return reply(403,{ok:false});
 if(request.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="application/json")return reply(415,{ok:false});
 const length=request.headers.get("content-length");
 if(length!==null&&(!/^\d+$/.test(length)||Number(length)>16384))return reply(400,{ok:false});
 let body:Record<string,unknown>;
 try{
  if(!request.body)return reply(400,{ok:false});const reader=request.body.getReader(),parts:Uint8Array[]=[];let size=0;
  try{for(;;){const part=await reader.read();if(part.done)break;size+=part.value.byteLength;if(size>16384){await reader.cancel();return reply(400,{ok:false});}parts.push(part.value);}}
  finally{reader.releaseLock();}
  const bytes=new Uint8Array(size);let offset=0;for(const part of parts){bytes.set(part,offset);offset+=part.length;}
  const parsed:unknown=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
  if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))return reply(400,{ok:false});body=parsed as Record<string,unknown>;
 }catch{return reply(400,{ok:false});}
 const hash=consentLinkTokenHash(body.token);if(!hash||typeof body.token!=="string")return reply(400,{ok:false});
 const only=(keys:string[])=>Object.keys(body).length===keys.length&&keys.every(key=>Object.hasOwn(body,key));
 if(body.action==="view"||body.action==="submit"){
  const forwarded=new Request(request.url,{method:"POST",headers:request.headers,body:JSON.stringify(body)});
  return handleConsentPublicRequest(forwarded,tenantId,deps);
 }
 if(!((["state","send-code"].includes(String(body.action))&&only(["action","token"]))||
  (body.action==="verify-code"&&only(["action","token","code"])&&typeof body.code==="string"&&/^[0-9]{6}$/.test(body.code))||
  (body.action==="declare"&&only(["action","token","requestKey","answer"])&&id(body.requestKey))))return reply(400,{ok:false});
 let answer:ReturnType<typeof readAuthorityAnswer>|undefined;
 if(body.action==="declare"){try{answer=readAuthorityAnswer(body.answer);}catch{return reply(400,{ok:false});}}
 try{
  const rate=await deps.throttle(request,hash);if(!rate.allowed)return reply(429,{ok:false,reason:"retry"},{"Retry-After":"60"});
  if(body.action==="state")return reply(200,{ok:true,state:await deps.state(request,tenantId,body.token)});
  if(body.action==="send-code"){const ok=await deps.sendCode(request,tenantId,body.token);return reply(ok?200:503,{ok});}
  if(body.action==="verify-code"){
   const result=await deps.verifyCode(request,tenantId,body.token,body.code as string);
   if(!result.ok||!result.sessionCookie||/[\r\n]/.test(result.sessionCookie)||!/(?:^|;)\s*HttpOnly(?:;|$)/i.test(result.sessionCookie)||!/(?:^|;)\s*Secure(?:;|$)/i.test(result.sessionCookie)||!/(?:^|;)\s*SameSite=Strict(?:;|$)/i.test(result.sessionCookie))return reply(403,{ok:false});
   return reply(200,{ok:true},{"Set-Cookie":result.sessionCookie});
  }
  const result=await deps.declare(request,tenantId,body.token,{requestKey:body.requestKey as string,answer:answer!});
  return reply(result.ok?200:403,result);
 }catch{return reply(503,{ok:false,reason:"retry"});}
}
