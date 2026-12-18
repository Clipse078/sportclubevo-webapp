import {createHash} from "node:crypto";
import {CONSENT_CATEGORIES} from "./categories";
import type {ConsentProfileProjection} from "./decision-core";
export type ConsentOnboardingInput={
 tenantId:string;personId:string;seasonKey:string;templateVersionId:string;wordingHash:string;
 profile:ConsentProfileProjection|null;
 responders:ReadonlyArray<{personId:string;hasEmail:boolean;newlyLinked:boolean;authority:"VERIFIED"|"UNVERIFIED"|"DISPUTED"}>;
};
export function planConsentOnboarding(input:ConsentOnboardingInput){
 if(input.profile&&(input.profile.tenantId!==input.tenantId||input.profile.personId!==input.personId))throw Error("Consent onboarding scope mismatch");
 const validId=(value:unknown)=>typeof value==="string"&&Boolean(value.trim())&&value.length<=180&&!/[\u0000-\u001f\u007f]/.test(value);
 if(![input.tenantId,input.personId,input.templateVersionId,...input.responders.map(responder=>responder.personId)].every(validId)||new Set(input.responders.map(responder=>responder.personId)).size!==input.responders.length||!/^[a-f0-9]{64}$/.test(input.wordingHash))throw Error("Invalid consent onboarding scope");
 const needsAnswers=!input.profile||input.profile.templateVersionId!==input.templateVersionId||CONSENT_CATEGORIES.some(category=>!["GRANTED","DENIED","WITHDRAWN"].includes(input.profile!.states[category]));
 const disputed=input.responders.filter(responder=>responder.authority==="DISPUTED");
 type Task={key:string;kind:"CONTACT_REQUIRED"|"VERIFY_AND_DECLARE"|"CLUB_REVIEW";responderPersonId:string|null;needsAnswers:boolean};
 const tasks:Task[]=[];
 function add(kind:Task["kind"],personId:string|null){
  const key=createHash("sha256").update(JSON.stringify(["sce-consent-onboarding-v1",input.tenantId,input.personId,personId,input.templateVersionId,input.wordingHash,kind])).digest("hex");
  if(!tasks.some(task=>task.key===key))tasks.push({key,kind,responderPersonId:personId,needsAnswers});
 }
 if(disputed.length){for(const responder of disputed)add("CLUB_REVIEW",responder.personId);return {needsAnswers,requiresPublicationReview:true,tasks};}
 const targets=input.responders.filter(responder=>needsAnswers||responder.newlyLinked);
 if(needsAnswers&&!targets.length)add("CONTACT_REQUIRED",null);
 for(const responder of targets)add(responder.hasEmail?"VERIFY_AND_DECLARE":"CONTACT_REQUIRED",responder.personId);
 // A rollover alone is intentionally absent from the task key and decision rules.
 return {needsAnswers,requiresPublicationReview:false,tasks};
}
