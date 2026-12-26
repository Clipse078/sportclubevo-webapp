import {test,expect} from "vitest";
import {decisionLabel,historicalSource,type ConsentEvent} from "./consent-log";
const now=new Date("2026-12-25");
const row:ConsentEvent={
 category:"WEBSITE_GROUP_PHOTOS",sequence:1,decision:"GRANTED",createdAt:new Date("2026-12-23"),
 templateVersionId:"template",wordingHash:"v1",authority:{
   tenantId:"t",actorPersonId:"adult",subjectPersonId:"subject",verifiedAt:new Date("2026-12-22"),
   validUntil:null,actor:{isActive:true,tenantId:"t"},templateVersionId:"template",wordingHash:"v1"
 }
};
const check=(patch:Partial<ConsentEvent["authority"]>,links=["adult"])=>historicalSource(
  {...row,authority:{...row.authority,...patch}},"t","subject",new Map(links.map(id=>[id,new Date("2026-01-01")] as const)),now);
test("linked representative requires matching evidence and active actor",()=>{
 expect(check({})).toBe("Vertretung mit Nachweis");
 expect(check({},[])).toBe("Vertretung prüfen");
 expect(check({actorPersonId:"subject"},[])).toBe("Selbstauskunft");
 for(const patch of [{tenantId:"other"},{subjectPersonId:"other"},{templateVersionId:"other"},
   {wordingHash:"other"},{actor:{isActive:false,tenantId:"t"}},{actor:{isActive:true,tenantId:"elsewhere"}},{verifiedAt:new Date(NaN)},{validUntil:new Date(NaN)},{verifiedAt:now},{validUntil:now}]){
   expect(check(patch)).toBe("Nachweis prüfen");
 }
});
test("a withdrawal never renders as a grant",()=>{
 expect(decisionLabel("WITHDRAWN")).toBe("Widerrufen");
 expect(decisionLabel("DENIED")).toBe("Abgelehnt");
 expect(decisionLabel("APPROVED")).toBe("Unbekannt");
});
