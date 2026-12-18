import {ConsentDecisionConflictError} from "./decision-conflict";
import {CONSENT_CATEGORIES,type ConsentCategory} from "./categories";
export const CLUB_IMAGE_CATEGORIES:readonly ConsentCategory[]=["WEBSITE_GROUP_PHOTOS","WEBSITE_INDIVIDUAL_PHOTOS","SOCIAL_GROUP_PHOTOS","SOCIAL_INDIVIDUAL_PHOTOS","PRINT_PUBLICATIONS","VIDEO_PUBLICATION"];
export function clubImageSelections(answer:"GRANTED"|"DENIED"|"WITHDRAWN"){
 if(!["GRANTED","DENIED","WITHDRAWN"].includes(answer))throw Error("Invalid club image answer");
 return CONSENT_CATEGORIES.flatMap<{category:ConsentCategory;decision:"GRANTED"|"DENIED"|"WITHDRAWN"}>(category=>answer==="WITHDRAWN"?(CLUB_IMAGE_CATEGORIES.includes(category)?[{category,decision:"WITHDRAWN" as const}]:[]):[{category,decision:CLUB_IMAGE_CATEGORIES.includes(category)?answer:"DENIED" as const}]);
}
export function validateClubImageSelections(selections:readonly {category:ConsentCategory;decision:string}[]){
 const first=selections.find(s=>s.category==="WEBSITE_GROUP_PHOTOS")?.decision;
 if(first!=="GRANTED"&&first!=="DENIED"&&first!=="WITHDRAWN")throw new ConsentDecisionConflictError("Invalid club image submission");
 const expected=clubImageSelections(first),actual=new Map(selections.map(s=>[s.category,s.decision]));
 if(actual.size!==selections.length||expected.length!==selections.length||expected.some(s=>actual.get(s.category)!==s.decision))throw new ConsentDecisionConflictError("Invalid club image submission");
}
