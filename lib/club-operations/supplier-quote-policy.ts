import {isIso4217Currency} from "@/lib/finance/tenant-scope";
import {evaluateFinanceCommitmentApprovalRequirement} from "@/lib/finance/commitment/finance-commitment-approval-policy-evaluation";
import type {FinanceCommitmentApprovalPolicySnapshot} from "@/lib/finance/commitment/finance-commitment-approval-policy-contract";
export type QuoteMoney={amountMinor:number;currency:string};
export type QuotePolicy=FinanceCommitmentApprovalPolicySnapshot&{persisted:boolean;baseCurrency:string|null};
export function currencyDigits(currency:string){
  if(!isIso4217Currency(currency))throw Error("Währung prüfen");
  return new Intl.NumberFormat("de-CH",{style:"currency",currency}).resolvedOptions().maximumFractionDigits??2;
}
/** Explicit quoted gross total, never derived from a missing price or stored as an obligation. */
export function parseSupplierQuote(gross:unknown,code:unknown):QuoteMoney {
  if(typeof gross!=="string"||typeof code!=="string"||gross.length>18||code.length>3)throw Error("Angebot prüfen");
  const currency=code.trim().toUpperCase(),digits=currencyDigits(currency);
  const match=/^(\d{1,10})(?:[.,](\d{1,4}))?$/.exec(gross.trim());
  if(!match||(match[2]?.length??0)>digits)throw Error("Angebot prüfen");
  const amount=BigInt(match[1])*BigInt(10**digits)+BigInt((match[2]??"").padEnd(digits,"0")||"0");
  if(amount<BigInt(1)||amount>BigInt(2147483647))throw Error("Angebot prüfen");
  return {amountMinor:Number(amount),currency};
}
export function assessSupplierQuote(quote:QuoteMoney,policy:QuotePolicy){
  if(!policy.baseCurrency||!isIso4217Currency(policy.baseCurrency)||policy.thresholdCurrency!==policy.baseCurrency)throw Error("Finanzwährung oder Richtlinie prüfen");
  const result=evaluateFinanceCommitmentApprovalRequirement({...quote,policy});
  return {quote,policy:{enabled:policy.enabled,persisted:policy.persisted,thresholdAmountMinor:policy.thresholdAmountMinor,thresholdCurrency:policy.thresholdCurrency},...result};
}
export type SupplierQuoteAssessment=ReturnType<typeof assessSupplierQuote>;
export type SupplierQuoteResult={ok:true;assessment:SupplierQuoteAssessment}|{ok:false;message:string};
export function formatQuoteAmount(amount:number,currency:string){
  return new Intl.NumberFormat("de-CH",{style:"currency",currency}).format(amount/(10**currencyDigits(currency)));
}
