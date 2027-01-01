import {describe,expect,it} from "vitest";
import {summarizeFundingPlan,type BoundFundingRow} from "@/lib/finance/budget/season-funding-attribution";
const row=(id:string,approvedMinor:number,bookedMinor:number,committedMinor:number):BoundFundingRow=>({
  id,amountMinor:approvedMinor,approvedMinor,bookedMinor,committedMinor,
  attributedRemainderMinor:approvedMinor-bookedMinor-committedMinor,
});
describe("complete reviewed funding plan summary",()=>{
  it("adds every exact reviewed slice without counting a booked amount twice",()=>{
    expect(summarizeFundingPlan([row("a",25000,5000,10000),row("b",35000,7000,8000)]))
      .toEqual({approvedMinor:60000,bookedMinor:12000,committedMinor:18000,attributedRemainderMinor:30000});
  });
  it("returns exact zero values for no rows",()=>{
    expect(summarizeFundingPlan([])).toEqual({approvedMinor:0,bookedMinor:0,committedMinor:0,attributedRemainderMinor:0});
  });
  it("rejects duplicate IDs, inconsistent balances and noninteger amounts",()=>{
    const valid=row("a",10000,1000,1000);
    expect(summarizeFundingPlan([valid,valid])).toBeNull();
    expect(summarizeFundingPlan([{...valid,attributedRemainderMinor:9999}])).toBeNull();
    expect(summarizeFundingPlan([{...valid,amountMinor:9999}])).toBeNull();
    expect(summarizeFundingPlan([row("decimal",10000.5,0,0)])).toBeNull();
    expect(summarizeFundingPlan([row("negative",10000,-1,0)])).toBeNull();
  });
  it("fails closed if full-plan integer totals exceed safe precision",()=>{
    expect(summarizeFundingPlan([row("a",Number.MAX_SAFE_INTEGER,0,0),row("b",1,0,0)])).toBeNull();
  });
});
