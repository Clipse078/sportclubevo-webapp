"use client";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {useState,useMemo,useTransition,useEffect,useRef,useId} from "react";
import {SceTextInput as Input} from "@/components/sce/forms/SceTextInput";
import {SceCheckbox} from "@/components/sce/forms/SceCheckbox";
import Select from "@/components/ui/SceToolbarSelect";
import Pill from "@/components/admin/shared/AdminStatusPill";
import {changeDeal,previewDealInvoice} from "@/lib/sponsoring/engagements/actions";
import {periods,schedule,totals,campaignSelection,outlook,benefitHref,revenueBreakdown,type Deal,type Entry} from "@/lib/sponsoring/engagements/periods";
import {recurringBillingEligibility} from "@/lib/sponsoring/engagements/recurrence";
import {presentSponsorContractStatus} from "@/lib/sponsoring/sponsor-contract-presentation";
import type {SponsorContractRow} from "./SponsorContractsSection";
import {dateLabel,money,rappen,type Contact} from "@/lib/finance/invoicing/model";

import type { SponsorPrices } from "@/lib/sponsoring/engagements/sponsor-products";

type Props={profile?:{actorUserId:string;tenantId:string;sponsorId:string};loadPricesAction?:()=>Promise<SponsorPrices>;canCampaign?:boolean;simulate?:(data:unknown)=>Promise<{error:string}>;deals:Deal[];day:string; sponsorId?:string; manage?:boolean; finance?:boolean;
 contact?:string; contracts?:SponsorContractRow[]; events?:{id:string;title:string}[]; debtors?:Contact[]};
const secondary="fca-button-secondary text-sm";
const primary="fca-button-primary text-sm";
const fields="grid gap-3 sm:grid-cols-2 lg:grid-cols-3";
function Status({status}:{status:string}){
 if(["Überfällig","Abgelehnt"].includes(status))return <strong className="text-[var(--sce-danger)]">{status}</strong>;
 return <Pill label={status} tone={status==="Bezahlt"?"success":["Offen","Rückfrage","Zu fakturieren","Vertrag prüfen"].includes(status)?"warning":["Angefordert"].includes(status)?"default":"muted"}/>;
}
type Position = Pick<Deal,"title"|"costCenter"|"benefit"> & {amount:string;referencePrice?:number};
const emptyPosition:Position={title:"",amount:"",costCenter:"",benefit:""};

function Create({events,contracts,submit,day,deals,sponsorId,loadPricesAction}:{
 loadPricesAction: Props["loadPricesAction"];
 events:Props["events"];contracts:Props["contracts"];submit:(data:unknown)=>void;day:string;deals:Deal[];sponsorId:string;
}){
 const [position,setPosition]=useState(emptyPosition);
 const [sourceId,setSourceId]=useState("");
 const [notice,setNotice]=useState("");
 const [undo,setUndo]=useState<Position|null>(null);
 const sourceFieldId=useId();
 const amountField=useRef<HTMLInputElement>(null);
 const [showPositions,setShowPositions]=useState(false);
 const [prices,setPrices]=useState<SponsorPrices|null>(null);
 const loadVersion=useRef(0);
 const [loadingPrices,setLoadingPrices]=useState(false);
 const priceTimer=useRef<ReturnType<typeof setTimeout>|undefined>(undefined);
 useEffect(()=>()=>{loadVersion.current++;clearTimeout(priceTimer.current);},[]);
 const loadProducts=async()=>{
   if(!loadPricesAction)return;
   const version=++loadVersion.current;
   clearTimeout(priceTimer.current);
   setPrices(null);
   setLoadingPrices(true);
   priceTimer.current=setTimeout(()=>{
     if(version!==loadVersion.current)return;
     loadVersion.current++;
     setLoadingPrices(false);
     setPrices({kind:"unavailable"});
   },15_000);
   try{
     const response=await loadPricesAction();
     if(version===loadVersion.current)setPrices(response);
   }catch{
     if(version===loadVersion.current)setPrices({kind:"unavailable"});
   }finally{
     if(version===loadVersion.current){clearTimeout(priceTimer.current);setLoadingPrices(false);}
   }
 };
 const [search,setSearch]=useState("");
 const [limit,setLimit]=useState(25);
 const filterSearch=(value:string)=>{setSearch(value);setLimit(25);};
 const term=search.trim().toLowerCase();
 const products=prices?.kind==="ready"?prices.products:[];
 const product=products.find(p=>sourceId==="price:"+p.name);
 const matches=useMemo(()=>prices?.kind==="ready"?prices.products.filter(p=>!term||p.name.toLowerCase().includes(term)):[],[prices,term]);
 const productOptions=useMemo(()=>matches.slice(0,limit).map(p=>
   <option key={p.name} value={"price:"+p.name}>{p.name} · {money(p.amountMinor)}</option>
 ),[matches,limit]);
 const sources=useMemo(()=>{
   if(!showPositions)return [];
   // Previously agreed terms are always restricted to this sponsor.
   const seen=new Set<string>();
   return deals.filter(d=>{
     if(d.sponsorId!==sponsorId || d.sponsor.status!=="ACTIVE" || !d.title.trim() || d.title.length>70 ||
        !d.costCenter.trim() || d.costCenter.length>50 || d.benefit.length>180 ||
        !Number.isSafeInteger(d.amountMinor) || d.amountMinor<1 || d.amountMinor>99999999)return false;
     const key=JSON.stringify([d.title,d.amountMinor,d.costCenter,d.benefit]);
     if(seen.has(key))return false;
     seen.add(key);
     return true;
   });
 },[deals,sponsorId,showPositions]);
 const filtered=useMemo(()=>term?sources.filter(d=>[d.title,d.costCenter,d.benefit].some(v=>v.toLowerCase().includes(term))):sources,[term,sources]);
 const shown=Math.min(matches.length,limit)+Math.min(filtered.length,limit);
 const options=useMemo(()=>filtered.slice(0,limit).map(d=><option key={d.id} value={d.id}>{d.title} · {money(d.amountMinor)} · {d.costCenter} · {dateLabel(d.firstOn)}</option>),[filtered,limit]);
 const source=sources.find(d=>d.id===sourceId);
 const edit=(key:keyof Position,value:string)=>{
   setUndo(null);
   setNotice("");
   setPosition(previous=>({...previous,[key]:value,referencePrice:key==="title"?undefined:previous.referencePrice}));
 };
 const eligible=contracts??[];
 const [contractId,setContractId]=useState(eligible.length===1?eligible[0].id:"");
 const contract=eligible.find(c=>c.id===contractId);
 const [eventId,setEventId]=useState("");
 const [firstOn,setFirstOn]=useState("");
 const [mode,setMode]=useState({value:"once",basis:""});
 const recurrence=recurringBillingEligibility(contract,firstOn,day);
 const hintId=useId();
 const basis=JSON.stringify([contractId,contract?.status,contract?.startDate,contract?.endDate,firstOn,eventId,day]);
 const missingContract=!!contractId&&!contract;
 const missingEvent=!!eventId&&!events?.some(event=>event.id===eventId);
 const hasBasis=!!(contract||eventId)&&!missingContract&&!missingEvent;
 // A refresh can change a contract while this form is open. Never silently
 // turn an annual selection into a single request or extend its schedule.
 const stale=mode.value!=="once"&&(!recurrence.allowed||mode.basis!==basis);
 // A later refresh restoring the old values still needs a new decision.
 if(stale&&mode.basis)setMode({value:mode.value,basis:""});
 const interval=stale?"":mode.value;
 const endOn=contract?.endDate??firstOn;
 const outsideRange=!!firstOn&&(firstOn<"2000-01-01"||firstOn>endOn||
   Number(endOn.slice(0,4))-Number(firstOn.slice(0,4))>10);
 const annual=interval==="year"||interval==="auto";
 const scheduleDates=annual&&hasBasis&&!outsideRange?periods({firstOn,endOn,annual}):[];
 const dueCount=scheduleDates.filter(date=>date<=day).length;
 const price=rappen(position.amount);
 const amountHint=useId();
 const [amountBlurred,setAmountBlurred]=useState(false);
 const invalidAmount=!!position.amount&&price===0;
 const maySubmit=!invalidAmount&&hasBasis&&!stale&&!outsideRange&&!source&&!product&&(!annual||price>0);
 return <details className="border-t border-[var(--border)] py-3" onToggle={e=>{
   if(e.target!==e.currentTarget)return;
   if(e.currentTarget.open){setShowPositions(true);void loadProducts();}
   else {
     loadVersion.current++;
     clearTimeout(priceTimer.current);
     setLoadingPrices(false);
     setPrices(null);
     if(!source){filterSearch("");setSourceId("");}
   }
 }}>
 <summary className="min-h-11 cursor-pointer py-3 font-semibold text-[var(--sce-color-accent-primary)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]">+ Engagement hinzufügen</summary>
 <form className="mt-1 min-w-0 space-y-4 [&_input]:min-h-11 [&_label]:min-w-0" onSubmit={e=>{
 e.preventDefault();if(!maySubmit)return;const data=Object.fromEntries(new FormData(e.currentTarget));
 submit({...data,action:"add",contractId:contract?.id??null,eventId:eventId||null,annual,automatic:interval==="auto",
   ...(annual?{reviewedPeriods:scheduleDates,reviewedDueCount:dueCount}:{})});
 }}>
 {loadingPrices&&<p role="status" className="text-sm text-[var(--text-2)]">Produktpreise werden geladen …</p>}
 {prices?.kind==="unavailable"&&<div className="flex flex-wrap items-center gap-2">
   <p role="status" className="text-sm">Produktpreise nicht verfügbar. Du kannst die Position manuell erfassen.</p>
   <button className={secondary+" min-h-11"} type="button" onClick={()=>void loadProducts()}>Erneut laden</button>
 </div>}
 {(sources.length>0||products.length>0||notice)&&<div className="min-w-0 space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3">
   {sources.length+products.length>12&&<div className="flex min-w-0 flex-wrap items-center gap-2">
     <label className="min-w-0 flex-1 basis-48">
       <span className="sr-only">Produkte und Positionen filtern</span>
       <Input type="search" value={search} placeholder="Position suchen" disabled={!!source||!!product}
         onKeyDown={e=>{if(e.key==="Enter")e.preventDefault();}} onChange={e=>filterSearch(e.target.value)}/>
     </label>
     <span role="status" className="text-xs tabular-nums text-[var(--text-2)]">{shown} von {matches.length+filtered.length}{term?" · Filter aktiv":""}</span>
     {shown<matches.length+filtered.length&&!source&&!product&&<button type="button" className={secondary+" min-h-11"} onClick={()=>{
       setLimit(previous=>previous+25);
       document.getElementById(sourceFieldId)?.focus();
     }}>Mehr anzeigen</button>}
     {search&&!source&&!product&&<button type="button" className={secondary+" min-h-11"} onClick={()=>filterSearch("")}>Filter löschen</button>}
   </div>}
   {(sources.length>0||products.length>0)&&<div className="flex flex-wrap items-end gap-2">
     <label className="min-w-0 flex-1 basis-64">{products.length?"Produkt oder bisherige Position":"Bisherige Position dieses Sponsors"}
       <Select className="min-h-11 max-w-full truncate pr-9! lg:w-full" id={sourceFieldId} disabled={!matches.length&&!filtered.length} value={product?sourceId:source?.id??""}
         onChange={e=>{setSourceId(e.target.value);setNotice("");setUndo(null);}}>
         <option value="">Position auswählen</option>
         {matches.length>0&&<optgroup label="Sponsoring · Produktkatalog">{productOptions}</optgroup>}
         {filtered.length>0&&<optgroup label="Bisherige Positionen dieses Sponsors">{options}</optgroup>}
       </Select>
     </label>
     {source&&<button type="button" className={secondary+" min-h-11"} onClick={()=>{
       setUndo(position);
       setPosition({title:source.title,amount:(source.amountMinor/100).toFixed(2),costCenter:source.costCenter,benefit:source.benefit});
       setSourceId("");
       setMode({value:"once",basis:""});
       setNotice("Position übernommen. Betrag prüfen und Abrechnung neu wählen.");
       amountField.current?.focus();
     }}>{Object.values(position).some(Boolean)?"Vier Felder ersetzen":"Position übernehmen"}</button>}
     {product&&<button type="button" className={secondary+" min-h-11"} onClick={()=>{
       setUndo(position);
       setPosition({...position,title:product.name,referencePrice:product.amountMinor,amount:(product.amountMinor/100).toFixed(2)});
       setSourceId("");
       setMode({value:"once",basis:""});
       setNotice("Produkt übernommen. Betrag anpassbar. Der Katalogpreis bleibt unverändert.");
       amountField.current?.focus();
     }}>{position.title||position.amount?"Titel und Preis ersetzen":"Produkt übernehmen"}</button>}
     {(source||product)&&<button type="button" className={secondary+" min-h-11"} onClick={()=>{
       setSourceId("");document.getElementById(sourceFieldId)?.focus();
     }}>Auswahl aufheben</button>}
   </div>}
   {product&&<div role="status" className="space-y-1 text-sm [overflow-wrap:anywhere]">
     <p className="font-medium lg:sr-only">{product.name} · {money(product.amountMinor)}</p>
     <p className="text-xs text-[var(--text-2)]">Übernimmt nur Bezeichnung und Katalogpreis. Die Abrechnung startet mit «Einmalig».</p>
   </div>}
   {source&&<div role="status" className="space-y-1 text-sm [overflow-wrap:anywhere]">
     <p className="font-medium">{source.title} · {money(source.amountMinor)}</p>
     <p>Kostenstelle {source.costCenter} · {source.benefit||"Keine Gegenleistung"}</p>
     <p className="text-xs text-[var(--text-2)]">Übernimmt Bezeichnung, Betrag, Kostenstelle und Gegenleistung. Abrechnung startet mit «Einmalig».</p>
   </div>}
   {notice&&<div className="flex flex-wrap items-center gap-2">
     <p role="status" className="text-sm">{notice}</p>
     {undo&&<button type="button" className={secondary+" min-h-11"} onClick={()=>{
       setPosition(undo);setUndo(null);setSourceId("");
       setNotice("Vorherige Felder wiederhergestellt. Abrechnung bitte prüfen.");
       amountField.current?.focus();
     }}>Felder wiederherstellen</button>}
   </div>}
 </div>}
 <div className={fields}>
 <label>Bezeichnung<Input name="title" value={position.title} onChange={e=>edit("title",e.target.value)} required maxLength={70} placeholder="z. B. Trikotsponsor Saison 26/27"/></label>
 <label>Abrechnung<Select className="min-h-11 max-w-full truncate pr-9! lg:w-full" name="interval" value={interval} onChange={e=>{const value=e.target.value;if(value==="once"||recurrence.allowed)setMode({value,basis});}} aria-describedby={hintId}>{stale&&<option disabled value="">Abrechnung neu wählen</option>}<option value="once">Einmalig</option><option value="year" disabled={!recurrence.allowed}>Jährlich · manuell anfordern</option><option value="auto" disabled={!recurrence.allowed}>Jährlich · automatisch anfordern</option></Select><span id={hintId} className="mt-1 block text-xs text-[var(--muted)]" aria-live="polite">{recurrence.reason}</span></label>
 <div className="min-w-0"><label>Betrag pro Rechnung · CHF<Input name="amount" ref={amountField} value={position.amount}
   onBlur={()=>setAmountBlurred(true)} invalid={amountBlurred&&invalidAmount}
   aria-describedby={amountBlurred&&invalidAmount?amountHint:undefined} onChange={e=>edit("amount",e.target.value)} inputMode="decimal" required placeholder="750.00"/></label>
 {amountBlurred&&invalidAmount&&<p role="alert" id={amountHint} className="mt-1 text-sm text-[var(--foreground)]">
   CHF 0.01 bis 999999.99 eingeben, z. B. 750,50. Keine Tausendertrennzeichen.
 </p>}
 {position.referencePrice!==undefined&&<div className="mt-1 text-xs text-[var(--text-2)]">
   <span>Katalogpreis bei Auswahl · {money(position.referencePrice)}</span>
   {rappen(position.amount)!==position.referencePrice&&<button type="button" className="block min-h-11 font-semibold text-[var(--sce-primary)] underline focus-visible:outline-2"
     onClick={()=>{if(position.referencePrice!==undefined){edit("amount",(position.referencePrice/100).toFixed(2));amountField.current?.focus();}}}>
     Katalogpreis einsetzen
   </button>}
 </div>}
 </div>
 <label>Vertrag<Select className="min-h-11 max-w-full truncate pr-9! lg:w-full" name="contractId" value={contractId} onChange={e=>{setContractId(e.target.value);setMode({value:"once",basis:""});}}>{missingContract&&<option disabled value={contractId}>Vertrag nicht mehr verfügbar</option>}<option value="">Kein Vertrag</option>{eligible.map(c=><option key={c.id} value={c.id}>{dateLabel(c.startDate)} – {c.endDate?dateLabel(c.endDate):"Unbefristet"} · {presentSponsorContractStatus(c.status)}</option>)}</Select></label>
 <label>Zuordnung / Anlass<Select className="min-h-11 max-w-full truncate pr-9! lg:w-full" name="eventId" value={eventId} onChange={e=>{setEventId(e.target.value);setMode({value:"once",basis:""});}}>{missingEvent&&<option disabled value={eventId}>Anlass nicht mehr verfügbar</option>}<option value="">Verein · kein Anlass</option>{events?.map(e=><option value={e.id} key={e.id}>{e.title}</option>)}</Select></label>
 <label>Vertragsende inkl.<Input readOnly aria-readonly="true" value={contract?.endDate?dateLabel(contract.endDate):contract?"Unbefristet":"—"} className="bg-[var(--surface-2)]" /><span className="mt-1 block text-xs text-[var(--muted)]">Aus dem ausgewählten Vertrag</span></label>
 <label>Erste Rechnungsanforderung<Input name="firstOn" type="date" required value={firstOn} onChange={e=>{setFirstOn(e.target.value);setMode({value:"once",basis:""});}}/></label>
 <label>Kostenstelle<Input required name="costCenter" value={position.costCenter} onChange={e=>edit("costCenter",e.target.value)} maxLength={50}/></label>
 <label>Gegenleistung<Input name="benefit" value={position.benefit} onChange={e=>edit("benefit",e.target.value)} maxLength={180} placeholder="z. B. Bandenwerbung"/></label>
 </div>
 {(missingContract||missingEvent)&&<p role="alert">Die Zuordnung ist nicht mehr verfügbar. Bitte Vertrag und Anlass prüfen.</p>}
 {stale&&<p role="alert">Die Vertragsdaten oder der Stichtag haben sich geändert. Bitte die Abrechnung neu wählen.</p>}
 {outsideRange&&<p role="alert">Erste Anforderung ab 2000, spätestens zum Vertragsende und höchstens zehn Kalenderjahre davor.</p>}
 {scheduleDates.length>0&&<section aria-label="Vorschau der Rechnungsanforderungen"
   className="min-w-0 space-y-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 [overflow-wrap:anywhere]">
   <div role="status" aria-atomic="true" className="flex min-w-0 flex-wrap justify-between gap-2">
     <strong>{scheduleDates.length} jährliche Anforderungen</strong>
     <span className="tabular-nums">{price>0?money(price)+" × "+scheduleDates.length+" = "+money(price*scheduleDates.length):"Betrag prüfen"}</span>
   </div>
   <p className="text-sm">{interval==="auto"
     ? dueCount>0?"Beim nächsten Lauf gehen alle bereits fälligen Anforderungen automatisch an Finanzen.":"Fällige Termine werden automatisch bei Finanzen angefordert."
     :"Jeden Termin einzeln oder gesammelt bei Finanzen anfordern."}</p>
   <details>
     <summary className="min-h-11 cursor-pointer py-3 text-sm font-medium focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]">
       Termine · {dueCount} bereits fällig
     </summary>
     <ol className="grid gap-x-8 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
       {scheduleDates.map(date=><li key={date} className="flex flex-wrap justify-between gap-1 border-t border-[var(--border)] py-1">
         <time className="tabular-nums" dateTime={date}>{dateLabel(date)}</time>
         <span className="text-[var(--text-2)]">{date<=day?"Fällig":"Geplant"}</span>
       </li>)}
     </ol>
   </details>
 </section>}
 {!hasBasis&&!missingContract&&!missingEvent&&<p className="text-sm text-[var(--muted)]">Für eine einmalige Rechnung einen Vertrag oder Anlass auswählen. Wiederkehrende Rechnungen benötigen einen laufenden Vertrag.</p>}
 <p className="text-sm text-[var(--muted)]">Pro Fälligkeit entsteht ein Vorschlag. Finanzen prüft, erstellt und versendet die Rechnung.</p>
 <button className={primary+" min-h-11"} disabled={!maySubmit}>Engagement speichern</button></form>
 </details>;
}

type ReviewPreview={token:string;pdfUrl?:string;name:string;amountMinor:number;values:Record<string,FormDataEntryValue>};
function Review({simulate,entry,debtor,day,submit}:{simulate?:boolean;entry:Entry;debtor?:Contact;day:string;submit:(data:unknown)=>void}){
 const [action,set]=useState("QUESTION");
 const [preview,setPreview]=useState<ReviewPreview|null>(null);
 const [problem,setProblem]=useState("");
 const pdfUrl=preview?.pdfUrl;
 const [pending,start]=useTransition();
 const form=useRef<HTMLFormElement>(null);
 const due=new Date(day);due.setUTCDate(due.getUTCDate()+30);
 useEffect(()=>()=>{if(pdfUrl)URL.revokeObjectURL(pdfUrl);},[pdfUrl]);
 const reset=()=>{setPreview(null);setProblem("");};
 function prepare(values:Record<string,FormDataEntryValue>){
   reset();
   start(async()=>{
     try{
       const result=simulate?{error:"",token:"synthetic-review",name:debtor?.name,amountMinor:entry.amount,pdfBase64:undefined}:
         await previewDealInvoice({...values,id:entry.request?.id});
       if(result.error||!result.token){setProblem(result.error||"Vorschau nicht verfügbar.");return;}
       const pdfUrl=result.pdfBase64?URL.createObjectURL(new Blob([Uint8Array.from(atob(result.pdfBase64),c=>c.charCodeAt(0))],{type:"application/pdf"})):undefined;
       setPreview({token:result.token,pdfUrl,name:result.name??debtor?.name??"",amountMinor:result.amountMinor??entry.amount,values});
     }catch{setProblem("Verbindung unterbrochen. Bitte erneut prüfen.");}
   });
 }
 const addressSource=debtor?.billingAddressSource==="sponsor"?"Sponsor-Stammdaten":debtor?.billingAddressSource==="register"?"Debitorenregister":"Manuell zu ergänzen";
 const emailSource=debtor?.billingEmailSource==="sponsor"?"Rechnungs-E-Mail des Sponsors":debtor?.billingEmailSource==="register"?"Debitorenregister":debtor?.billingEmailSource==="contact"?"Hauptkontakt · bitte prüfen":"Keine Rechnungs-E-Mail erfasst";
 return <form ref={form} className="space-y-3 border-t border-[var(--border)] py-3" onChange={reset} onSubmit={e=>{
   e.preventDefault();if(pending)return;
   const values=Object.fromEntries(new FormData(e.currentTarget));
   if(action==="issue"){if(debtor)prepare(values);}
   else submit({...values,id:entry.request?.id,workflowVersion:entry.request?.workflowVersion,action:"review",state:action});
 }}>
 <fieldset disabled={pending} className="min-w-0 space-y-3">
 <label>Entscheid<Select value={action} onChange={e=>{set(e.target.value);reset();}}>
 <option value="QUESTION">Rückfrage</option><option value="REJECTED">Ablehnen</option><option value="issue">Rechnung erstellen</option></Select></label>
 {action!=="issue"?<label>Begründung für Sponsoring<Input name="note" required maxLength={300}/></label>:debtor?
 <><div className="rounded-xl border border-[var(--border)] p-3 text-sm">
 <strong>Rechnungsempfänger · {debtor.name}</strong>
 <p className="mt-1 text-xs text-[var(--muted)] [overflow-wrap:anywhere]">Adresse: {addressSource} · E-Mail: {emailSource}</p>
 {debtor.billingLegacyAddress&&<p className="mt-1 text-xs">Freitextadresse im Sponsorprofil vorhanden. Bitte strukturierte Daten prüfen oder ergänzen.</p>}
 </div>
 <div className={fields}>
 <label>Strasse<Input name="street" required maxLength={38} defaultValue={debtor.street}/></label>
 <label>Hausnummer<Input name="houseNumber" maxLength={8} defaultValue={debtor.houseNumber}/></label>
 <label>PLZ<Input name="postalCode" required maxLength={10} defaultValue={debtor.postalCode}/></label>
 <label>Ort<Input name="city" required maxLength={30} defaultValue={debtor.city}/></label>
 <label>Land · ISO<Input name="countryCode" required maxLength={2} pattern="[A-Z]{2}" defaultValue={debtor.countryCode}/></label>
 <label>Rechnungs-E-Mail<Input name="email" type="email" maxLength={254} defaultValue={debtor.email}/></label>
 <label>Fällig am<Input name="dueOn" type="date" min={day} required defaultValue={due.toISOString().slice(0,10)}/></label>
 <label>MWST inkl.<Select name="rate" required defaultValue=""><option disabled value="">Bitte wählen</option>
 <option value="none">Keine</option><option value="81">8.1 %</option><option value="26">2.6 %</option><option value="38">3.8 %</option></Select></label>
 </div><p className="text-sm text-[var(--muted)]">Ohne E-Mail wird nur ein PDF erstellt. Der Versand erfolgt separat in der Rechnungsverwaltung.</p></>:
 <p role="alert">Debitor fehlt. Bitte Kundenregister und Sponsoring-Leserecht prüfen.</p>}
 <button type="submit" className={preview?secondary:primary} disabled={action==="issue"&&!debtor}>{pending?"Vorschau wird geprüft …":action==="issue"?(preview?"Vorschau aktualisieren":"Rechnung prüfen"):action==="QUESTION"?"Rückfrage senden":"Anfrage ablehnen"}</button>
 </fieldset>
 {problem&&<p role="alert" className="text-sm text-[var(--sce-danger)]">{problem}</p>}
 {action==="issue"&&preview&&<section aria-label="Rechnungsvorschau" className="min-w-0 space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-3 sm:p-4">
 <div className="flex flex-wrap items-center justify-between gap-2"><strong>Vorschau · nicht zahlbar</strong><strong className="tabular-nums">{money(preview.amountMinor)}</strong></div>
 <dl className="grid gap-2 sm:grid-cols-2 text-sm">
 <div className="min-w-0"><dt className="text-xs text-[var(--muted)]">Empfänger</dt><dd className="[overflow-wrap:anywhere]">{preview.name}</dd><dd>{String(preview.values.street??"")} {String(preview.values.houseNumber??"")}</dd><dd>{String(preview.values.postalCode??"")} {String(preview.values.city??"")} {String(preview.values.countryCode??"")}</dd></div>
 <div className="min-w-0"><dt className="text-xs text-[var(--muted)]">Versand</dt><dd className="[overflow-wrap:anywhere]">{String(preview.values.email||"Nur PDF")}</dd><dt className="mt-1 text-xs text-[var(--muted)]">Fällig am</dt><dd>{dateLabel(String(preview.values.dueOn))}</dd></div>
 </dl>
 {pdfUrl?<a className={secondary+" inline-flex min-h-11 items-center"} href={pdfUrl} target="_blank" rel="noopener noreferrer">PDF-Vorschau öffnen</a>:simulate?<p className="text-xs">Simulation ohne PDF oder Speicherung.</p>:<p role="status">PDF-Vorschau wird geladen …</p>}
 <p className="text-xs text-[var(--muted)]">Rechnungsnummer und QR-Zahlteil entstehen erst bei der verbindlichen Erstellung. Es wird keine E-Mail gesendet.</p>
 <button type="button" className={primary} disabled={pending||(!simulate&&!pdfUrl)} onClick={()=>{if(form.current?.reportValidity())submit({...preview.values,id:entry.request?.id,action:"issue",previewToken:preview.token});}}>{simulate?"Rechnung simulieren":"Rechnung verbindlich erstellen"}</button>
 </section>}
 </form>;
}
function RevenueOverview({rows}:{rows:Entry[]}){
 const [group,setGroup]=useState<"event"|"sponsor"|"year">("event");
 const data=useMemo(()=>revenueBreakdown(rows,group),[rows,group]);
 const [limit,setLimit]=useState(20);
 return <details className="mb-4 border-t border-[var(--border)] pt-3">
 <summary className="min-h-11 cursor-pointer font-semibold">Sponsoring-Ertrag nach Anlass, Sponsor &amp; Abrechnungsjahr</summary>
 <div className="flex flex-wrap items-center gap-2 py-2"><Select aria-label="Ertrag gruppieren nach" value={group} onChange={e=>{const value=e.target.value;if(value==="event"||value==="sponsor"||value==="year"){setGroup(value);setLimit(20);}}}><option value="event">Anlass</option><option value="sponsor">Sponsor</option><option value="year">Abrechnungsjahr</option></Select>
 <span className="text-xs text-[var(--muted)]">Aktueller Filter · CHF brutto · Jahr nach vereinbartem Rechnungstermin</span></div>
 {data.length===0?<p className="text-sm">Keine Engagements im Filter.</p>:
 <div tabIndex={0} role="region" aria-label="Ertragsübersicht" className="overflow-x-auto rounded-xl border border-[var(--border)] focus-visible:outline-2"><table className="w-full text-left text-sm"><thead className="bg-[var(--surface-2)]"><tr>{["Gruppe","Vereinbart","Fakturiert","Bezahlt","Offen","Davon überfällig","Angefordert / Rückfrage"].map(label=><th key={label} scope="col" className="px-3 py-2 text-xs font-medium">{label}</th>)}</tr></thead><tbody>{data.slice(0,limit).map(row=><tr key={row.key} className="border-t border-[var(--border)]"><th scope="row" className="px-3 py-3 font-medium min-w-32 [overflow-wrap:anywhere]">{row.name}</th>{[row.agreed,row.invoiced,row.paid,row.open,row.overdue,row.pending].map((value,i)=><td key={i} className="whitespace-nowrap px-3 py-3 tabular-nums">{money(value)}</td>)}</tr>)}</tbody></table></div>}
 {data.length>limit&&<button type="button" className={secondary+" mt-2"} onClick={()=>setLimit(v=>v+20)}>Weitere Gruppen anzeigen ({data.length-limit})</button>}
 </details>;
}
export function EngagementDesk({profile,loadPricesAction,canCampaign,simulate,deals,day,sponsorId,manage,finance,events,debtors,contracts}:Props){
 const router=useRouter();
 const [busy,start]=useTransition();
 const [feedback,setFeedback]=useState("");
 const [year,setYear]=useState("all"),[filter,setFilter]=useState(finance?"Angefordert":"all"),[q,setQ]=useState("");
 const [selected,choose]=useState<string[]>([]);
 const [version,reset]=useState(0);
 const [draftVersion,resetDraft]=useState(0);
 const [scope,setScope]=useState("all");
 const entries=useMemo(()=>schedule(deals,day).filter(r=>!finance||r.request),[deals,day,finance]);
 const rows=useMemo(()=>entries.filter(r=>(scope==="all"||(r.d.eventId??"club")===scope)&&(year==="all"||r.period.startsWith(year))&&(filter==="all"||r.status===filter)&&
 [r.d.sponsor.name,r.d.title,r.d.costCenter,r.d.event?.title,r.invoice?.number].join(" ").toLowerCase().includes(q.toLowerCase().trim())),[entries,scope,year,filter,q]);
 const total=totals(rows);
 const pendingRequests=entries.filter(r=>r.status==="Angefordert").length;
 const questions=entries.filter(r=>r.status==="Rückfrage").length;
 const campaign=canCampaign&&manage&&!simulate?campaignSelection(rows):null;
 const {quarters,renewals}=outlook(rows,day);
 
 const key=(r:Entry)=>r.d.id+"/"+r.period;
 const [limit,more]=useState(30);
 const visible=useMemo(()=>rows.slice(0,limit),[rows,limit]);
 const amounts=useMemo(()=>visible.map(r=>money(r.amount)),[visible]);
 const due=manage?visible.filter(r=>r.status==="Zu fakturieren"):[];
 const maxBatch=100;
 const selectionKey=(r:Entry)=>JSON.stringify([r.d.sponsorId,r.d.id,r.period,r.amount,r.d.eventId,r.d.contractId]);
 const selectedKeys=new Set(selected);
 const picked=selected.length?due.filter(r=>selectedKeys.has(selectionKey(r))):[];
 // A refresh can move or change selected periods. Require a fresh decision
 // instead of silently requesting a different batch or restoring hidden picks.
 if(selected.length!==picked.length)choose([]);
 const changeFilter=()=>{choose([]);more(30);};
 const submit=(data:unknown,creating=false)=>start(async()=>{
   setFeedback("");
   try{
     const result=await (simulate??changeDeal)({...data as object,sponsorId,...(profile?{profile}:{})});
     if(result.error){setFeedback(result.error);return;}
     if(creating)resetDraft(v=>v+1);
     setFeedback("Gespeichert. Die Übersicht wird aktualisiert.");choose([]);reset(v=>v+1);if(!simulate)router.refresh();
   }catch{setFeedback("Verbindung unterbrochen. Vor dem nächsten Versuch bitte neu laden.");}
 });
 const request=(items:Entry[],note="")=>submit({action:"request",items:items.map(r=>({
   id:r.d.id,period:r.period,sponsorId:r.d.sponsorId,amountMinor:r.d.amountMinor,
   contractId:r.d.contractId??null,eventId:r.d.eventId,questionId:r.request?.id??null,questionVersion:r.request?.workflowVersion??null,
 })),note});
 return <section id="sponsor-invoice-requests" className="min-w-0 [overflow-wrap:anywhere] scroll-mt-24 mx-auto mb-5 max-w-[1180px] rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm md:px-6">
 <header className="flex flex-wrap items-center justify-between gap-3 py-2"><h2 className="text-lg font-semibold">{finance?"Rechnungsanforderungen":sponsorId?"Engagements & Rechnungen":"Sponsoring · Abrechnung"}</h2>
 <div className="flex flex-wrap items-center gap-2"><Pill tone={pendingRequests?"warning":"muted"} label={pendingRequests+" angefordert"}/><Pill tone={questions?"warning":"muted"} label={questions+" Rückfragen"}/></div>
 <Select wrapperClassName="max-w-full" className="min-h-11 max-w-full truncate pr-9!" disabled={busy} aria-label="Verein oder Anlass" value={scope} onChange={e=>{setScope(e.target.value);changeFilter()}}>
 <option value="all">Alle Engagements</option><option value="club">Verein</option>
 {Array.from(new Map(deals.flatMap(d=>d.eventId&&d.event?[[d.eventId,d.event.title] as const]:[]))).map(([id,label])=><option key={id} value={id}>{label}</option>)}</Select>
 <Select wrapperClassName="max-w-full" className="min-h-11 max-w-full truncate pr-9!" disabled={busy} aria-label="Abrechnungsjahr" value={year} onChange={e=>{setYear(e.target.value);changeFilter()}}>
 <option value="all">Alle Abrechnungsjahre</option>{Array.from(new Set(entries.map(r=>r.period.slice(0,4)))).map(y=><option key={y}>{y}</option>)}</Select></header>
 <div className="grid grid-cols-2 gap-3 py-4 sm:grid-cols-3 lg:grid-cols-6">
 {Object.entries(total).map(([label,value])=><div key={label}><div className="capitalize text-[var(--muted)]">{label}</div>
 <strong className="text-base tabular-nums [overflow-wrap:anywhere]">{money(value)}</strong></div>)}</div>
 {!finance&&!sponsorId&&<RevenueOverview rows={rows}/>}
 {!finance&&rows.length>0&&<details className="mb-4 border-t border-[var(--border)] pt-3">
 <summary className="cursor-pointer font-semibold">Noch zu fakturieren · {renewals.length} Verlängerungen in 90 Tagen</summary>
 <p className="my-2 text-xs">Aktuelle Auswahl nach vereinbartem Abrechnungstermin, inklusive Rückfragen. Bereits erstellte Rechnungen sind ausgeschlossen.</p>
 <div className="flex flex-wrap gap-4">{quarters.map(([quarter,value])=><div key={quarter}>{quarter} <strong>{money(value)}</strong></div>)}</div>
 {renewals.map(d=><div key={d.id} className="mt-3 flex flex-wrap gap-2">{dateLabel(d.endOn)} · {d.sponsor.name} · {d.title}
 {manage&&!simulate&&<Link className="underline" href={benefitHref(d,"Verlängerung prüfen · "+d.title)}>Aufgabe vorbereiten</Link>}</div>)}
 </details>}
 <p role="status" className="font-medium">{busy?"Wird gespeichert …":feedback}</p>
 {/* A saved request for a different engagement must not discard a draft. */}
 {manage&&sponsorId&&<fieldset disabled={busy} className="min-w-0" key={"draft-"+draftVersion}><Create loadPricesAction={finance?undefined:loadPricesAction} key={sponsorId} sponsorId={sponsorId} deals={finance?[]:deals} events={events} contracts={contracts} submit={data=>submit(data,true)} day={day}/></fieldset>}
 <fieldset disabled={busy} className="min-w-0" key={version}>
 {entries.length>0&&<div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] py-3">
 <div className="min-w-0 flex-1 basis-56"><Input type="search" aria-label="Engagement suchen" placeholder="Engagement suchen" title="Sponsor, Anlass, Kostenstelle oder Rechnung" value={q} onChange={e=>{setQ(e.target.value);changeFilter()}}/></div>
 <Select wrapperClassName="max-w-full" className="min-h-11 max-w-full truncate pr-9!" aria-label="Rechnungsstatus" value={filter} onChange={e=>{setFilter(e.target.value);changeFilter()}}>
 <option value="all">Alle Status</option>{Array.from(new Set(["Angefordert",...entries.map(r=>r.status)])).map(s=><option key={s}>{s}</option>)}</Select>
 </div>}
 {manage&&rows.length>0&&<div className="mb-3 flex flex-wrap items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3">
 <p role="status" aria-atomic="true" className="min-w-0 flex-1 basis-56 tabular-nums">
 {visible.length} von {rows.length} sichtbar · davon {due.length} fällig · {picked.length} ausgewählt
 {due.length>maxBatch&&<span className="block text-xs">Maximal {maxBatch} pro Anfrage. Für andere Positionen die Auswahl aufheben oder filtern.</span>}
 </p>
 {due.length>1&&<button type="button" className={secondary+" min-h-11 w-full sm:w-auto max-w-full h-auto! whitespace-normal! py-2!"} onClick={()=>choose(due.slice(0,maxBatch).map(selectionKey))}>
 {due.length>maxBatch?"Erste "+maxBatch+" fällige auswählen":"Fällige auswählen ("+due.length+")"}</button>}
 {picked.length>0&&<>
 <button type="button" className={secondary+" min-h-11 w-full sm:w-auto"} onClick={()=>choose([])}>Auswahl aufheben</button>
 <button type="button" className={primary+" min-h-11 w-full sm:w-auto max-w-full h-auto! whitespace-normal! py-2!"} onClick={()=>request(picked)}>{picked.length} anfordern · {money(totals(picked).vereinbart)}</button>
 </>}
 </div>}
 {campaign&&campaign.count>0&&<div className="flex flex-wrap items-center gap-3 pb-3">
 {campaign.href?<Link className={secondary} href={campaign.href}>Kampagne vorbereiten ({campaign.count})</Link>:<span>Für eine Kampagne auf höchstens 50 aktive Sponsoren eingrenzen.</span>}
 <span className="text-xs text-[var(--muted)]">Alle aktiven Sponsoren im Filter, je einmal. Kontakte vor dem Versand prüfen.</span>
 </div>}
 {!rows.length&&<p className="py-3">{!entries.length?(finance?"Keine Rechnungsanforderungen. Neue Anfragen aus dem Sponsoring erscheinen hier.":"Noch keine Engagements erfasst."):"Keine passenden Abrechnungen."}</p>}
 {visible.map((r,index)=>{
 const rowKey=selectionKey(r);
 const checked=selectedKeys.has(rowKey);
 return <div key={key(r)} className="border-t border-[var(--border)] py-3">
 <div className="flex flex-wrap items-center gap-3">
 {manage&&r.status==="Zu fakturieren"&&<label className="inline-flex size-11 shrink-0 items-center justify-center rounded-lg focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-[var(--sce-color-focus)]">
 <SceCheckbox aria-label={[r.d.sponsor.name,r.d.title,dateLabel(r.period),amounts[index]].join(" · ")}
 checked={checked} disabled={picked.length>=maxBatch&&!checked}
 onChange={e=>choose(e.target.checked?[...selected,rowKey]:selected.filter(k=>k!==rowKey))}/>
 </label>}
 <div className="min-w-0 flex-1 basis-56 [overflow-wrap:anywhere]">
 {!sponsorId&&(finance?<strong>{r.d.sponsor.name}</strong>:<Link className="font-semibold" href={"/dashboard/sponsoring/"+r.d.sponsorId}>{r.d.sponsor.name}</Link>)}
 <div className={sponsorId?"font-semibold":""}>{r.d.title} · {r.d.event?.title??(r.d.eventId?"Anlass":"Verein")}</div>
 <div className="text-xs text-[var(--muted)]">{dateLabel(r.period)} · {r.d.automatic?"Jährlich · automatisch":r.d.annual?"Jährlich":"Einmalig"} · {r.d.costCenter}{r.d.contractId&&<span> · Vertrag {!r.d.contract?"nicht verfügbar":sponsorId?<a className="underline" href={"#sponsor-contract-"+r.d.contractId}>{r.d.contract.endDate?dateLabel(r.d.contract.endDate):"Unbefristet"}</a>:r.d.contract.endDate?dateLabel(r.d.contract.endDate):"Unbefristet"}</span>}{sponsorId&&!r.d.contractId&&!r.d.eventId&&!simulate&&<span> · Ohne Vertragsverknüpfung (bisheriger Datensatz)</span>}</div>
 </div>
 <strong className="tabular-nums">{amounts[index]}</strong><Status status={r.status}/>
 {r.invoice&&<span className="text-xs">{r.invoice.number} · {r.invoice.sentAt?"Versendet":"Ohne Versand"} · Fällig {dateLabel(r.invoice.dueOn)}</span>}
 {manage&&r.status==="Zu fakturieren"&&<button className={secondary} onClick={()=>request([r])}>Rechnung anfordern</button>}
 </div>
 {r.request?.note&&<p className="mt-2 break-words">{r.request.note}</p>}
 {manage&&r.status==="Rückfrage"&&<form className="mt-2 flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();request([r],String(new FormData(e.currentTarget).get("reply")))}}><Input name="reply" aria-label="Antwort" maxLength={300} required/><button className={secondary}>Antwort an Finanzen</button></form>}
 {finance&&r.status==="Angefordert"&&<details className="mt-2"><summary className="cursor-pointer font-semibold">Anfrage prüfen</summary>
 <Review simulate={!!simulate} entry={r} day={day} debtor={debtors?.find(d=>d.key==="sponsor:"+r.d.sponsorId)} submit={submit}/></details>}
 {sponsorId&&<div className="mt-2 flex flex-wrap gap-3 text-xs">
 {r.d.annual&&r.d.endOn>=day&&Date.parse(r.d.endOn)-Date.parse(day)<=90*86400000&&<strong>Verlängerung prüfen</strong>}
 {r.d.benefit&&<><span className="min-w-0 max-w-full whitespace-pre-wrap">{r.d.benefit}</span>{manage&&!simulate&&<Link className="underline" href={benefitHref(r.d,r.d.benefit+" · "+r.period)}>Aufgabe vorbereiten</Link>}</>}
 </div>}
 </div>})}
 {rows.length>limit&&<button type="button" className={secondary+" min-h-11"} onClick={()=>more(limit+30)}>Weitere anzeigen</button>}
 </fieldset></section>;
}
