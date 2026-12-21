import {describe,it,expect} from "vitest";
import {campaignSelection,outlook,benefitHref,periods,schedule,totals,type Deal} from "./periods";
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

it("groups remaining amounts and deduplicates renewal work",()=>{
 const d={...base,eventId:"cup",event:{type:"TOURNAMENT",title:"Cup"}};
 const plan=outlook(schedule([d],"2028-06-01"),"2028-06-01");
 expect(plan.quarters).toEqual([["2026 Q3",75000],["2027 Q3",75000]]);
 expect(plan.renewals).toEqual([d]);
 expect(benefitHref(d,"Bande")).toContain("contextType=TOURNAMENT&contextId=cup");
 expect(benefitHref(base,"Bande")).not.toContain("contextId");
});

it("preselects only active organisations once and never falls back to a club-wide campaign",()=>{
 const closed={...base,sponsorId:"closed",sponsor:{...base.sponsor,status:"INACTIVE"}};
 const choose=(ds:Deal[])=>campaignSelection(schedule(ds,"2026-08-01"));
 expect(choose([base,base,closed])).toEqual({count:1,href:"/dashboard/communication/kampagnen/new?engagementSponsor=s"});
 expect(choose([closed]).href).toBeNull();
 expect(choose(Array.from({length:51},(_,i)=>({...base,sponsorId:String(i)}))).href).toBeNull();
});
