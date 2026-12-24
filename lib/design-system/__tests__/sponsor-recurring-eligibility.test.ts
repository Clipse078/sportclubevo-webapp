import {describe,expect,it} from "vitest";
import {recurringBillingEligibility,canRequestRecurringPeriod,annualAnniversary} from "@/lib/sponsoring/engagements/recurrence";
import {periods,schedule,type Deal} from "@/lib/sponsoring/engagements/periods";
const day="2026-12-23", first="2027-01-01", contract={status:"ACTIVE",startDate:"2026-01-01",endDate:"2028-12-31"};
describe("Recurring contract eligibility",()=>{
 it("requires an ongoing active contract and a second covered anniversary",()=>{
  expect(recurringBillingEligibility(contract,first,day).allowed).toBe(true);
  for(const c of [null,{...contract,status:"DRAFT"},{...contract,status:"PAUSED"},{...contract,status:"TERMINATED"},{...contract,startDate:"2027-01-01"},{...contract,endDate:"2026-12-22"},{...contract,endDate:"2027-01-31"},{...contract,endDate:null}]){
   expect(recurringBillingEligibility(c,first,day).allowed).toBe(false);
  }
  for(const first of ["","2025-12-31","2028-01-01","2027-02-30"])expect(recurringBillingEligibility(contract,first,day).allowed).toBe(false);
  expect(recurringBillingEligibility({...contract,endDate:"2028-01-01"},first,day).allowed).toBe(true);
  expect(annualAnniversary("2028-02-29",2029)).toBe("2029-02-28");
 });
 it("keeps February anniversaries inclusive across leap years and non-leap centuries",()=>{
  // The first date stays the reference even after the anniversary was clamped.
  const lastFebruary=(year:number)=>new Date(Date.UTC(year,2,0)).toISOString().slice(0,10);
  for(let year=2000;year<2400;year++){
   const firstOn=lastFebruary(year);
   const anniversary=firstOn.endsWith("-29")?lastFebruary(year+1):`${year+1}-02-28`;
   const active={status:"ACTIVE",startDate:firstOn,endDate:anniversary};
   const early={...active,endDate:`${year+1}-02-27`};
   expect(recurringBillingEligibility(active,firstOn,firstOn).allowed).toBe(true);
   expect(recurringBillingEligibility(early,firstOn,firstOn).allowed).toBe(false);
   expect(periods({annual:true,firstOn,endOn:active.endDate})).toEqual([firstOn,anniversary]);
   expect(periods({annual:false,firstOn,endOn:active.endDate})).toEqual([firstOn]);
   expect(periods({annual:true,firstOn,endOn:early.endDate})).toEqual([firstOn]);
  }
  const dates=periods({annual:true,firstOn:"2096-02-29",endOn:"2104-02-29"});
  expect(dates[4]).toBe("2100-02-28");
  expect(dates[8]).toBe("2104-02-29");
 });
 it("holds only new linked annual requests on inactive contracts, preserving legacy, one-off and contractual arrears",()=>{
  const deal={annual:true,contractId:"contract",contract};
  expect(canRequestRecurringPeriod(deal,first)).toBe(true);
  expect(canRequestRecurringPeriod({...deal,contract:{...contract,status:"PAUSED"}},first)).toBe(false);
  expect(canRequestRecurringPeriod({...deal,contract:null},first)).toBe(false);
  expect(canRequestRecurringPeriod(deal,"2029-01-01")).toBe(false);
  expect(canRequestRecurringPeriod({...deal,annual:false,contract:null},first)).toBe(true);
  expect(canRequestRecurringPeriod({...deal,contractId:null,contract:null},first)).toBe(true);
  const row:Deal={...deal,contract:{...contract,status:"TERMINATED"},id:"d",sponsorId:"s",title:"Test",amountMinor:100,firstOn:first,endOn:"2028-12-31",costCenter:"",benefit:"",display:false,eventId:null,event:null,sponsor:{name:"Test",status:"ACTIVE"},requests:[{id:"r",period:"2027-01-01",state:"REQUESTED",note:"",invoice:null}]};
  expect(schedule([row],"2028-01-01").map(r=>r.status)).toEqual(["Angefordert","Vertrag prüfen"]);
 });
});
