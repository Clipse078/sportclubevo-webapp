import {readConsentReminderLimits} from "./reminder-eligibility";
import {consentLiveRuntimePolicy,parseConsentRuntimeJson} from "./live-runtime-policy";
export function consentInvitationRuntimePolicy(env:Record<string,string|undefined>,tenantId:string){
 const live=consentLiveRuntimePolicy(env,tenantId);if(!live)return null;
 try{
 const keyId=env.SCE_CONSENT_INVITATION_KEY_ID??"",raw=parseConsentRuntimeJson(env.SCE_CONSENT_INVITATION_KEYS??"");
 if(!/^[A-Za-z0-9_-]{1,180}$/.test(keyId)||!raw||typeof raw!=="object"||Array.isArray(raw)||Object.keys(raw).length>20)return null;
 const keys=new Map<string,Uint8Array>();
 for(const [id,value] of Object.entries(raw)){
  if(!/^[A-Za-z0-9_-]{1,180}$/.test(id)||typeof value!=="string")return null;
  const key=Buffer.from(value,"base64");if(key.length!==32||key.toString("base64")!==value)return null;keys.set(id,key);
 }
 const from=env.EMAIL_FROM?.trim();
 if(!keys.has(keyId)||!from||from.length>320||/[\r\n]/.test(from)||!from.includes("@"))return null;
 return {...live,from,encryptionKeyId:keyId,encryptionKey:(id:string)=>keys.get(id),reminderPolicy:readConsentReminderLimits(env)??undefined,reminderDeliveryEnabled:env.SCE_CONSENT_REMINDER_SEND_ENABLED==="true",deliveryEnabled:env.SCE_CONSENT_INVITATION_SEND_ENABLED==="true"};
 }catch{return null;}
}
