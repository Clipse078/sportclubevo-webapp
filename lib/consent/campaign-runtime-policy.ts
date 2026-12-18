import {hkdfSync} from "node:crypto";
import {consentInvitationRuntimePolicy} from "./invitation-runtime-policy";
import {consentSyntheticRuntimePolicy} from "./public-runtime-policy";
import {readConsentReminderLimits} from "./reminder-eligibility";
import {normalizedConsentEmail} from "./email-code-core";

/** Reuses live configuration unchanged; synthetic Preview can prepare/review only. */
export function consentCampaignRuntimePolicy(env:Record<string,string|undefined>,tenantId:string){
 const live=consentInvitationRuntimePolicy(env,tenantId);
 if(live)return {...live,mode:"LIVE" as const};
 const policy=consentSyntheticRuntimePolicy(env,tenantId);
 if(!policy||env.NODE_ENV!=="production")return null;
 try{
  if(["SCE_CONSENT_LIVE_ENABLED","SCE_CONSENT_LIVE_DELIVERY_ENABLED","SCE_CONSENT_INVITATION_SEND_ENABLED","SCE_CONSENT_REMINDER_SEND_ENABLED"].some(name=>env[name]==="true"))return null;
  const main=new URL(env.DATABASE_URL??""),isolated=new URL(env.SCE_CONSENT_DATABASE_URL??"");
  if(!["postgres:","postgresql:"].includes(main.protocol)||main.hostname!==isolated.hostname||(main.port||"5432")!==(isolated.port||"5432")||decodeURIComponent(main.pathname)!==decodeURIComponent(isolated.pathname)||[main,isolated].some(url=>url.searchParams.has("schema")&&url.searchParams.get("schema")!=="public"))return null;
  const raw=JSON.parse(env.SCE_CONSENT_CAMPAIGN_ACCEPTANCE_TARGET??"");
  if(!raw||typeof raw!=="object"||Array.isArray(raw)||Object.keys(raw).sort().join(",")!=="templateVersionId,templateWordingHash,tenantId"||raw.tenantId!==tenantId||typeof raw.templateVersionId!=="string"||!/^[A-Za-z0-9_-]{1,180}$/.test(raw.templateVersionId)||typeof raw.templateWordingHash!=="string"||!/^[a-f0-9]{64}$/.test(raw.templateWordingHash))return null;
  const encryptionKeyId="synthetic-outbox-v1";
  const key=new Uint8Array(hkdfSync("sha256",policy.inboxKey,Buffer.from(JSON.stringify([tenantId,policy.origin])),"SCE-CONSENT-ACCEPTANCE-OUTBOX-V1",32));
  return {mode:"SYNTHETIC" as const,tenantId,origin:policy.origin,policyVersionId:policy.policyVersionId,policyWordingHash:policy.policyWordingHash,templateVersionId:raw.templateVersionId as string,templateWordingHash:raw.templateWordingHash as string,
   from:"SportClubEvo Acceptance <no-reply@example.invalid>",encryptionKeyId,encryptionKey:(id:string)=>id===encryptionKeyId?key:undefined,
   reminderPolicy:readConsentReminderLimits(env)??undefined,deliveryEnabled:false,reminderDeliveryEnabled:false};
 }catch{return null;}
}
export function requireConsentCampaignRecipientScope(config:NonNullable<ReturnType<typeof consentCampaignRuntimePolicy>>,emails:readonly string[]){
 if(config.mode!=="SYNTHETIC")return;
 if(emails.length<1||emails.length>25||emails.some(value=>{const email=normalizedConsentEmail(value);return !email||!email.split("@")[1]?.endsWith(".invalid");}))throw Error("Synthetic campaign recipients required");
}
