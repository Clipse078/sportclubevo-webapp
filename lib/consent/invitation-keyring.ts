import {parseConsentRuntimeJson} from "./live-runtime-policy";
/** Read-only keyring also supports historical recipient evidence when sending is disabled. */
export function readConsentInvitationKeys(env:Record<string,string|undefined>){
 try{
 const raw=parseConsentRuntimeJson(env.SCE_CONSENT_INVITATION_KEYS??"");
 if(!raw||typeof raw!=="object"||Array.isArray(raw)||Object.keys(raw).length>20)return null;
 const keys=new Map<string,Uint8Array>();
 for(const [id,value] of Object.entries(raw)){
  if(!/^[A-Za-z0-9_-]{1,180}$/.test(id)||typeof value!=="string")return null;
  const key=Buffer.from(value,"base64");if(key.length!==32||key.toString("base64")!==value)return null;keys.set(id,key);
 }
 return keys;
 }catch{return null;}
}
