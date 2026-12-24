import {readConsentReminderLimits} from "./reminder-eligibility";
import {consentLiveRuntimePolicy,parseConsentRuntimeJson} from "./live-runtime-policy";
/** Configuration accepts one conventional mailbox or name <mailbox>; this
 * is syntax validation only, not provider authorization or domain verification. */
function consentInvitationSender(raw:string|undefined){
 if(!raw||/[\u0000-\u001f\u007f]/.test(raw))return null;
 const sender=raw.trim();
 if(!sender||sender.length>320)return null;
 let mailbox=sender;
 if(/[<>]/.test(sender)){
  const named=/^("(?:[^"\\]|\\.)+"|[^<>"@,;:]+) +<([^<>]+)>$/.exec(sender);
  if(!named||!named[1].trim())return null;
  mailbox=named[2];
 }
 if(mailbox.length>254)return null;
 const parts=mailbox.split("@");
 if(parts.length!==2)return null;
 const [local,domain]=parts;
 if(local.length<1||local.length>64||!(/^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(?:\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*$/).test(local))return null;
 const labels=domain.split(".");
 if(domain.length>253||labels.length<2||labels.some(label=>!(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$/).test(label)))return null;
 return sender;
}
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
 const from=consentInvitationSender(env.EMAIL_FROM);
 if(!keys.has(keyId)||!from)return null;
 return {...live,from,encryptionKeyId:keyId,encryptionKey:(id:string)=>keys.get(id),reminderPolicy:readConsentReminderLimits(env)??undefined,reminderDeliveryEnabled:env.SCE_CONSENT_REMINDER_SEND_ENABLED==="true",deliveryEnabled:env.SCE_CONSENT_DISTRIBUTION_RELEASE==="approved"&&env.SCE_CONSENT_INVITATION_SEND_ENABLED==="true"};
 }catch{return null;}
}
