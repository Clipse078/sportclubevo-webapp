/** Audience is derived only from the verified invitation's subject/responder IDs. */
export type ConsentAudienceBasis = "SELF" | "GUARDIAN";
export function consentAudienceBasis(subjectPersonId:string,responderPersonId:string):ConsentAudienceBasis {
 return subjectPersonId===responderPersonId?"SELF":"GUARDIAN";
}
export function consentAudienceLabel(basis:ConsentAudienceBasis):string {
 return basis==="SELF"?"Mitglied · Eigene Erklärung":"Eltern / gesetzliche Vertretung";
}
