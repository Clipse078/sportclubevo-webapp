import {createCipheriv,createDecipheriv,randomBytes,createHash} from "node:crypto";
import {isIP} from "node:net";
export type ConsentAuditBinding={tenantId:string;subjectPersonId:string;receiptId:string;retainUntil:string};
export type EncryptedConsentAudit={version:1;keyId:string;iv:string;tag:string;ciphertext:string};
function key(value:Uint8Array){if(!(value instanceof Uint8Array)||value.byteLength!==32)throw Error("Audit encryption key unavailable");return value;}
function aad(binding:ConsentAuditBinding){if(![binding.tenantId,binding.subjectPersonId,binding.receiptId].every(value=>typeof value==="string"&&Boolean(value)&&value.length<=180))throw Error("Invalid audit binding");const date=new Date(binding.retainUntil);if(!Number.isFinite(date.getTime())||date.toISOString()!==binding.retainUntil)throw Error("Invalid audit retention");return Buffer.from(JSON.stringify(["SCE-CONSENT-AUDIT-1",binding.tenantId,binding.subjectPersonId,binding.receiptId,binding.retainUntil]));}
/** ip must originate from an explicitly trusted hosting edge, never a form field. */
export function encryptConsentAudit(binding:ConsentAuditBinding,input:{ip:string|null;source:"TRUSTED_EDGE"|"UNAVAILABLE"},secret:Uint8Array,keyId:string):EncryptedConsentAudit{
 if(!["TRUSTED_EDGE","UNAVAILABLE"].includes(input.source)||!keyId||keyId.length>80||input.ip!==null&&(input.source!=="TRUSTED_EDGE"||!isIP(input.ip)))throw Error("Invalid audit IP source");
 const iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key(secret),iv);cipher.setAAD(aad(binding));
 const ciphertext=Buffer.concat([cipher.update(JSON.stringify({ip:input.ip,source:input.source}),"utf8"),cipher.final()]);
 return {version:1,keyId,iv:iv.toString("base64url"),tag:cipher.getAuthTag().toString("base64url"),ciphertext:ciphertext.toString("base64url")};
}
export function consentAuditHash(value:EncryptedConsentAudit){return createHash("sha256").update(JSON.stringify([value.version,value.keyId,value.iv,value.tag,value.ciphertext])).digest("hex");}
export function decryptConsentAudit(binding:ConsentAuditBinding,value:EncryptedConsentAudit,secret:Uint8Array,expectedKeyId:string,now:Date){
 if(value.version!==1||value.keyId!==expectedKeyId||!Number.isFinite(now.getTime())||now.toISOString()>=binding.retainUntil)throw Error("Audit metadata unavailable");
 const iv=Buffer.from(value.iv,"base64url"),tag=Buffer.from(value.tag,"base64url");if(iv.length!==12||tag.length!==16)throw Error("Invalid audit ciphertext");
 const decipher=createDecipheriv("aes-256-gcm",key(secret),iv);decipher.setAAD(aad(binding));decipher.setAuthTag(tag);
 const plain=Buffer.concat([decipher.update(Buffer.from(value.ciphertext,"base64url")),decipher.final()]).toString("utf8");
 const result=JSON.parse(plain);if(!result||!["TRUSTED_EDGE","UNAVAILABLE"].includes(result.source)||result.ip!==null&&(result.source!=="TRUSTED_EDGE"||!isIP(result.ip)))throw Error("Invalid audit metadata");
 return result as {ip:string|null;source:"TRUSTED_EDGE"|"UNAVAILABLE"};
}
