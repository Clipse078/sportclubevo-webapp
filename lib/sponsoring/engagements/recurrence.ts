/** Calendar-day rules shared by the engagement form, server action and scheduler. */
export type BillingContract = {status:string;startDate:string;endDate:string|null};
export function annualAnniversary(firstOn:string,year:number):string {
 const date=String(year).padStart(4,"0")+firstOn.slice(4);
 // Existing policy: leap-day anniversaries fall on February 28 in non-leap years.
 return new Date(date).toISOString().slice(0,10)===date?date:String(year).padStart(4,"0")+"-02-28";
}
export function recurringBillingEligibility(contract:BillingContract|undefined|null,firstOn:string,day:string):{allowed:boolean;reason:string}{
 if(!contract)return {allowed:false,reason:"Zuerst einen Vertrag auswählen."};
 if(contract.status!=="ACTIVE"||!contract.endDate||day<contract.startDate||day>contract.endDate)
   return {allowed:false,reason:"Wiederkehrende Rechnungen sind nur bei einem aktiven, laufenden Vertrag möglich."};
 if(!/^\d{4}-\d{2}-\d{2}$/.test(firstOn)||!Number.isFinite(Date.parse(firstOn))||new Date(firstOn).toISOString().slice(0,10)!==firstOn)
   return {allowed:false,reason:"Zuerst die erste Rechnungsanforderung erfassen."};
 if(firstOn<contract.startDate||firstOn>contract.endDate)
   return {allowed:false,reason:"Die erste Rechnungsanforderung muss innerhalb der Vertragslaufzeit liegen."};
 if(Number(firstOn.slice(0,4))>=9999||annualAnniversary(firstOn,Number(firstOn.slice(0,4))+1)>contract.endDate)
   return {allowed:false,reason:"Die Vertragslaufzeit deckt keine weitere Jahresfälligkeit ab."};
 return {allowed:true,reason:"Jährliche Rechnungen bis zum Vertragsende möglich."};
}
export function serializeBillingContract(contract:{status:string;startDate:Date;endDate:Date|null}|null):BillingContract|null {
 return contract?{status:contract.status,startDate:contract.startDate.toISOString().slice(0,10),endDate:contract.endDate?.toISOString().slice(0,10)??null}:null;
}
/** Previously requested periods and legacy unlinked engagements are not changed.
 * New linked annual requests may only cover dates inside the active contract.
 * A past due date within an expired but still active contract remains a contractual receivable.
 */
export function canRequestRecurringPeriod(deal:{annual:boolean;contractId?:string|null;contract?:BillingContract|null},period:string):boolean {
 if(!deal.annual||!deal.contractId)return true;
 const c=deal.contract;
 return !!c&&c.status==="ACTIVE"&&!!c.endDate&&period>=c.startDate&&period<=c.endDate;
}
