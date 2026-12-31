import {describe,it,expect} from "vitest";
import {parseSupplierQuote,assessSupplierQuote} from "./supplier-quote-policy";
const policy={enabled:true,thresholdAmountMinor:15000,thresholdCurrency:"CHF",baseCurrency:"CHF",persisted:true};
describe("canonical policy for a non-binding supplier quote",()=>{
  it("uses integer minor units and the canonical inclusive boundary",()=>{
    expect(parseSupplierQuote("149,99","CHF")).toEqual({amountMinor:14999,currency:"CHF"});
    expect(assessSupplierQuote(parseSupplierQuote("149.99","CHF"),policy).explanationKind).toBe("NOT_REQUIRED_BELOW_THRESHOLD");
    expect(assessSupplierQuote(parseSupplierQuote("150.00","CHF"),policy).explanationKind).toBe("REQUIRED_AT_OR_ABOVE_THRESHOLD");
    expect(assessSupplierQuote(parseSupplierQuote("150","EUR"),policy).explanationKind).toBe("REQUIRED_CURRENCY_MISMATCH");
    expect(assessSupplierQuote(parseSupplierQuote("150","CHF"),{...policy,enabled:false}).explanationKind).toBe("POLICY_DISABLED");
    expect(assessSupplierQuote(parseSupplierQuote("1","CHF"),{...policy,thresholdAmountMinor:0,persisted:false}).approvalRequired).toBe(true);
  });
  it("does not coerce malformed, unconfigured, fractional or overflowing quotes",()=>{
    for(const value of ["0","-1","1e3","1.001","1,000","21474836.48",""])expect(()=>parseSupplierQuote(value,"CHF")).toThrow();
    expect(()=>parseSupplierQuote("1.5","JPY")).toThrow();
    expect(parseSupplierQuote("1.234","KWD").amountMinor).toBe(1234);
    expect(()=>parseSupplierQuote("1","XXX")).toThrow();
    expect(()=>assessSupplierQuote(parseSupplierQuote("1","CHF"),{...policy,baseCurrency:"EUR"})).toThrow();
    expect(()=>assessSupplierQuote(parseSupplierQuote("1","CHF"),{...policy,baseCurrency:null})).toThrow();
  });
});
