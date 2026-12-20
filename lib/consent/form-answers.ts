import {clubImageSelections} from "./club-images";
import {CONSENT_CATEGORIES,type ConsentCategory} from "./categories";
export type ConsentFormAnswer="GRANTED"|"DENIED"|"WITHDRAWN"|"UNCHANGED";
export type ConsentFormDraft=Partial<Record<ConsentCategory,ConsentFormAnswer>>;
export function consentFormSelections(draft:ConsentFormDraft,withdrawalOnly:boolean,choiceMode?:"CLUB_MEDIA",canWithdraw=false){
 if(choiceMode==="CLUB_MEDIA"){const answer=draft.WEBSITE_GROUP_PHOTOS;if(!answer||answer==="UNCHANGED"||(withdrawalOnly?answer!=="WITHDRAWN":answer!=="GRANTED"&&answer!=="DENIED"&&!(canWithdraw&&answer==="WITHDRAWN")))return null;return clubImageSelections(answer);}

 const allowed=withdrawalOnly?["WITHDRAWN","UNCHANGED"]:["GRANTED","DENIED"];
 if(CONSENT_CATEGORIES.some(category=>!allowed.includes(draft[category]??"")))return null;
 const selections=CONSENT_CATEGORIES.flatMap(category=>{
  const decision=draft[category]!;
  return decision==="UNCHANGED"?[]:[{category,decision:decision as "GRANTED"|"DENIED"|"WITHDRAWN"}];
 });
 return selections.length?selections:null;
}
