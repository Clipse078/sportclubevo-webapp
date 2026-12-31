import {isIso4217Currency} from "@/lib/finance/tenant-scope";
export type NominalAmount={amountMinor:number;currency:string};
export type NominalVariance=
  |{kind:"MATCH"|"ABOVE"|"BELOW";deltaMinor:number;currency:string}
  |{kind:"CURRENCY_MISMATCH";billCurrency:string;commitmentCurrency:string}
  |{kind:"INVALID"};
export function validNominalAmount(a:NominalAmount){
  return Number.isSafeInteger(a.amountMinor)&&a.amountMinor>0&&a.amountMinor<=2147483647&&isIso4217Currency(a.currency);
}
/** Pure whole-document nominal comparison. It does not assign actuals,
 * assert equivalent tax bases, infer a relationship, reserve or post money. */
export function compareReceiptBillNominalAmounts(bill:NominalAmount,commitment:NominalAmount):NominalVariance{
  if(!validNominalAmount(bill)||!validNominalAmount(commitment))return {kind:"INVALID"};
  if(bill.currency!==commitment.currency)return {kind:"CURRENCY_MISMATCH",billCurrency:bill.currency,commitmentCurrency:commitment.currency};
  const deltaMinor=bill.amountMinor-commitment.amountMinor;
  return {kind:deltaMinor===0?"MATCH":deltaMinor>0?"ABOVE":"BELOW",deltaMinor,currency:bill.currency};
}
export function eligibleComparisonCommitment(row:{lifecycleStatus:string;approvalStatus:string}){
  return ["ACTIVE","FULFILLED"].includes(row.lifecycleStatus)&&["APPROVED","NOT_REQUIRED"].includes(row.approvalStatus);
}
