import {createHash,createPrivateKey,createPublicKey,sign,verify,type KeyObject} from "node:crypto";
import {normalizedConsentEmail} from "./email-code-core";
import {isConsentCategory,type ConsentCategory} from "./categories";
import {readConsentTemplateWording,consentWordingHash,type ConsentTemplateWording} from "./template-version";
import {readAuthorityPolicyWording,authorityPolicyHash,readAuthorityAnswer,type ConsentAuthorityPolicyWording,type ConsentAuthorityAnswer} from "./authority-policy";
export type ConsentReceiptPayload={
 version:1;receiptId:string;tenantId:string;tenantName:string;subjectPersonId:string;subjectName:string;actorPersonId:string;actorName:string;
 submittedAt:string;mailboxVerifiedAt:string;mailboxChallengeId:string;verifiedEmail:string;requestKey:string;
 template:{versionId:string;wordingHash:string;wording:ConsentTemplateWording};
 authority:{declarationId:string;policyVersionId:string;wordingHash:string;wording:ConsentAuthorityPolicyWording;answer:ConsentAuthorityAnswer};
 choices:Array<{category:ConsentCategory;decision:"GRANTED"|"DENIED"|"WITHDRAWN"}>;
 audit:{metadataHash:string|null;retainUntil:string|null};
};
export type SealedConsentReceipt={format:"SCE-CONSENT-RECEIPT-1";keyId:string;payloadHash:string;signature:string;payload:ConsentReceiptPayload};
const hash=(value:string)=>createHash("sha256").update(value,"utf8").digest("hex");
function object(value:unknown):Record<string,unknown>{if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Invalid consent receipt");return value as Record<string,unknown>;}
function keys(value:Record<string,unknown>,expected:readonly string[]){if(Object.keys(value).length!==expected.length||expected.some(key=>!Object.hasOwn(value,key)))throw Error("Unexpected consent receipt fields");}
function text(value:unknown,max=180):string{if(typeof value!=="string"||!value.trim()||value.length>max||/[\u0000-\u001f\u007f]/.test(value))throw Error("Invalid receipt text");return value;}
function date(value:unknown):string{const raw=text(value,40),parsed=new Date(raw);if(!Number.isFinite(parsed.getTime())||parsed.toISOString()!==raw)throw Error("Invalid receipt timestamp");return raw;}
function digest(value:unknown):string{if(typeof value!=="string"||!/^[a-f0-9]{64}$/.test(value))throw Error("Invalid receipt hash");return value;}
function canonical(value:unknown):string{
 if(Array.isArray(value))return "["+value.map(canonical).join(",")+"]";
 if(value&&typeof value==="object")return "{"+Object.keys(value).sort().map(key=>JSON.stringify(key)+":"+canonical((value as Record<string,unknown>)[key])).join(",")+"}";
 const encoded=JSON.stringify(value);if(encoded===undefined)throw Error("Invalid receipt JSON");return encoded;
}
export function readConsentReceiptPayload(input:unknown):ConsentReceiptPayload{
 const value=object(input);keys(value,["version","receiptId","tenantId","tenantName","subjectPersonId","subjectName","actorPersonId","actorName","submittedAt","mailboxVerifiedAt","mailboxChallengeId","verifiedEmail","requestKey","template","authority","choices","audit"]);
 if(value.version!==1)throw Error("Unsupported consent receipt");
 const template=object(value.template);keys(template,["versionId","wordingHash","wording"]);
 const authority=object(value.authority);keys(authority,["declarationId","policyVersionId","wordingHash","wording","answer"]);
 const wording=readConsentTemplateWording(template.wording),policy=readAuthorityPolicyWording(authority.wording),answer=readAuthorityAnswer(authority.answer);
 if(consentWordingHash(wording)!==digest(template.wordingHash)||authorityPolicyHash(policy)!==digest(authority.wordingHash))throw Error("Receipt wording integrity mismatch");
 if(!Array.isArray(value.choices)||value.choices.length<1||value.choices.length>9)throw Error("Invalid receipt choices");
 const seen=new Set<string>(),choices=value.choices.map(raw=>{
  const choice=object(raw);keys(choice,["category","decision"]);
  if(!isConsentCategory(choice.category)||seen.has(choice.category)||!["GRANTED","DENIED","WITHDRAWN"].includes(String(choice.decision)))throw Error("Invalid receipt choice");
  seen.add(choice.category);return {category:choice.category,decision:choice.decision as "GRANTED"|"DENIED"|"WITHDRAWN"};
 });
 const audit=object(value.audit);keys(audit,["metadataHash","retainUntil"]);
 if((audit.metadataHash===null)!==(audit.retainUntil===null))throw Error("Invalid receipt audit reference");
 const submittedAt=date(value.submittedAt),mailboxVerifiedAt=date(value.mailboxVerifiedAt);
 if(mailboxVerifiedAt>submittedAt)throw Error("Receipt predates mailbox verification");
 const email=normalizedConsentEmail(value.verifiedEmail);if(!email||email!==value.verifiedEmail)throw Error("Invalid receipt mailbox");
 const result:ConsentReceiptPayload={version:1,receiptId:text(value.receiptId),tenantId:text(value.tenantId),tenantName:text(value.tenantName,300),
  subjectPersonId:text(value.subjectPersonId),subjectName:text(value.subjectName,300),actorPersonId:text(value.actorPersonId),actorName:text(value.actorName,300),
  submittedAt,mailboxVerifiedAt,mailboxChallengeId:text(value.mailboxChallengeId),verifiedEmail:email,requestKey:text(value.requestKey),template:{versionId:text(template.versionId),wordingHash:digest(template.wordingHash),wording},
  authority:{declarationId:text(authority.declarationId),policyVersionId:text(authority.policyVersionId),wordingHash:digest(authority.wordingHash),wording:policy,answer},
  choices,audit:{metadataHash:audit.metadataHash===null?null:digest(audit.metadataHash),retainUntil:audit.retainUntil===null?null:date(audit.retainUntil)}};
 if(result.audit.retainUntil&&result.audit.retainUntil<=submittedAt)throw Error("Invalid receipt audit retention");
 if(Buffer.byteLength(canonical(result),"utf8")>196608)throw Error("Receipt payload too large");
 return result;
}
function message(keyId:string,payload:ConsentReceiptPayload){return Buffer.from("SCE-CONSENT-PLATFORM-SEAL-1\n"+keyId+"\n"+canonical(payload),"utf8");}
/** A platform integrity seal, never a qualified electronic signature by the responder. */
export function sealConsentReceipt(input:unknown,keyId:string,key:KeyObject|string):SealedConsentReceipt{
 const payload=readConsentReceiptPayload(input),id=text(keyId,80),privateKey=typeof key==="string"?createPrivateKey(key):key;
 if(privateKey.type!=="private"||privateKey.asymmetricKeyType!=="ed25519")throw Error("Receipt signing key unavailable");
 return {format:"SCE-CONSENT-RECEIPT-1",keyId:id,payloadHash:hash(canonical(payload)),signature:sign(null,message(id,payload),privateKey).toString("base64url"),payload};
}
export function verifyConsentReceipt(input:unknown,trusted:{keyId:string;publicKey:KeyObject|string},expectedTenantId?:string):boolean{
 try{
  const envelope=object(input);keys(envelope,["format","keyId","payloadHash","signature","payload"]);
  if(envelope.format!=="SCE-CONSENT-RECEIPT-1"||envelope.keyId!==trusted.keyId)return false;
  const payload=readConsentReceiptPayload(envelope.payload);
  if(expectedTenantId&&payload.tenantId!==expectedTenantId||hash(canonical(payload))!==envelope.payloadHash||typeof envelope.signature!=="string")return false;
  const signature=Buffer.from(envelope.signature,"base64url");if(signature.length!==64||signature.toString("base64url")!==envelope.signature)return false;
  const publicKey=typeof trusted.publicKey==="string"?createPublicKey(trusted.publicKey):trusted.publicKey;
  return publicKey.type==="public"&&publicKey.asymmetricKeyType==="ed25519"&&verify(null,message(trusted.keyId,payload),publicKey,signature);
 }catch{return false;}
}
