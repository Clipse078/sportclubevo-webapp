import {canonicalReceiptJson} from "./receipt-json";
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
export function readConsentReceiptPayload(input:unknown):ConsentReceiptPayload{
 const value=object(input);keys(value,["version","receiptId","tenantId","tenantName","subjectPersonId","subjectName","actorPersonId","actorName","submittedAt","mailboxVerifiedAt","mailboxChallengeId","verifiedEmail","requestKey","template","authority","choices","audit"]);
 if(value.version!==1)throw Error("Unsupported consent receipt");
 const template=object(value.template);keys(template,["versionId","wordingHash","wording"]);
 const authority=object(value.authority);keys(authority,["declarationId","policyVersionId","wordingHash","wording","answer"]);
 const wording=readConsentTemplateWording(template.wording),policy=readAuthorityPolicyWording(authority.wording),answer=readAuthorityAnswer(authority.answer);
 if(consentWordingHash(wording)!==digest(template.wordingHash)||authorityPolicyHash(policy)!==digest(authority.wordingHash))throw Error("Receipt wording integrity mismatch");
 if(!Array.isArray(value.choices)||value.choices.length<1||value.choices.length>9)throw Error("Invalid receipt choices");
 const rawChoices=value.choices;
 const seen=new Set<string>(),choices=Array.from({length:rawChoices.length},(_,index)=>{
  if(!Object.hasOwn(rawChoices,index))throw Error("Invalid receipt choice");
  const choice=object(rawChoices[index]);keys(choice,["category","decision"]);
  if(!isConsentCategory(choice.category)||seen.has(choice.category)||typeof choice.decision!=="string"||!["GRANTED","DENIED","WITHDRAWN"].includes(choice.decision))throw Error("Invalid receipt choice");
  seen.add(choice.category);return {category:choice.category,decision:choice.decision as "GRANTED"|"DENIED"|"WITHDRAWN"};
 });
 const audit=object(value.audit);keys(audit,["metadataHash","retainUntil"]);
 if((audit.metadataHash===null)!==(audit.retainUntil===null))throw Error("Invalid receipt audit reference");
 const submittedAt=date(value.submittedAt),mailboxVerifiedAt=date(value.mailboxVerifiedAt);
 if(Date.parse(mailboxVerifiedAt)>Date.parse(submittedAt))throw Error("Receipt predates mailbox verification");
 const email=normalizedConsentEmail(value.verifiedEmail);if(!email||email!==value.verifiedEmail)throw Error("Invalid receipt mailbox");
 const result:ConsentReceiptPayload={version:1,receiptId:text(value.receiptId),tenantId:text(value.tenantId),tenantName:text(value.tenantName,300),
  subjectPersonId:text(value.subjectPersonId),subjectName:text(value.subjectName,300),actorPersonId:text(value.actorPersonId),actorName:text(value.actorName,300),
  submittedAt,mailboxVerifiedAt,mailboxChallengeId:text(value.mailboxChallengeId),verifiedEmail:email,requestKey:text(value.requestKey),template:{versionId:text(template.versionId),wordingHash:digest(template.wordingHash),wording},
  authority:{declarationId:text(authority.declarationId),policyVersionId:text(authority.policyVersionId),wordingHash:digest(authority.wordingHash),wording:policy,answer},
  choices,audit:{metadataHash:audit.metadataHash===null?null:digest(audit.metadataHash),retainUntil:audit.retainUntil===null?null:date(audit.retainUntil)}};
 if(result.audit.retainUntil&&Date.parse(result.audit.retainUntil)<=Date.parse(submittedAt))throw Error("Invalid receipt audit retention");
 if(Buffer.byteLength(canonicalReceiptJson(result),"utf8")>196608)throw Error("Receipt payload too large");
 return result;
}
function message(keyId:string,encoded:string){return Buffer.from("SCE-CONSENT-PLATFORM-SEAL-1\n"+keyId+"\n"+encoded,"utf8");}
/** A verifier accepts exactly one canonical public SPKI, never private material.
 * Node can derive a public key from a private PEM or ignore trailing DER bytes. */
export function readConsentReceiptPublicKey(value:KeyObject|string):KeyObject{
 if(typeof value!=="string"){
  if(value.type!=="public"||value.asymmetricKeyType!=="ed25519")throw Error("Invalid receipt verification key");
  return value;
 }
 if(value.length>2000)throw Error("Invalid receipt verification key");
 const pem=value.match(/^-----BEGIN PUBLIC KEY-----\r?\n((?:[A-Za-z0-9+/=]+\r?\n)+)-----END PUBLIC KEY-----(?:\r?\n)?$/);
 if(!pem||pem[0]!==value)throw Error("Invalid receipt verification key");
 const key=createPublicKey(value);
 if(key.type!=="public"||key.asymmetricKeyType!=="ed25519"||
  key.export({type:"spki",format:"der"}).toString("base64")!==pem[1].replace(/\r?\n/g,""))throw Error("Invalid receipt verification key");
 return key;
}
/** A platform integrity seal, never a qualified electronic signature by the responder. */
export function sealConsentReceipt(input:unknown,keyId:string,key:KeyObject|string):SealedConsentReceipt{
 if(typeof keyId!=="string"||!/^[A-Za-z0-9_-]{1,80}$/.test(keyId))throw Error("Invalid receipt signing key ID");
 const payload=readConsentReceiptPayload(input),id=keyId,privateKey=typeof key==="string"?createPrivateKey(key):key;
 if(privateKey.type!=="private"||privateKey.asymmetricKeyType!=="ed25519")throw Error("Receipt signing key unavailable");
 const encoded=canonicalReceiptJson(payload);
 return {format:"SCE-CONSENT-RECEIPT-1",keyId:id,payloadHash:hash(encoded),signature:sign(null,message(id,encoded),privateKey).toString("base64url"),payload};
}
export function verifyConsentReceipt(input:unknown,trusted:{keyId:string;publicKey:KeyObject|string},expectedTenantId?:string):boolean{
 try{
  const envelope=object(input);keys(envelope,["format","keyId","payloadHash","signature","payload"]);
  if(envelope.format!=="SCE-CONSENT-RECEIPT-1"||envelope.keyId!==trusted.keyId)return false;
  // The wording reader normalizes purposes. Verify the array order actually downloaded.
  const payload=readConsentReceiptPayload(envelope.payload),encoded=canonicalReceiptJson(envelope.payload);
  if((expectedTenantId!==undefined&&payload.tenantId!==expectedTenantId)||hash(encoded)!==envelope.payloadHash||typeof envelope.signature!=="string")return false;
  const signature=Buffer.from(envelope.signature,"base64url");if(signature.length!==64||signature.toString("base64url")!==envelope.signature)return false;
  const publicKey=readConsentReceiptPublicKey(trusted.publicKey);
  return verify(null,message(trusted.keyId,encoded),publicKey,signature);
 }catch{return false;}
}
