"use client";
import {useState} from "react";
import type {Deal} from "@/lib/sponsoring/engagements/periods";
import {rappen} from "@/lib/finance/invoicing/model";
import {recurringBillingEligibility} from "@/lib/sponsoring/engagements/recurrence";
import {EngagementDesk} from "./EngagementDesk";
import type {SponsorContractRow} from "./SponsorContractsSection";
const contracts: SponsorContractRow[] = [
 {id:"annual-contract",status:"ACTIVE",startDate:"2026-07-01",endDate:"2028-06-30",cancellationNoticeDays:null,internalNotes:null},
 {id:"cup-contract",status:"ACTIVE",startDate:"2026-12-01",endDate:"2027-01-24",cancellationNoticeDays:null,internalNotes:null},
];

const seed:Deal={id:"annual",title:"Vereinssponsoring",sponsorId:"demo",sponsor:{name:"Beispiel AG",status:"ACTIVE"},
 annual:true,contractId:"annual-contract",contract:contracts[0],firstOn:"2026-07-01",endOn:"2028-06-30",amountMinor:75000,costCenter:"Verein",benefit:"Bandenwerbung",
 display:false,event:null,eventId:null,requests:[{id:"one",period:"2026-07-01",state:"ISSUED",note:"",
 invoice:{number:"DEMO-001",status:"PAID",sentAt:"2026-07-01",dueOn:"2026-07-31",amountMinor:75000}}]};
const initial=[seed,{...seed,id:"cup",title:"Turniersponsoring",annual:false,event:{title:"Marcel Fischer Cup 2027"},
 eventId:"mfc",contractId:"cup-contract",contract:contracts[1],costCenter:"MFC 2027",amountMinor:30000,firstOn:"2026-12-01",endOn:"2027-01-24",requests:[]}];
export function BillingExample({day}:{day:string}){
 const simulationDay=day<"2026-12-21"?"2026-12-21":day;
 const [deals,set]=useState<Deal[]>(initial);
 const [finance,toggle]=useState(false);
 const [version,reset]=useState(0);
 async function simulate(raw:unknown){
   const d=raw as {action:string;items:{id:string;period:string}[];id:string;note:string;state:string;dueOn:string;
   amount:string;title:string;firstOn:string;contractId:string|null;costCenter:string;annual:boolean;automatic:boolean;benefit:string;eventId:string|null;display:boolean};
   if(d.action==="add"){
     const contract=contracts.find(c=>c.id===d.contractId);
     const endOn=contract?.endDate??d.firstOn;
     if((!contract&&!d.eventId)||(d.contractId&&!contract)||!rappen(d.amount)||endOn<d.firstOn||Number(endOn.slice(0,4))-Number(d.firstOn.slice(0,4))>10)return {error:"Betrag und Zeitraum prüfen."};
     if(d.annual){const eligibility=recurringBillingEligibility(contract,d.firstOn,simulationDay);if(!eligibility.allowed)return {error:eligibility.reason};}
     set([...deals,{...seed,...d,display:false,contract,endOn,id:crypto.randomUUID(),amountMinor:rappen(d.amount),requests:[],event:d.eventId?{title:"Marcel Fischer Cup 2027"}:null}]);
   }else set(deals.map(deal=>{
     if(d.action==="request"){
       const items=d.items.filter(i=>i.id===deal.id);
       return {...deal,requests:[...deal.requests.filter(r=>!items.some(i=>i.period===r.period)),
       ...items.map(i=>({id:crypto.randomUUID(),period:i.period,state:"REQUESTED",note:d.note,invoice:null}))]};
     }
     return {...deal,requests:deal.requests.map(r=>r.id!==d.id?r:d.action==="issue"?
       {...r,state:"ISSUED",invoice:{number:"DEMO-"+(1+deals.flatMap(x=>x.requests).filter(x=>x.invoice).length),amountMinor:deal.amountMinor,status:"OPEN",sentAt:null,dueOn:d.dueOn}}:
       {...r,note:d.note,state:d.state})};
   }));
   return {error:""};
 }
 return <div className="mx-auto max-w-[1180px] space-y-4">
 <p>Simulation · Beispiel AG · Keine Speicherung, kein Versand. Fordere die Cup-Rechnung an und wechsle zu Finanzen.</p>
 <div className="flex flex-wrap gap-2">
 <button className={finance?"fca-button-secondary":"fca-button-primary"} onClick={()=>toggle(false)}>Sponsoring</button>
 <button className={finance?"fca-button-primary":"fca-button-secondary"} onClick={()=>toggle(true)}>Finanzen</button>
 <button className="fca-button-secondary" onClick={()=>{set(initial);toggle(false);reset(version+1)}}>Neu starten</button>
 <button className="fca-button-secondary" disabled={!deals.some(x=>x.requests.some(r=>r.invoice?.status==="OPEN"))}
 onClick={()=>set(deals.map(x=>({...x,requests:x.requests.map(r=>r.invoice?.status==="OPEN"?{...r,invoice:{...r.invoice,status:"PAID"}}:r)})))}>Zahlung simulieren</button></div>
 <EngagementDesk key={String(finance)+version} simulate={simulate} day={simulationDay} finance={finance} manage={!finance} sponsorId={finance?undefined:"demo"} deals={deals}
 contracts={contracts}
 events={[{id:"mfc",title:"Marcel Fischer Cup 2027"}]}
 debtors={[{key:"sponsor:demo",name:"Beispiel AG",email:"finance@example.org",street:"Musterweg",houseNumber:"1",postalCode:"4123",city:"Allschwil",countryCode:"CH"}]}/>
 </div>;
}
