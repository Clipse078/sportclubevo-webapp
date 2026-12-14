import {createHmac,randomInt,randomBytes,timingSafeEqual} from "node:crypto";
import {normalizePeopleAccessEmail,emailHasIllegalWhitespace} from "../admin/people-access/email-normalize";
export type ConsentCodeScope={tenantId:string;invitationId:string;challengeId:string;recipientHash:string};
function key(secret:Uint8Array){if(!(secret instanceof Uint8Array)||secret.byteLength<32)throw Error("Consent code secret unavailable");return secret;}
export function normalizedConsentEmail(value:unknown):string|null{
 if(typeof value!=="string")return null;const email=normalizePeopleAccessEmail(value);
 return email.length<=254&&!emailHasIllegalWhitespace(email)&&/^[^@]+@[^@.]+(?:\.[^@.]+)+$/.test(email)?email:null;
}
export function consentRecipientHash(tenantId:string,email:string,secret:Uint8Array){return createHmac("sha256",key(secret)).update(JSON.stringify(["sce-consent-email-recipient-v1",tenantId,email])).digest("hex");}
export function consentCodeHash(scope:ConsentCodeScope,code:string,secret:Uint8Array){
 return createHmac("sha256",key(secret)).update(JSON.stringify(["sce-consent-email-code-v1",scope.tenantId,scope.invitationId,scope.challengeId,scope.recipientHash,code])).digest("hex");
}
export function createConsentEmailCode(scope:ConsentCodeScope,secret:Uint8Array){
 const code=String(randomInt(0,1000000)).padStart(6,"0");return {code,codeHash:consentCodeHash(scope,code,secret)};
}
export function matchesConsentEmailCode(scope:ConsentCodeScope,code:unknown,expected:string,secret:Uint8Array){
 if(typeof code!=="string"||!/^\d{6}$/.test(code)||!/^[a-f0-9]{64}$/.test(expected))return false;
 return timingSafeEqual(Buffer.from(consentCodeHash(scope,code,secret),"hex"),Buffer.from(expected,"hex"));
}
export function createConsentMailboxSession(){return randomBytes(32).toString("base64url");}
