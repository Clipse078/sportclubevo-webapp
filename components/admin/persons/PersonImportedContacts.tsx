"use client";
import {useEffect,useRef,useState} from "react";
import {readPersonImportedContacts} from "@/app/(admin)/dashboard/persons/import-contact-actions";
import type {ImportedContactRecord} from "@/lib/people/import-contact-queries";
export function PersonImportedContacts({personId,canViewContact}:{personId:string;canViewContact:boolean}){
 const request=useRef(0);
 const [result,setResult]=useState<{personId:string;status:string;records:ImportedContactRecord[];timezone:string}|null>(null);
 useEffect(()=>()=>{request.current++;},[personId,canViewContact]);
 async function load(){
  if(!canViewContact)return;
  const token=++request.current,target=personId;
  setResult({personId:target,status:"loading",records:[],timezone:"UTC"});
  try{
   const response=await readPersonImportedContacts(target);if(request.current!==token)return;
   if(!response.ok){setResult({personId:target,status:"error",records:[],timezone:"UTC"});return;}
   setResult({personId:target,status:response.available?"ready":"unavailable",records:response.records,timezone:response.timezone??"UTC"});
  }catch{if(request.current===token)setResult({personId:target,status:"error",records:[],timezone:"UTC"});}
 }
 if(!canViewContact)return null;
 const current=result?.personId===personId?result:null;
 const status=current?.status??"idle",records=current?.records??[],timezone=current?.timezone??"UTC";
 return <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4"><div className="flex flex-wrap items-center justify-between gap-3"><h3 className="font-semibold">Importierte Kontaktquellen</h3><button type="button" className="min-h-11 font-semibold text-[var(--sce-primary)]" disabled={status==="loading"} onClick={()=>void load()}>Kontaktquellen laden</button></div>
  {status==="idle"?<p className="mt-2 text-sm text-[var(--muted)]">Zusätzliche Kontaktwerte aus importierten Quellen bei Bedarf öffnen.</p>:status==="loading"?<p role="status">Kontaktquellen werden geladen.</p>:status==="error"?<p role="alert">Kontaktquellen sind momentan nicht verfügbar.</p>:status==="unavailable"?<p>Kontaktquellen sind in dieser Umgebung noch nicht verfügbar.</p>:!records.length?<p>Keine importierten Kontaktquellen vorhanden.</p>:<>
   <p className="my-2 text-sm text-[var(--muted)]">Die letzten acht Quellenstände. Abweichende Quellwerte ändern bestehende Profildaten nicht.</p>
   {records.map(record=><details key={record.id} className="border-t border-[var(--border)] py-3"><summary className="min-h-11 cursor-pointer break-words py-2 font-medium">{record.sourceLabel} · {new Intl.DateTimeFormat("de",{timeZone:timezone,dateStyle:"medium",timeStyle:"short",hourCycle:"h23"}).format(new Date(record.createdAt))}</summary>
    {record.contacts?<dl className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
     {Object.entries({Privat:record.contacts.emails.private,Geschäftlich:record.contacts.emails.business,Telefon:record.contacts.phones.private,Mobil:record.contacts.phones.mobile,Mobilbesitzer:record.contacts.phones.mobileOwner,"Geschäft direkt":record.contacts.phones.businessDirect,"Geschäft Zentrale":record.contacts.phones.businessSwitchboard,Strasse:record.contacts.address.street,Adresszusatz:record.contacts.address.additional,Postleitzahl:record.contacts.address.postalCode,Ort:record.contacts.address.city,Region:record.contacts.address.region,Land:record.contacts.address.country}).filter(([,value])=>value).map(([label,value])=><div key={label} className="min-w-0"><dt className="text-[var(--muted)]">{label}</dt><dd className="break-words">{value}</dd></div>)}
     {record.contacts.guardians.map(guardian=><div key={guardian.sourceSlot} className="min-w-0"><dt className="text-[var(--muted)]">Gesetzliche Vertretung {guardian.sourceSlot} laut Quelle</dt><dd className="break-words">{[guardian.name,guardian.email,guardian.phone].filter(Boolean).join(" · ")}</dd></div>)}
    </dl>:<p className="mt-2 text-sm">Dieser Quellenstand kann momentan nicht dargestellt werden.</p>}
   </details>)}
  </>}
 </section>;
}
