import {createHash} from "node:crypto";
export type ConsentAuthorityPolicyWording={
 privacyNotice?:string;locale:string;title:string;emailNotice:string;selfDeclaration:string;guardianDeclaration:string;
 intentDeclaration:string;reviewNotice:string;allowSelfDeclarations:boolean;allowGuardianDeclarations:boolean;
};
function text(value:unknown,max:number):string{
 if(typeof value!=="string"||!value.trim()||value.length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(value))throw Error("Invalid authority policy wording");return value;
}
const keys=["locale","title","emailNotice","selfDeclaration","guardianDeclaration","intentDeclaration","reviewNotice","allowSelfDeclarations","allowGuardianDeclarations"] as const;
export function readAuthorityPolicyWording(value:unknown):ConsentAuthorityPolicyWording{
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Invalid authority policy wording");
 const raw=value as Record<string,unknown>;
 if(Object.keys(raw).length!==keys.length+(Object.hasOwn(raw,"privacyNotice")?1:0)||keys.some(key=>!Object.hasOwn(raw,key))||typeof raw.allowSelfDeclarations!=="boolean"||typeof raw.allowGuardianDeclarations!=="boolean")throw Error("Invalid authority policy fields");
 const locale=text(raw.locale,35);if(!/^[A-Za-z]{2,3}(?:-[A-Za-z0-9]{2,8})*$/.test(locale))throw Error("Invalid authority policy locale");
 return {...(Object.hasOwn(raw,"privacyNotice")?{privacyNotice:text(raw.privacyNotice,12000)}:{}),locale,title:text(raw.title,300),emailNotice:text(raw.emailNotice,6000),selfDeclaration:text(raw.selfDeclaration,6000),
 guardianDeclaration:text(raw.guardianDeclaration,6000),intentDeclaration:text(raw.intentDeclaration,6000),reviewNotice:text(raw.reviewNotice,6000),
 allowSelfDeclarations:raw.allowSelfDeclarations,allowGuardianDeclarations:raw.allowGuardianDeclarations};
}
export function authorityPolicyHash(wording:unknown){return createHash("sha256").update(JSON.stringify(readAuthorityPolicyWording(wording)),"utf8").digest("hex");}
export type ConsentAuthorityAnswer={privacyNoticeAcknowledged?:boolean;signedName:string;basis:"SELF"|"GUARDIAN"|"UNSURE";authorityConfirmed:boolean;intentConfirmed:boolean;knownObjection:"NO"|"YES"|"UNSURE"};
export function readAuthorityAnswer(value:unknown):ConsentAuthorityAnswer{
 if(!value||typeof value!=="object"||Array.isArray(value))throw Error("Invalid authority declaration");
 const raw=value as Record<string,unknown>,expected=["signedName","basis","authorityConfirmed","intentConfirmed","knownObjection",...(Object.hasOwn(value,"privacyNoticeAcknowledged")?["privacyNoticeAcknowledged"]:[])];
 if(Object.keys(raw).length!==expected.length||expected.some(key=>!Object.hasOwn(raw,key))||typeof raw.basis!=="string"||!["SELF","GUARDIAN","UNSURE"].includes(raw.basis)||typeof raw.knownObjection!=="string"||!["NO","YES","UNSURE"].includes(raw.knownObjection)||typeof raw.authorityConfirmed!=="boolean"||typeof raw.intentConfirmed!=="boolean")throw Error("Invalid authority declaration fields");
 const signedName=text(raw.signedName,180);if(/[\r\n\t]/.test(signedName))throw Error("Invalid signing name");
 if(Object.hasOwn(raw,"privacyNoticeAcknowledged")&&typeof raw.privacyNoticeAcknowledged!=="boolean")throw Error("Invalid privacy acknowledgment");
 return {...(Object.hasOwn(raw,"privacyNoticeAcknowledged")?{privacyNoticeAcknowledged:raw.privacyNoticeAcknowledged as boolean}:{}),signedName,basis:raw.basis as ConsentAuthorityAnswer["basis"],authorityConfirmed:raw.authorityConfirmed,intentConfirmed:raw.intentConfirmed,knownObjection:raw.knownObjection as ConsentAuthorityAnswer["knownObjection"]};
}
export type ConsentAuthorityFacts={expectedNames:readonly string[];subjectRights:"SATISFIED"|"REVIEW_REQUIRED";expectedResponder:boolean;hasOpenReview:boolean};
export function evaluateAuthorityAnswer(wording:ConsentAuthorityPolicyWording,answer:ConsentAuthorityAnswer,facts:ConsentAuthorityFacts,isSelf:boolean){
 const reasons:string[]=[];
 if(wording.privacyNotice&&answer.privacyNoticeAcknowledged!==true)return {outcome:"DECLINED" as const,reasons:["PRIVACY_NOTICE_NOT_ACKNOWLEDGED"]};
 if(!answer.intentConfirmed)return {outcome:"DECLINED" as const,reasons:["INTENT_NOT_CONFIRMED"]};
 const normalize=(name:string)=>name.normalize("NFKC").trim().replace(/\s+/g," ").toLowerCase();
 if(!facts.expectedNames.some(name=>normalize(name)===normalize(answer.signedName)))reasons.push("NAME_REVIEW");
 if(!answer.authorityConfirmed||answer.basis==="UNSURE")reasons.push("AUTHORITY_UNCERTAIN");
 if(answer.knownObjection!=="NO")reasons.push("OBJECTION_REVIEW");
 if(!facts.expectedResponder)reasons.push("RESPONDER_REVIEW");
 if(facts.subjectRights!=="SATISFIED")reasons.push("SUBJECT_RIGHTS_REVIEW");
 if(facts.hasOpenReview!==false)reasons.push("OPEN_REVIEW");
 if(answer.basis==="SELF"&&(!isSelf||!wording.allowSelfDeclarations))reasons.push("SELF_DECLARATION_REVIEW");
 if(answer.basis==="GUARDIAN"&&(isSelf||!wording.allowGuardianDeclarations))reasons.push("GUARDIAN_DECLARATION_REVIEW");
 return {outcome:reasons.length===1&&reasons[0]==="OPEN_REVIEW"?"WAITING_REVIEW" as const:reasons.length?"REVIEW_REQUIRED" as const:"ACCEPTED" as const,reasons};
}
