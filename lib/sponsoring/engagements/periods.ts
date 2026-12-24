import {annualAnniversary,canRequestRecurringPeriod,type BillingContract} from "./recurrence";
export type Deal = {
 id:string; sponsorId:string; title:string; amountMinor:number; annual:boolean; automatic?:boolean; firstOn:string; endOn:string; contractId?:string|null; contract?:BillingContract|null;
 costCenter:string; benefit:string; display:boolean; eventId:string|null;
 sponsor:{name:string;status:string}; event:{title:string;type?:string}|null;
 requests:{id:string;period:string;state:string;workflowVersion?:number;note:string;invoice:{
 number:string;status:string;dueOn:string;sentAt:Date|string|null;amountMinor:number
 }|null}[]
};
export function periods(d:Pick<Deal,"firstOn"|"endOn"|"annual">) {
 const dates=[d.firstOn];
 if(d.annual) for(let y=Number(d.firstOn.slice(0,4))+1;y<=Number(d.endOn.slice(0,4));y++){
   const day=annualAnniversary(d.firstOn,y);
   if(day<=d.endOn) dates.push(day);
 }
 return dates;
}
export function schedule(deals:Deal[],day:string){
 return deals.flatMap(d=>{
   const requests=new Map(d.requests.map(r=>[r.period,r]));
   // Historical requests remain visible if a linked contract is shortened.
   return [...new Set([...periods(d),...requests.keys()])].sort().map(period=>{
     const request=requests.get(period), invoice=request?.invoice;
     const status=invoice ? invoice.status==="VOID"?"Storniert":invoice.status==="PAID"?"Bezahlt":
       invoice.status!=="OPEN"?"Prüfen":invoice.dueOn<day?"Überfällig":"Offen":
       request ? request.state==="QUESTION"?"Rückfrage":request.state==="REJECTED"?"Abgelehnt":"Angefordert":
       d.sponsor.status!=="ACTIVE"?"Inaktiv":!canRequestRecurringPeriod(d,period)?"Vertrag prüfen":period>day?"Geplant":"Zu fakturieren";
     return {d,period,request,invoice,status,amount:invoice?.amountMinor??d.amountMinor};
   });
 }).sort((a,b)=>a.period.localeCompare(b.period));
}
export type Entry=ReturnType<typeof schedule>[number];
export function totals(rows:Entry[]){
 const sum=(test:(r:Entry)=>boolean)=>rows.reduce((n,r)=>n+(test(r)?r.amount:0),0);
 return {vereinbart:sum(()=>true),fakturiert:sum(r=>!!r.invoice&&r.status!=="Storniert"),
 bezahlt:sum(r=>r.status==="Bezahlt"),offen:sum(r=>r.invoice?.status==="OPEN"),
 überfällig:sum(r=>r.status==="Überfällig"),geplant:sum(r=>r.status==="Geplant")};
}

export function outlook(rows:Entry[],day:string){
 const quarters=new Map<string,number>();
 const renewals=new Map<string,Deal>();
 for(const r of rows){
   if(["Geplant","Zu fakturieren","Angefordert","Rückfrage"].includes(r.status)&&r.d.sponsor.status==="ACTIVE"){
     const key=r.period.slice(0,4)+" Q"+Math.ceil(Number(r.period.slice(5,7))/3);
     quarters.set(key,(quarters.get(key)??0)+r.amount);
   }
   if(r.d.annual&&r.d.sponsor.status==="ACTIVE"&&r.d.endOn>=day&&Date.parse(r.d.endOn)-Date.parse(day)<=90*86400000)
     renewals.set(r.d.id,r.d);
 }
 return {quarters:Array.from(quarters),renewals:Array.from(renewals.values()).sort((a,b)=>a.endOn.localeCompare(b.endOn))};
}
export function benefitHref(d:Deal,label:string){
 const params=new URLSearchParams({title:[d.sponsor.name,label].join(" · ").slice(0,160)});
 if(d.eventId&&d.event?.type){
   params.set("contextType",d.event.type==="TOURNAMENT"?"TOURNAMENT":"CLUB_EVENT");
   params.set("contextId",d.eventId);
 }
 return "/dashboard/aufgaben/neu?"+params.toString();
}

export function campaignSelection(rows:Entry[]){
 const ids=Array.from(new Set(rows.filter(r=>r.d.sponsor.status==="ACTIVE").map(r=>r.d.sponsorId)));
 const params=new URLSearchParams();
 for(const id of ids)params.append("engagementSponsor",id);
 return {count:ids.length,href:ids.length&&ids.length<=50?"/dashboard/communication/kampagnen/new?"+params:null};
}

/** Gross amounts by current scope and scheduled billing-year; never double-count overlapping labels. */
export function revenueBreakdown(rows:readonly Entry[], group:"event"|"sponsor"|"year") {
 const map=new Map<string,{key:string;name:string;agreed:number;invoiced:number;paid:number;open:number;overdue:number;pending:number}>();
 for(const row of rows){
   const key=group==="event"?(row.d.eventId??"club"):group==="sponsor"?row.d.sponsorId:row.period.slice(0,4);
   const name=group==="event"?(row.d.event?.title??(row.d.eventId?"Anlass":"Verein")):group==="sponsor"?row.d.sponsor.name:key;
   const entry=map.get(key)??{key,name,agreed:0,invoiced:0,paid:0,open:0,overdue:0,pending:0};
   entry.agreed+=row.d.amountMinor;
   if(row.invoice&&row.invoice.status!=="VOID")entry.invoiced+=row.invoice.amountMinor;
   if(row.status==="Bezahlt")entry.paid+=row.amount;
   if(row.invoice?.status==="OPEN"){entry.open+=row.amount;if(row.status==="Überfällig")entry.overdue+=row.amount;}
   if(row.status==="Angefordert"||row.status==="Rückfrage")entry.pending+=row.amount;
   map.set(key,entry);
 }
 return [...map.values()].sort((a,b)=>group==="year"?b.key.localeCompare(a.key):b.agreed-a.agreed||a.name.localeCompare(b.name,"de-CH")||a.key.localeCompare(b.key));
}
