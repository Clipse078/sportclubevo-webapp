"use client";
import { sceStatusTone } from "@/lib/design-system/status-tone";
import { useFinanceRange } from "@/components/admin/finance/useFinanceRange";
import { SceCheckbox } from "@/components/sce/forms/SceCheckbox";
import {useMemo,useState} from "react";
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, Check, ChevronRight, FileText, Plus, Search, Users, Building2, Clock3, Pencil, Archive } from "lucide-react";
import type {RegisterData} from "@/lib/finance/invoicing/register";
import {registerHistory} from "./history";
import type {RegisterInvoice as Row} from "@/lib/finance/invoicing/service";
import {type Contact,dateLabel,rappen} from "@/lib/finance/invoicing/model";
import {saveRegister} from "./register-actions";
import s from "./register.module.css";

type Party=RegisterData["parties"][number];
type Bill=RegisterData["bills"][number];
type Item={key:string;name:string;email:string;master?:Party;contact?:Contact;invoices:Row[];bills:Bill[]};
type Entry={status:string;amountMinor:number;dueOn:string;currency?:string};
const open=(r:Entry)=>!["PAID","VOID"].includes(r.status);
const amount=(n:number,currency="CHF")=>new Intl.NumberFormat("de-CH",{style:"currency",currency}).format(n/100);
function totals(entries:Entry[]) {
 const grouped=new Map<string,number>();
 for(const item of entries){
  const currency=item.currency??"CHF";
  grouped.set(currency,(grouped.get(currency)??0)+item.amountMinor);
 }
 return [...grouped].map(([cur,n])=>amount(n,cur)).join(" · ")||"—";
}

export function accounts(data:RegisterData,people:Contact[],rows:Row[]) {
 const result=new Map<string,Item>();
 const add=(key:string,name:string,email:string)=>{
  const item:Item={key,name,email,invoices:[],bills:[]};
  result.set(key,item);return item;
 };
 for(const p of data.parties) add(p.source??"party:"+p.id,p.name,p.email).master=p;
 for(const p of people) {
  if(p.key.startsWith("party:")&&!result.has(p.key))continue;
  const item=result.get(p.key)??add(p.key,p.name,p.email);
  item.contact=p;
  if(!p.key.startsWith("party:"))item.name=p.name;
 }
 for(const row of rows) {
  // A manually typed name is not a reliable person ID.
  const key=row.target.startsWith("manual:")?"single:"+row.id:row.target;
  (result.get(key)??add(key,row.name,row.email)).invoices.push(row);
 }
 const byId=new Map([...result.values()].filter(p=>p.master).map(p=>[p.master!.id,p]));
 for(const b of data.bills)byId.get(b.partyId)?.bills.push(b);
 return [...result.values()];
}

type Props={tenantId:string;role:"customers"|"suppliers";initial:RegisterData;people:Contact[];rows:Row[];day:string;configured:boolean};
const base="/dashboard/finance/invoices";
const status:Record<string,string>={PENDING:"Zur Freigabe",APPROVED:"Freigegeben",OPEN:"Offen",PAID:"Bezahlt",VOID:"Storniert"};
const fields={name:"Name / Firma",email:"E-Mail",street:"Strasse",houseNumber:"Nr.",postalCode:"PLZ",city:"Ort",countryCode:"Land (ISO)"};
const dayLabel=(iso:string)=>new Date(iso).toLocaleDateString("de-CH",{timeZone:"Europe/Zurich"});
export function PartyRegister({tenantId,role,initial,people,rows,day,configured}:Props){
 const [data,setData]=useState(initial);
 const [search,query]=useState("");
 const [filter,setFilter]=useState("all");
 const [selected,choose]=useState("");
 const [mode,screen]=useState("");
 const [source,link]=useState("");
 const [busy,wait]=useState(false);
 const [error,fail]=useState("");
 const [message,tell]=useState("");
 const [limit,more]=useState(30);
 const [billId,selectBill]=useState("");
 const supplier=role==="suppliers";
 const items=useMemo(()=>accounts(data,people,rows),[data,people,rows]);
 const current=items.find(p=>p.key===selected);
 const party=current?.master;
 const bill=current?.bills.find(b=>b.id===billId);
 const profile=source ? people.find(p=>p.key===source) : (current?.contact&&!current.key.startsWith("party:")?current.contact:undefined);
 const period=useFinanceRange((supplier?data.bills:rows).map(r=>r.issuedOn),"de-CH","Rechnungsdatum",()=>more(30),true);
 const {active: limited, contains}=period;
 const late=(r:Entry)=>open(r)&&r.dueOn<day;
 // Build one index per reporting period. Search and status filters share the same documents.
 const registerItems=useMemo(()=>items.filter(p=>supplier ? p.master?.supplier : p.invoices.length||p.master?.customer||p.contact&&!p.key.startsWith("party:")),[items,supplier]);
 const scoped=useMemo(()=>{
   const list=registerItems;
   return list.map(p=>{
     const documents=(supplier?p.bills:p.invoices).filter(r=>contains(r.issuedOn));
     const outstanding=documents.filter(open);
     const deadline=outstanding.reduce<string|undefined>((first,r)=>!first||r.dueOn<first?r.dueOn:first,undefined);
     const text=[p.name,p.email,...documents.flatMap(r=>[r.number,r.title])].join(" ").toLowerCase();
     return {p,documents,outstanding,deadline,text};
   }).filter(entry=>!limited||entry.documents.length)
     .sort((a,b)=>(a.deadline??"z").localeCompare(b.deadline??"z")||a.p.name.localeCompare(b.p.name,"de"));
 },[registerItems,supplier,contains,limited]);
 const metrics=useMemo(()=>{
   const active=scoped.filter(({p})=>!p.master?.archived);
   const outstanding=active.flatMap(entry=>entry.outstanding);
   return [
     ["all",supplier?"Lieferanten":"Debitoren",String(active.length)],
     ["open","Offen",totals(outstanding)],
     ["late","Überfällig",totals(outstanding.filter(r=>r.dueOn<day))],
     ...(supplier?[["approve","Zur Freigabe",String(outstanding.filter(x=>x.status==="PENDING").length)]]:[])
   ];
 },[scoped,supplier,day]);
 const needle=search.toLowerCase().trim();
 const visible=scoped.filter(({p,outstanding,text})=>{
    if (!!p.master?.archived !== (filter==="archive")) return false;
    if (filter==="open"&&!outstanding.length) return false;
    if (filter==="late"&&!outstanding.some(late)) return false;
    if (filter==="approve"&&!outstanding.some(r=>r.status==="PENDING")) return false;
    return text.includes(needle);
 });
 const selectedSources=useMemo(()=>new Set(data.parties.map(p=>p.source)),[data.parties]);
 function navigate(key="",view="",id=""){
   choose(key);screen(view);selectBill(id);fail("");tell("");link("");
 }
 async function submit(form:FormData) {
  if(busy)return;
  const value=(name:string)=>String(form.get(name)??"").trim();
  let command:unknown;
  if(mode==="save"){
    command={op:mode,id:party?.id,version:party?.version,source:profile?.key,record:{
      ...Object.fromEntries(Object.keys(fields).map(k=>[k,value(k)])),
      customer:form.has("customer")||!!profile,supplier:form.has("supplier"),
    }};
  }else if(mode==="bill"){
    command={op:mode,id:party?.id,version:party?.version,number:value("number"),title:value("title"),
      amountMinor:rappen(value("amount")),currency:value("currency"),issuedOn:value("issuedOn"),dueOn:value("dueOn"),evidence:value("evidence")};
  }else if(mode==="archive"){
    command={op:mode,id:party?.id,version:party?.version,archived:!party?.archived};
  }else command={op:mode,id:bill?.id,status:bill?.status,paidOn:value("paidOn"),note:value("note")};
  wait(true);fail("");
  try {
   const response=await saveRegister(tenantId,command);
   if(!response.data){fail(response.error??"Eintrag prüfen.");return;}
   const found=response.data.parties.find(p=>p.id===response.id);
   setData(response.data);navigate(found?.source??"party:"+response.id);
   tell(mode==="paid"?"Zahlung dokumentiert. Keine Überweisung ausgelöst.":"Gespeichert.");
  }catch{fail("Verbindung unterbrochen. Bitte vor einem neuen Versuch neu laden.")}
  finally{wait(false)}
 }
 const emptyRegister=registerItems.length===0 && !(supplier?data.bills:rows).length;
 const heading=mode==="save"?(party?"Kontakt bearbeiten":"Kontakt hinzufügen"):mode==="bill"?"Eingangsrechnung erfassen":
  mode==="paid"?"Zahlung dokumentieren":mode==="approve"?"Rechnung freigeben":mode==="void"?"Rechnung stornieren":
  mode==="archive"?(party?.archived?"Kontakt wiederherstellen":"Kontakt archivieren"):
  current?.name??(supplier?"Kreditoren":"Debitoren");
 const target=party?.source??(party?"party:"+party.id:current?.key);
 const canIssue=current&&!party?.archived&&(party?.source||!party?!!current.contact:party.customer);
 return <section className={s.root}>
  {(current||mode)&&<button className={s.back} type="button" disabled={busy} onClick={()=>navigate(mode?selected:"")}><ArrowLeft size={16}/>Zurück</button>}
  <header><div>{(current||mode)&&<small>{supplier?"Ausgaben · Lieferanten":"Rechnungen · Kunden"}</small>}<h2 className="sce-type-section-title">{heading}</h2>
    {current&&!mode&&<p>{current.email} {party?.archived?" · Archiv":""}</p>}</div>
    {!mode&&!current&&<button className={s.primary} onClick={()=>navigate("","save")}><Plus size={17}/>Kontakt hinzufügen</button>}
    {current&&!mode&&<div className={s.tools}>
      {party&&!party.archived&&<button onClick={()=>navigate(selected,"save")}><Pencil size={15}/>Bearbeiten</button>}
      {party&&<button onClick={()=>navigate(selected,"archive")}><Archive size={15}/>{party.archived?"Wiederherstellen":"Archivieren"}</button>}
      {!party&&current.contact&&<button onClick={()=>navigate(selected,"save")}>Rollen verwalten</button>}
      {canIssue&&configured&&<Link href={base+"?recipient="+encodeURIComponent(target!)}>Rechnung erstellen <ArrowUpRight size={15}/></Link>}
      {party?.supplier&&!party.archived&&<button className={s.primary} onClick={()=>navigate(selected,"bill")}><Plus size={16}/>Eingangsrechnung</button>}
    </div>}
  </header>
  {message&&<p role="status">{message}</p>}
  {!mode&&!current&&emptyRegister&&<div className={s.card} role="status"><strong>{supplier?"Noch keine Lieferanten":"Noch keine Debitoren"}</strong><p>{supplier?"Füge einen Kontakt hinzu, um die erste Eingangsrechnung zu erfassen.":"Füge einen Kontakt hinzu, um die erste Rechnung zu erstellen."}</p></div>}
  {!mode&&!current&&!emptyRegister&&<>
    <div className={s.lookup}><label className={s.search}><Search size={17}/><input type="search" aria-label="Kontakte und Rechnungen suchen" placeholder={supplier?"Lieferant oder Rechnungsnr.":"Debitor oder Rechnungsnr."} value={search} onChange={e=>{query(e.target.value);more(30)}}/></label>
      <button title="Archiv" aria-label="Archiv" aria-pressed={filter==="archive"} onClick={()=>{setFilter(filter==="archive"?"all":"archive");more(30)}}><Archive size={17}/><span>Archiv</span></button></div>
    {period.control}
    {period.active&&(supplier?data.bills:rows).some(r=>open(r)&&!period.contains(r.issuedOn))&&<p role="status">Weitere offene Rechnungen ausserhalb des Zeitraums. <button type="button" onClick={period.showAll}>Alle anzeigen</button></p>}
    <div className={s.metrics}>{metrics.map(([id,title,val])=><button key={id} type="button" aria-pressed={filter===id}
      onClick={()=>{setFilter(filter===id?"all":id);more(30)}}>
      <span>{id==="all"?(supplier?<Building2/>:<Users/>):id==="late"?<Clock3/>:<FileText/>}{title}</span><b>{val}</b>
    </button>)}</div>
    <div className={s.card}>
     
     {(filter!=="all"||search)&&<button className={s.reset} onClick={()=>{query("");setFilter("all");more(30)}}>Filter zurücksetzen</button>}<small role="status">{Math.min(visible.length,limit)} von {visible.length} angezeigt · Fälligkeit zuerst</small>
     {visible.slice(0,limit).map(({p,documents,outstanding,deadline})=><button className={s.row} key={p.key} onClick={()=>navigate(p.key)}>
       <span className={s.avatar}>{p.name.slice(0,1).toUpperCase()}</span>
       <span><b>{p.name}</b><small>{p.key.startsWith("single:")?"Einmalrechnung · "+p.invoices[0].number:p.email||"Keine E-Mail"}</small></span>
       <span className={s.right}><b data-late={outstanding.length>0&&outstanding.every(late)}>{totals(outstanding)}</b><small data-late={documents.some(late)}>{deadline?(deadline<day?"Überfällig":"Fällig")+" · "+dateLabel(deadline):documents.length?"Ausgeglichen":"Keine Belege"}</small></span>
       <ChevronRight size={16}/></button>)}
     {!visible.length&&<p>{filter==="archive"&&!search&&!limited?"Das Archiv ist leer.":limited?"Keine Treffer im gewählten Zeitraum. Zeitraum oder Filter ändern.":"Keine Treffer. Suche oder Filter zurücksetzen."}</p>}
     {visible.length>limit&&<button onClick={()=>more(limit+50)}>Mehr anzeigen</button>}
    </div>
  </>}
  {!mode&&current&&<>
    {period.active&&<p>Kontaktdetails · Alle Zeiträume</p>}
    {canIssue&&!configured&&<Link href={base}>Zahlungskonto für Rechnungen einrichten</Link>}
    {party&&<p>{[party.street,party.houseNumber,party.postalCode,party.city,party.countryCode].filter(Boolean).join(" ")}</p>}
    {(supplier?[true,false]:[false,true]).map(incoming=>{
      const docs=incoming?current.bills:current.invoices;
      if(!docs.length&&!(incoming?party?.supplier:party?.customer||current.contact))return null;
      return <div className={s.card} key={String(incoming)}>
       <header><h2>{incoming?"Eingangsrechnungen":"Ausgangsrechnungen"}</h2><b>Offen · {totals(docs.filter(open))}</b></header>
       {!docs.length&&<p>Noch keine Rechnungen.</p>}
       {docs.map(r=><div className={s.doc} key={r.id}>
        <div><b>{r.title}</b><small>{r.number} · {dateLabel(r.issuedOn)} · Fällig {dateLabel(r.dueOn)}</small></div>
        <div className={s.right}><b>{amount(r.amountMinor,"currency" in r?r.currency:"CHF")}</b><small data-late={late(r)}>{late(r) && <span data-sce-status-tone={sceStatusTone("Überfällig")}>Überfällig · </span>}<span data-sce-status-tone={sceStatusTone(status[r.status])}>{status[r.status]}</span></small></div>
        {"supplierName" in r ? <>
          <details><summary>Verlauf & Beleg</summary><p>{r.supplierName} · Erfasst {dayLabel(r.createdAt)}</p>
            {r.evidence&&<p>Belegreferenz · {r.evidence}</p>}
            {r.approvedAt&&<p>Freigegeben {dayLabel(r.approvedAt)}</p>}
            {r.closedAt&&<p><span data-sce-status-tone={sceStatusTone(status[r.status])}>{status[r.status]}</span> · {r.paidOn?dateLabel(r.paidOn):dayLabel(r.closedAt)} · {r.note}</p>}
          </details>
          {open(r)&&<div className={s.tools}>
            {r.status==="PENDING"?(r.canApprove?<button onClick={()=>navigate(selected,"approve",r.id)}>Freigeben</button>:<small>Freigabe durch zweite berechtigte Person</small>):
            <button onClick={()=>navigate(selected,"paid",r.id)}>Zahlung erfassen</button>}
            <button onClick={()=>navigate(selected,"void",r.id)}>Stornieren</button>
          </div>}
        </>:<>
          <InvoiceHistory key={r.id} tenantId={tenantId} id={r.id}/>
          <Link href={base+"/"+r.id} target="_blank">Rechnung öffnen ↗</Link>
        </>}
       </div>)}
      </div>
    })}
  </>}

  {mode&&<form key={mode} className={s.card} onSubmit={e=>{e.preventDefault();void submit(new FormData(e.currentTarget))}}>
  <fieldset disabled={busy}>
   {mode==="save"&&<>
    {!current&&<label>Kontakt übernehmen<select value={source} onChange={e=>link(e.target.value)}>
     <option value="">Neuer Kontakt</option>{people.filter(p=>!p.key.startsWith("party:")&&!selectedSources.has(p.key)).map(p=><option key={p.key} value={p.key}>{p.name} · {p.email}</option>)}
    </select></label>}
    <div key={source||selected} className={s.grid}>
     {Object.entries(fields).map(([name,label])=>{
       const k=name as keyof typeof fields;
       return <label key={k}>{label}<input name={k} required={k==="name"||k==="countryCode"} type={k==="email"?"email":"text"} readOnly={k==="name"&&!!profile} defaultValue={k==="name"&&profile?profile.name:party?.[k]??profile?.[k]??(k==="countryCode"?"CH":"")}/></label>
     })}
     <div className={s.tools}>
      <label><SceCheckbox name="customer" disabled={!!profile} defaultChecked={!!profile||(party?.customer??!supplier)}/> Debitor</label>
      <label><SceCheckbox name="supplier" defaultChecked={party?.supplier??supplier}/> Kreditor</label>
     </div>
    </div>
   </>}
   {mode==="bill"&&<>
    <h2>{current?.name}</h2>
    <div className={s.grid}>
     <label>Rechnungsnummer<input required name="number" maxLength={120}/></label>
     <label>Beschreibung<input required name="title" maxLength={120}/></label>
     <label>Betrag<input required name="amount" inputMode="decimal" placeholder="0.00"/></label>
     <label>Währung<select name="currency"><option>CHF</option><option>EUR</option></select></label>
     <label>Rechnungsdatum<input required type="date" name="issuedOn" max={day} defaultValue={day}/></label>
     <label>Fällig am<input required type="date" name="dueOn"/></label>
     <label>Belegreferenz (optional)<input name="evidence" maxLength={200}/></label>
    </div><p>Eine zweite berechtigte Person muss die Rechnung freigeben.</p>
   </>}
   {mode==="archive"&&<p>{current?.name} · Die Rechnungshistorie bleibt erhalten.</p>}
   {bill&&<><h2>{bill.supplierName} · {bill.number}</h2><p>{bill.title} · {amount(bill.amountMinor,bill.currency)}</p>
   {mode==="paid"&&<label>Zahlungsdatum<input required type="date" name="paidOn" min={bill.issuedOn} max={day} defaultValue={day}/></label>}
   {mode!=="approve"&&<label>{mode==="paid"?"Zahlungsnachweis":"Stornogrund"}<input required name="note" maxLength={120}/></label>}
   <p>Es wird keine Überweisung ausgelöst.</p></>}
   {error&&<p role="alert">{error}</p>}
   <div className={s.tools}><button className={s.primary} type="submit"><Check size={16}/>{busy?"Speichern …":mode==="save"?"Speichern":heading}</button>
   <button type="button" onClick={()=>navigate(selected)}>Abbrechen</button></div>
  </fieldset></form>}
 </section>
}

function InvoiceHistory({tenantId,id}:{tenantId:string;id:string}){
  const [events,setEvents]=useState<Awaited<ReturnType<typeof registerHistory>>>();
  const [busy,setBusy]=useState(false);
  async function load(){
    if(busy||events)return;
    setBusy(true);
    try{setEvents(await registerHistory(tenantId,id));}catch{setEvents(null);}finally{setBusy(false);}
  }
  return <details onToggle={event=>{if(event.currentTarget.open)void load();}}>
    <summary>Verlauf</summary>
    {busy ? <p role="status">Wird geladen …</p> : events===null ?
      <button type="button" onClick={load}>Verlauf erneut laden</button> :
      events?.length===0 ? <p>Keine Einträge.</p> :
      events?.map((e,i)=><p key={i}>{dayLabel(e.date)} · {e.kind} · {e.detail}</p>)}
  </details>;
}
