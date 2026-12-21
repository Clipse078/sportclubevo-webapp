import {describe,it,expect} from "vitest";
import {periods,schedule,totals,type Deal} from "./periods";
const base:Deal={id:"annual",sponsorId:"s",sponsor:{name:"Fiktiv",status:"ACTIVE"},title:"Verein",eventId:null,event:null,
 firstOn:"2026-07-01",endOn:"2028-06-30",amountMinor:75000,annual:true,display:false,benefit:"",costCenter:"Club",requests:[]};
describe("Sponsoring",()=>{
 it("keeps separate billing dates and restores leap days",()=>{
   expect(periods(base)).toEqual(["2026-07-01","2027-07-01"]);
   expect(periods({...base,firstOn:"2024-02-29"})).toEqual(["2024-02-29","2025-02-28","2026-02-28","2027-02-28","2028-02-29"]);
 });
 it("does not double count the annual and tournament invoice",()=>{
   const paid={id:"a",period:base.firstOn,state:"ISSUED",note:"",invoice:{number:"1",status:"PAID",sentAt:null,dueOn:"2026-07-31",amountMinor:75000}};
   const cup={...base,id:"cup",amountMinor:30000,annual:false,requests:[{...paid,id:"b",invoice:{...paid.invoice,number:"2",amountMinor:30000,status:"OPEN"}}]};
   const rows=schedule([{...base,requests:[paid]},cup],"2026-12-21");
   expect(totals(rows)).toEqual({vereinbart:180000,fakturiert:105000,bezahlt:75000,offen:30000,überfällig:30000,geplant:75000});
   cup.requests[0].invoice.status="VOID";
   expect(totals(schedule([cup],"2026-12-21")).offen).toBe(0);
 });
 it("separates pending requests from receivables",()=>{
   const rows=schedule([{...base,requests:[{id:"x",period:base.firstOn,state:"REQUESTED",note:"",invoice:null}]}],"2026-12-21");
   expect(rows.map(r=>r.status)).toEqual(["Angefordert","Geplant"]);
   expect(totals(rows).offen).toBe(0);
 });
});
