import {createCipheriv,createDecipheriv,randomBytes} from "node:crypto";
export type InvitationMail={from:string;to:string;subject:string;text:string;html:string};
export type InvitationEnvelope={version:1;keyId:string;iv:string;tag:string;ciphertext:string};
export type InvitationEnvelopeScope={tenantId:string;deliveryId:string;invitationId:string;expiresAt:string};
function aad(scope:InvitationEnvelopeScope){if(![scope.tenantId,scope.deliveryId,scope.invitationId].every(s=>typeof s==="string"&&s.length>0&&s.length<=180)||new Date(scope.expiresAt).toISOString()!==scope.expiresAt)throw Error("Invalid delivery scope");return Buffer.from(JSON.stringify(["SCE-CONSENT-INVITATION-1",scope.tenantId,scope.deliveryId,scope.invitationId,scope.expiresAt]));}
function key(secret:Uint8Array){if(!(secret instanceof Uint8Array)||secret.byteLength!==32)throw Error("Delivery encryption unavailable");return secret;}
function mail(value:unknown):InvitationMail{
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Invalid delivery message");
 const raw=value as Record<string,unknown>,fields=["from","to","subject","text","html"];
 if(Object.keys(raw).length!==fields.length||fields.some(f=>typeof raw[f]!=="string"||!raw[f].trim()||raw[f].length>30000)||[raw.from,raw.to,raw.subject].some(v=>/[\r\n\u0000]/.test(v as string)))throw Error("Invalid delivery message");
 return raw as InvitationMail;
}
export function encryptInvitationMail(scope:InvitationEnvelopeScope,input:InvitationMail,secret:Uint8Array,keyId:string):InvitationEnvelope{
 if(!/^[A-Za-z0-9_-]{1,80}$/.test(keyId))throw Error("Invalid delivery key");
 const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key(secret),iv);cipher.setAAD(aad(scope));
 const ciphertext=Buffer.concat([cipher.update(JSON.stringify(mail(input)),"utf8"),cipher.final()]);
 return {version:1,keyId,iv:iv.toString("base64url"),tag:cipher.getAuthTag().toString("base64url"),ciphertext:ciphertext.toString("base64url")};
}
export function decryptInvitationMail(scope:InvitationEnvelopeScope,envelope:InvitationEnvelope,secret:Uint8Array,keyId:string):InvitationMail{
 if(!envelope||envelope.version!==1||envelope.keyId!==keyId||typeof envelope.ciphertext!=="string"||envelope.ciphertext.length>200000)throw Error("Invalid delivery envelope");
 const iv=Buffer.from(envelope.iv,"base64url"),tag=Buffer.from(envelope.tag,"base64url");if(iv.length!==12||tag.length!==16)throw Error("Invalid delivery envelope");
 const decipher=createDecipheriv("aes-256-gcm",key(secret),iv);decipher.setAAD(aad(scope));decipher.setAuthTag(tag);
 return mail(JSON.parse(Buffer.concat([decipher.update(Buffer.from(envelope.ciphertext,"base64url")),decipher.final()]).toString("utf8")));
}
