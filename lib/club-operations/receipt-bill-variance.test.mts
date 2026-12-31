import {describe,it,expect} from "vitest";
import {compareReceiptBillNominalAmounts,eligibleComparisonCommitment} from "./receipt-bill-variance";
const amount=(amountMinor:number,currency="CHF")=>({amountMinor,currency});
describe("read-only canonical bill and commitment nominal amount comparison",()=>{
  it("compares integer minor units without inferring an actual or tax split",()=>{
    expect(compareReceiptBillNominalAmounts(amount(15000),amount(12000))).toEqual({kind:"ABOVE",deltaMinor:3000,currency:"CHF"});
    expect(compareReceiptBillNominalAmounts(amount(15000),amount(15000))).toEqual({kind:"MATCH",deltaMinor:0,currency:"CHF"});
    expect(compareReceiptBillNominalAmounts(amount(12000),amount(15000))).toEqual({kind:"BELOW",deltaMinor:-3000,currency:"CHF"});
  });
  it("does not convert mismatched currencies or malformed amounts",()=>{
    expect(compareReceiptBillNominalAmounts(amount(15000),amount(12000,"EUR"))).toEqual({kind:"CURRENCY_MISMATCH",billCurrency:"CHF",commitmentCurrency:"EUR"});
    for(const value of [0,-1,1.5,Number.NaN,2147483648])expect(compareReceiptBillNominalAmounts(amount(value),amount(10))).toEqual({kind:"INVALID"});
    expect(compareReceiptBillNominalAmounts(amount(10,"XXX"),amount(10))).toEqual({kind:"INVALID"});
  });
  it("allows only active/fulfilled, approved or approval-not-required commitments",()=>{
    expect(eligibleComparisonCommitment({lifecycleStatus:"ACTIVE",approvalStatus:"APPROVED"})).toBe(true);
    expect(eligibleComparisonCommitment({lifecycleStatus:"FULFILLED",approvalStatus:"NOT_REQUIRED"})).toBe(true);
    for(const lifecycleStatus of ["DRAFT","SUBMITTED","CANCELLED"])expect(eligibleComparisonCommitment({lifecycleStatus,approvalStatus:"APPROVED"})).toBe(false);
    for(const approvalStatus of ["PENDING","REJECTED"])expect(eligibleComparisonCommitment({lifecycleStatus:"ACTIVE",approvalStatus})).toBe(false);
  });
});
