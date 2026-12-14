import {CONSENT_CATEGORIES,type ConsentCategory} from "./categories";
export type ConsentFormAnswer="GRANTED"|"DENIED"|"WITHDRAWN"|"UNCHANGED";
export type ConsentFormDraft=Partial<Record<ConsentCategory,ConsentFormAnswer>>;
export function consentFormSelections(draft:ConsentFormDraft,withdrawalOnly:boolean){
 const allowed=withdrawalOnly?["WITHDRAWN","UNCHANGED"]:["GRANTED","DENIED"];
 if(CONSENT_CATEGORIES.some(category=>!allowed.includes(draft[category]??"")))return null;
 const selections=CONSENT_CATEGORIES.flatMap(category=>{
  const decision=draft[category]!;
  return decision==="UNCHANGED"?[]:[{category,decision:decision as "GRANTED"|"DENIED"|"WITHDRAWN"}];
 });
 return selections.length?selections:null;
}
