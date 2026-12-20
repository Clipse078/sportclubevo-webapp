import {createHash} from "node:crypto";
import {CONSENT_CATEGORIES,isConsentCategory,type ConsentCategory} from "./categories";
export type ConsentTemplateWording={
 invitation?:{subject:string;body:string};choiceMode?:"CLUB_MEDIA";locale:string;title:string;introduction:string;controller:string;
 withdrawalInstructions:string;privacyNotice:string;
 purposes:ReadonlyArray<{category:ConsentCategory;label:string;description:string}>;
};
export type ConsentTemplateVersion={
 tenantId:string;versionId:string;wording:ConsentTemplateWording;wordingHash:string;
};
function textField(value:unknown,max:number):string{
 if(typeof value!=="string"||!value.trim()||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))throw Error("Invalid consent wording");
 return value;
}
function object(value:unknown):Record<string,unknown>{
 if(value===null||typeof value!=="object"||Array.isArray(value))throw Error("Invalid consent wording");
 return value as Record<string,unknown>;
}
function keys(record:Record<string,unknown>,expected:readonly string[]):void{
 if(Object.keys(record).length!==expected.length||expected.some(key=>!Object.hasOwn(record,key)))throw Error("Unexpected consent wording fields");
}
/** Validate without trimming or Unicode/line-ending normalization: exact visible wording is retained. */
export function readConsentTemplateWording(input:unknown):ConsentTemplateWording{
 const value=object(input);
 keys(value,[...(Object.hasOwn(value,"invitation")?["invitation"]:[]),"locale","title","introduction","controller","withdrawalInstructions","privacyNotice","purposes",...(Object.hasOwn(value,"choiceMode")?["choiceMode"]:[])]);
 if(Object.hasOwn(value,"choiceMode")&&value.choiceMode!=="CLUB_MEDIA")throw Error("Invalid consent choice mode");
 let invitation:ConsentTemplateWording["invitation"];
 if(Object.hasOwn(value,"invitation")){
  if(value.choiceMode!=="CLUB_MEDIA")throw Error("Invitation requires club media");
  const mail=object(value.invitation);keys(mail,["subject","body"]);
  const subject=textField(mail.subject,180),body=textField(mail.body,3500);
  if(/[\r\n\t]/.test(subject)||/(?:https?:|www\.|#token=|<[^>]*>)/i.test(subject+" "+body))throw Error("Plain text only. The server inserts the personal link.");
  invitation={subject,body};
 }
 const locale=textField(value.locale,35);
 if(!/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(locale))throw Error("Invalid consent locale");
 if(!Array.isArray(value.purposes)||value.purposes.length!==CONSENT_CATEGORIES.length)throw Error("Missing independent consent purposes");
 const purposes=new Map<ConsentCategory,{category:ConsentCategory;label:string;description:string}>();
 for(const raw of value.purposes){
  const purpose=object(raw);keys(purpose,["category","label","description"]);
  if(!isConsentCategory(purpose.category)||purposes.has(purpose.category))throw Error("Invalid consent purpose");
  purposes.set(purpose.category,{category:purpose.category,label:textField(purpose.label,200),description:textField(purpose.description,6000)});
 }
 return {...(invitation?{invitation}:{}),...(value.choiceMode==="CLUB_MEDIA"?{choiceMode:"CLUB_MEDIA" as const}:{}),locale,title:textField(value.title,300),introduction:textField(value.introduction,12000),
  controller:textField(value.controller,2000),withdrawalInstructions:textField(value.withdrawalInstructions,6000),
  privacyNotice:textField(value.privacyNotice,12000),
  purposes:CONSENT_CATEGORIES.map(category=>purposes.get(category)!)};
}
export function consentWordingHash(wording:unknown):string{
 return createHash("sha256").update(JSON.stringify(readConsentTemplateWording(wording)),"utf8").digest("hex");
}
/** Internal version payload only. Approval is a separate authenticated, audited operation. */
export function createConsentTemplateVersion(scope:{tenantId:string;versionId:string},input:unknown):ConsentTemplateVersion{
 for(const id of [scope.tenantId,scope.versionId])if(typeof id!=="string"||!id.trim()||id.length>180||/[\u0000-\u001f\u007f]/.test(id))throw Error("Invalid consent version scope");
 const wording=readConsentTemplateWording(input);
 return {tenantId:scope.tenantId,versionId:scope.versionId,wording,wordingHash:consentWordingHash(wording)};
}
/** Check records loaded from storage; caller must bind tenant and version before using them. */
export function verifyConsentTemplateVersion(scope:{tenantId:string;versionId:string},input:unknown):ConsentTemplateVersion{
 const value=object(input);keys(value,["tenantId","versionId","wording","wordingHash"]);
 if(value.tenantId!==scope.tenantId||value.versionId!==scope.versionId)throw Error("Consent version scope mismatch");
 const verified=createConsentTemplateVersion(scope,value.wording);
 if(value.wordingHash!==verified.wordingHash)throw Error("Consent wording integrity mismatch");
 return verified;
}
