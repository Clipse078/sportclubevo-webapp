import {expect,it} from "vitest";
import {commitmentPeriods} from "../commitment/commitment-periods";
import {nextFinanceYearDates} from "../setup/finance-year-date-input";

it("keeps mixed currencies separate, combines days and retains undated commitments",()=>{
  const entry=(currency:string,day:string|null,amountMinor:number)=>({
    currency,expectedPaymentDate:day?new Date(day):null,_count:{_all:1},_sum:{amountMinor}
  });
  expect(commitmentPeriods([entry("CHF",null,7),entry("EUR","2026-03-01",500),
    entry("CHF","2026-03-01",120),entry("CHF","2026-03-31",80)])).toEqual([
      {currency:"CHF",month:"2026-03",count:2,amountMinor:200},
      {currency:"CHF",month:null,count:1,amountMinor:7},
      {currency:"EUR",month:"2026-03",count:1,amountMinor:500},
    ]);
});

it("suggests the next club season and handles leap years and initial setup",()=>{
  expect(nextFinanceYearDates([{endDate:"2027-06-30"},{endDate:"2026-06-30"}]))
    .toEqual({startDate:"2027-07-01",endDate:"2028-06-30"});
  expect(nextFinanceYearDates([{endDate:"2023-02-28"}]))
    .toEqual({startDate:"2023-03-01",endDate:"2024-02-29"});
  expect(nextFinanceYearDates([],new Date("2029-06-12")))
    .toEqual({startDate:"2029-01-01",endDate:"2029-12-31"});
});
