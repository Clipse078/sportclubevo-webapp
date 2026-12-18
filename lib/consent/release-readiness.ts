import {consentLiveRuntimePolicy} from "./live-runtime-policy";
import {consentInvitationRuntimePolicy} from "./invitation-runtime-policy";
import {readLiveConsentVerificationRegistry} from "./live-verification-keys";
import {readConsentReminderLimits} from "./reminder-eligibility";

const required=["SCE_CONSENT_LIVE_TENANTS","SCE_CONSENT_LIVE_CODE_SECRET","SCE_CONSENT_LIVE_SIGNING_KEY_ID","SCE_CONSENT_LIVE_SIGNING_PRIVATE_KEY","SCE_CONSENT_LIVE_VERIFICATION_KEYS","SCE_CONSENT_INVITATION_KEY_ID","SCE_CONSENT_INVITATION_KEYS","SCE_CONSENT_REMINDER_MIN_INTERVAL_SECONDS","SCE_CONSENT_REMINDER_MAX_COUNT","RESEND_API_KEY","EMAIL_FROM"] as const;
const flags=["SCE_CONSENT_LIVE_ENABLED","SCE_CONSENT_LIVE_DELIVERY_ENABLED","SCE_CONSENT_INVITATION_SEND_ENABLED","SCE_CONSENT_REMINDER_SEND_ENABLED"] as const;
/** Offline configuration inspection only. No DB, provider, send, activation or environment writes. */
export function inspectConsentReleaseConfiguration(env:Record<string,string|undefined>,tenantId:string){
 if(!/^[A-Za-z0-9_-]{1,180}$/.test(tenantId)||tenantId.startsWith("sce-consent-test-"))throw Error("Expected a live tenant identifier");
 const deploymentSupported=env.NODE_ENV==="production"&&env.VERCEL_ENV==="production";
 // Evaluate dormant settings in memory. Never return or use this candidate as a live runtime.
 const candidate={...env,SCE_CONSENT_LIVE_ENABLED:"true",SCE_CONSENT_LIVE_DELIVERY_ENABLED:"true"};
 const live=consentLiveRuntimePolicy(candidate,tenantId),invitation=consentInvitationRuntimePolicy(candidate,tenantId),registry=readLiveConsentVerificationRegistry(env,tenantId);
 const requiredVariables=required.map(name=>({name,status:env[name]?.trim()?"PRESENT" as const:"MISSING" as const}));
 const activation=flags.map(name=>({name,status:env[name]==="true"?"ENABLED" as const:env[name]===undefined||env[name]==="false"?"DISABLED" as const:"INVALID" as const}));
 const providerConfigured=!!env.RESEND_API_KEY?.trim()&&!!env.EMAIL_FROM?.trim();
 const reminderPolicy=readConsentReminderLimits(env);
 return {format:"SCE-CONSENT-CONFIGURATION-CHECK-1",tenantId,deploymentSupported,configurationValid:!!live&&!!invitation&&!!registry&&providerConfigured&&!!reminderPolicy&&activation.every(flag=>flag.status!=="INVALID"),
  checks:{collectionPolicyAndSigning:!!live,invitationEncryptionAndSender:!!invitation,publicVerificationRegistry:!!registry,providerCredentialsPresent:providerConfigured,reminderLimitsConfigured:!!reminderPolicy},
  requiredVariables,activation,externalChecks:"NOT_PERFORMED",releaseApproval:"REQUIRED",
  remainingChecks:["DATABASE_MIGRATIONS","APPROVED_DATABASE_POLICIES","VERIFIED_MAIL_DOMAIN_AND_PROVIDER_PERMISSIONS","RETENTION_SCHEDULING","DEPLOYED_END_TO_END_ACCEPTANCE","RESPONSIVE_AND_PERFORMANCE_ACCEPTANCE"]};
}
