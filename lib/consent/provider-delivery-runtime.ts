import {prisma} from "../db/prisma";
import {isExternalSideEffectConfigured} from "../server/external-side-effect-policy";
import {checkConsentProviderDelivery} from "./provider-delivery-check";
import {checkStoredConsentReminderDelivery} from "./provider-delivery-service";
export async function checkLiveConsentReminderDelivery(input:{tenantId:string;originalInvitationId:string;recipient:string}){
 return checkStoredConsentReminderDelivery(input,{db:prisma,check:scope=>checkConsentProviderDelivery(scope,{enabled:isExternalSideEffectConfigured("resend",["RESEND_API_KEY","EMAIL_FROM"]),apiKey:process.env.SCE_CONSENT_PROVIDER_READ_KEY?.trim()||process.env.RESEND_API_KEY,fetch})});
}
