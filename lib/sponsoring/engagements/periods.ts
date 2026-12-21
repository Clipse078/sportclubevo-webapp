export type Deal = {
 id:string; sponsorId:string; title:string; amountMinor:number; annual:boolean; automatic?:boolean; firstOn:string; endOn:string;
 costCenter:string; benefit:string; display:boolean; eventId:string|null;
 sponsor:{name:string;status:string}; event:{title:string}|null;
 requests:{id:string;period:string;state:string;note:string;invoice:{
 number:string;status:string;dueOn:string;sentAt:Date|string|null;amountMinor:number
 }|null}[]
};
export function periods(d:Pick<Deal,"firstOn"|"endOn"|"annual">) {
 const dates=[d.firstOn];
 if(d.annual) for(let y=Number(d.firstOn.slice(0,4))+1;y<=Number(d.endOn.slice(0,4));y++){
   let day=y+d.firstOn.slice(4);
   if(new Date(day).toISOString().slice(0,10)!==day) day=y+"-02-28";
   if(day<=d.endOn) dates.push(day);
 }
 return dates;
}
export function schedule(deals:Deal[],day:string){
 return deals.flatMap(d=>{
   const requests=new Map(d.requests.map(r=>[r.period,r]));
   return periods(d).map(period=>{
     const request=requests.get(period), invoice=request?.invoice;
     const status=invoice ? invoice.status==="VOID"?"Storniert":invoice.status==="PAID"?"Bezahlt":
       invoice.status!=="OPEN"?"Prüfen":invoice.dueOn<day?"Überfällig":"Offen":
       request ? request.state==="QUESTION"?"Rückfrage":request.state==="REJECTED"?"Abgelehnt":"Angefordert":
       d.sponsor.status!=="ACTIVE"?"Inaktiv":period>day?"Geplant":"Zu fakturieren";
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
