import {randomUUID,randomBytes,createCipheriv,createDecipheriv} from "node:crypto";
import type {PrismaClient} from "@prisma/client";
export function sealSyntheticConsentMail(tenantId:string,input:{recipient:string;code:string;expiresAt:Date},key:Uint8Array){
 if(!/^sce-consent-test-/.test(tenantId)||!/@[A-Za-z0-9.-]+\.invalid$/.test(input.recipient)||!/^\d{6}$/.test(input.code)||key.byteLength!==32||!Number.isFinite(input.expiresAt.getTime()))throw Error("Synthetic delivery only");
 const id=randomUUID(),iv=randomBytes(12),cipher=createCipheriv("aes-256-gcm",key,iv);
 cipher.setAAD(Buffer.from(JSON.stringify([tenantId,id,input.expiresAt.toISOString()])));
 const ciphertext=Buffer.concat([cipher.update(JSON.stringify({recipient:input.recipient,code:input.code}),"utf8"),cipher.final()]);
 return {id,tenantId,expiresAt:input.expiresAt,ciphertextJson:{iv:iv.toString("base64url"),tag:cipher.getAuthTag().toString("base64url"),ciphertext:ciphertext.toString("base64url")}};
}
/** Private acceptance runner only. Never expose this through a public route. */
export function openSyntheticConsentMail(row:ReturnType<typeof sealSyntheticConsentMail>,key:Uint8Array,now:Date){
 if(now>=row.expiresAt||!Number.isFinite(now.getTime()))throw Error("Synthetic message expired");
 const cipher=createDecipheriv("aes-256-gcm",key,Buffer.from(row.ciphertextJson.iv,"base64url"));
 cipher.setAAD(Buffer.from(JSON.stringify([row.tenantId,row.id,row.expiresAt.toISOString()])));cipher.setAuthTag(Buffer.from(row.ciphertextJson.tag,"base64url"));
 return JSON.parse(Buffer.concat([cipher.update(Buffer.from(row.ciphertextJson.ciphertext,"base64url")),cipher.final()]).toString("utf8")) as {recipient:string;code:string};
}
export async function deliverSyntheticConsentMail(db:Pick<PrismaClient,"personConsentSyntheticDelivery">,tenantId:string,input:{recipient:string;code:string;expiresAt:Date},key:Uint8Array){
 const row=sealSyntheticConsentMail(tenantId,input,key);
 await db.personConsentSyntheticDelivery.create({data:row});
}
