"use client";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {useState,useMemo,useTransition,useEffect,useRef,useId} from "react";
import {SceTextInput as Input} from "@/components/sce/forms/SceTextInput";
import {SceCheckbox} from "@/components/sce/forms/SceCheckbox";
import Select from "@/components/ui/SceToolbarSelect";
import Pill from "@/components/admin/shared/AdminStatusPill";
import {changeDeal,previewDealInvoice} from "@/lib/sponsoring/engagements/actions";
import {schedule,totals,campaignSelection,outlook,benefitHref,revenueBreakdown,type Deal,type Entry} from "@/lib/sponsoring/engagements/periods";
import {recurringBillingEligibility} from "@/lib/sponsoring/engagements/recurrence";
import {presentSponsorContractStatus} from "@/lib/sponsoring/sponsor-contract-presentation";
import type {SponsorContractRow} from "./SponsorContractsSection";
import {dateLabel,money,type Contact} from "@/lib/finance/invoicing/model";

type Props={canCampaign?:boolean;simulate?:(data:unknown)=>Promise<{error:string}>;deals:Deal[];day:string; sponsorId?:string; manage?:boolean; finance?:boolean;
 contact?:string; contracts?:SponsorContractRow[]; events?:{id:string;title:string}[]; debtors?:Contact[]};
const secondary="fca-button-secondary text-sm";
const primary="fca-button-primary text-sm";
const fields="grid gap-3 sm:grid-cols-2 lg:grid-cols-3";
function Status({status}:{status:string}){
 if(["Überfällig","Abgelehnt"].includes(status))return <strong className="text-[var(--sce-danger)]">{status}</strong>;
 return <Pill label={status} tone={status==="Bezahlt"?"success":["Offen","Rückfrage","Zu fakturieren","Vertrag prüfen"].includes(status)?"warning":["Angefordert"].includes(status)?"default":"muted"}/>;
}
function Create({events,contracts,submit,day}:{events:Props["events"];contracts:Props["contracts"];submit:(data:unknown)=>void;day:string}){
 const eligible=(contracts??[]).filter(c=>c.endDate);
 const [contractId,setContractId]=useState("");
 const contract=eligible.find(c=>c.id===contractId)??(eligible.length===1?eligible[0]:undefined);
 const [firstOn,setFirstOn]=useState("");
 const [mode,setMode]=useState<{value:string;contractId:string;firstOn:string}>({value:"once",contractId:"",firstOn:""});
 const recurrence=recurringBillingEligibility(contract,firstOn,day);
 const hintId=useId();
 const interval=recurrence.allowed&&mode.contractId===contract?.id&&mode.firstOn===firstOn?mode.value:"once";
 return <details className="border-t border-[var(--border)] py-3">
 <summary className="cursor-pointer font-semibold text-[var(--sce-color-accent-primary)]">+ Engagement hinzufügen</summary>
 <form className="mt-4 space-y-4" onSubmit={e=>{
 e.preventDefault();if(!contract)return;const data=Object.fromEntries(new FormData(e.currentTarget));
 submit({...data,action:"add",eventId:data.eventId||null,annual:interval!=="once",automatic:interval==="auto",display:data.visibility==="board"});
 }}>
 <div className={fields}>
 <label>Bezeichnung<Input name="title" required maxLength={70} placeholder="z. B. Vereinssponsoring"/></label>
 <label>Zuordnung<Select name="eventId"><option value="">Verein</option>{events?.map(e=><option value={e.id} key={e.id}>{e.title}</option>)}</Select></label>
 <label>Kostenstelle<Input required name="costCenter" maxLength={50}/></label>
 <label>Betrag pro Rechnung · CHF<Input name="amount" inputMode="decimal" required placeholder="750.00"/></label>
 <label>Vertrag<Select name="contractId" required value={contract?.id??""} onChange={e=>{setContractId(e.target.value);setMode({value:"once",contractId:"",firstOn:""});}}><option value="">Vertrag auswählen</option>{eligible.map(c=><option key={c.id} value={c.id}>{dateLabel(c.startDate)} – {dateLabel(c.endDate!)} · {presentSponsorContractStatus(c.status)}</option>)}</Select></label>
 <label>Vertragsende inkl.<Input readOnly aria-readonly="true" value={contract?.endDate?dateLabel(contract.endDate):"—"} className="bg-[var(--surface-2)]" /><span className="mt-1 block text-xs text-[var(--muted)]">Aus dem ausgewählten Vertrag</span></label>

 <label>Erste Rechnungsanforderung<Input name="firstOn" type="date" required value={firstOn} onChange={e=>{setFirstOn(e.target.value);setMode({value:"once",contractId:"",firstOn:""});}}/></label>
 <label>Abrechnung<Select name="interval" value={interval} onChange={e=>{const value=e.target.value;if(value==="once"||recurrence.allowed)setMode({value,contractId:contract?.id??"",firstOn});}} aria-describedby={hintId}><option value="once">Einmalig</option><option value="year" disabled={!recurrence.allowed}>Jährlich · manuell anfordern</option><option value="auto" disabled={!recurrence.allowed}>Jährlich · automatisch anfordern</option></Select><span id={hintId} className="mt-1 block text-xs text-[var(--muted)]" aria-live="polite">{recurrence.reason}</span></label>
 <label>Gegenleistung<Input name="benefit" maxLength={180} placeholder="z. B. Bandenwerbung"/></label>
 <label>Infoboard<Select name="visibility"><option value="off">Keine Freigabe</option><option value="board">Für die Anzeige freigeben</option></Select></label>
 </div>{!eligible.length&&<p className="text-[var(--sce-danger)]">Bitte zuerst im Abschnitt <a className="underline font-medium" href="#sponsor-contracts">Verträge</a> einen Vertrag mit Enddatum erfassen.</p>}<p>Pro Fälligkeit entsteht ein Vorschlag. Bei automatischer Anforderung erhält Finanzen alle fälligen Perioden, auch rückwirkend. Der Rechnungsversand bleibt manuell.</p>
 <button className={primary} disabled={!contract}>Engagement speichern</button></form>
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
   else submit({...values,id:entry.request?.id,action:"review",state:action});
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
export function EngagementDesk({canCampaign,simulate,contact,deals,day,sponsorId,manage,finance,events,debtors,contracts}:Props){
 const router=useRouter();
 const [busy,start]=useTransition();
 const [feedback,setFeedback]=useState("");
 const [year,setYear]=useState("all"),[filter,setFilter]=useState(finance?"Angefordert":"all"),[q,setQ]=useState("");
 const [selected,choose]=useState<string[]>([]);
 const [version,reset]=useState(0);
 const [scope,setScope]=useState("all");
 const entries=useMemo(()=>schedule(deals,day).filter(r=>!finance||r.request),[deals,day,finance]);
 const rows=entries.filter(r=>(scope==="all"||(r.d.eventId??"club")===scope)&&(year==="all"||r.period.startsWith(year))&&(filter==="all"||r.status===filter)&&
 [r.d.sponsor.name,r.d.title,r.d.costCenter,r.d.event?.title,r.invoice?.number].join(" ").toLowerCase().includes(q.toLowerCase().trim()));
 const total=totals(rows);
 const pendingRequests=entries.filter(r=>r.status==="Angefordert").length;
 const questions=entries.filter(r=>r.status==="Rückfrage").length;
 const campaign=canCampaign&&manage&&!simulate?campaignSelection(rows):null;
 const {quarters,renewals}=outlook(rows,day);
 
 const key=(r:Entry)=>r.d.id+"/"+r.period;
 const due=rows.filter(r=>r.status==="Zu fakturieren");
 const picked=due.filter(r=>selected.includes(key(r)));
 const submit=(data:unknown)=>start(async()=>{
   setFeedback("");
   try{
     const result=await (simulate??changeDeal)({...data as object,sponsorId});
     if(result.error){setFeedback(result.error);return;}
     setFeedback("Gespeichert. Die Übersicht wird aktualisiert.");choose([]);reset(v=>v+1);if(!simulate)router.refresh();
   }catch{setFeedback("Verbindung unterbrochen. Vor dem nächsten Versuch bitte neu laden.");}
 });
 const request=(items:Entry[],note="")=>submit({action:"request",items:items.map(r=>({id:r.d.id,period:r.period})),note});
 const [limit,more]=useState(30);
 return <section id="sponsor-invoice-requests" className="scroll-mt-24 mx-auto mb-5 max-w-[1180px] rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm md:px-6">
 <header className="flex flex-wrap items-center justify-between gap-3 py-2"><h2 className="text-lg font-semibold">{finance?"Rechnungsanforderungen":sponsorId?"Engagements & Rechnungen":"Sponsoring · Abrechnung"}</h2>
 <div className="flex flex-wrap items-center gap-2"><Pill tone={pendingRequests?"warning":"muted"} label={pendingRequests+" angefordert"}/><Pill tone={questions?"warning":"muted"} label={questions+" Rückfragen"}/></div>
 <Select aria-label="Verein oder Anlass" value={scope} onChange={e=>{setScope(e.target.value);choose([])}}>
 <option value="all">Alle Engagements</option><option value="club">Verein</option>
 {Array.from(new Map(deals.flatMap(d=>d.eventId&&d.event?[[d.eventId,d.event.title] as const]:[]))).map(([id,label])=><option key={id} value={id}>{label}</option>)}</Select>
 <Select aria-label="Abrechnungsjahr" value={year} onChange={e=>{setYear(e.target.value);choose([])}}>
 <option value="all">Alle Abrechnungsjahre</option>{Array.from(new Set(entries.map(r=>r.period.slice(0,4)))).map(y=><option key={y}>{y}</option>)}</Select></header>
 <div className="grid grid-cols-2 gap-3 py-4 sm:grid-cols-3 lg:grid-cols-6">
 {Object.entries(total).map(([label,value])=><div key={label}><div className="capitalize text-[var(--muted)]">{label}</div>
 <strong className="text-base tabular-nums">{money(value)}</strong></div>)}</div>
 {!finance&&!sponsorId&&<RevenueOverview rows={rows}/>}
 {!finance&&rows.length>0&&<details className="mb-4 border-t border-[var(--border)] pt-3">
 <summary className="cursor-pointer font-semibold">Noch zu fakturieren · {renewals.length} Verlängerungen in 90 Tagen</summary>
 <p className="my-2 text-xs">Aktuelle Auswahl nach vereinbartem Abrechnungstermin, inklusive Rückfragen. Bereits erstellte Rechnungen sind ausgeschlossen.</p>
 <div className="flex flex-wrap gap-4">{quarters.map(([quarter,value])=><div key={quarter}>{quarter} <strong>{money(value)}</strong></div>)}</div>
 {renewals.map(d=><div key={d.id} className="mt-3 flex flex-wrap gap-2">{dateLabel(d.endOn)} · {d.sponsor.name} · {d.title}
 {manage&&!simulate&&<Link className="underline" href={benefitHref(d,"Verlängerung prüfen · "+d.title)}>Aufgabe vorbereiten</Link>}</div>)}
 </details>}
 <p role="status" className="font-medium">{busy?"Wird gespeichert …":feedback}</p>
 <fieldset disabled={busy} className="min-w-0" key={version}>
 {manage&&sponsorId&&<Create events={events} contracts={contracts} submit={submit} day={day}/>}
 {entries.length>0&&<div className="flex flex-wrap items-center gap-2 border-t border-[var(--border)] py-3">
 <div className="min-w-0 flex-1 basis-56"><Input type="search" aria-label="Engagement suchen" placeholder="Sponsor, Anlass, Kostenstelle oder Rechnung" value={q} onChange={e=>{setQ(e.target.value);choose([])}}/></div>
 <Select aria-label="Rechnungsstatus" value={filter} onChange={e=>{setFilter(e.target.value);choose([])}}>
 <option value="all">Alle Status</option>{Array.from(new Set(["Angefordert",...entries.map(r=>r.status)])).map(s=><option key={s}>{s}</option>)}</Select>
 {manage&&due.length>1&&<button className={secondary} onClick={()=>choose(due.slice(0,100).map(key))}>Fällige auswählen ({Math.min(100,due.length)})</button>}
 {manage&&picked.length>0&&<button className={primary} onClick={()=>request(picked)}>{picked.length} anfordern · {money(totals(picked).vereinbart)}</button>}
 </div>}
 {campaign&&campaign.count>0&&<div className="flex flex-wrap items-center gap-3 pb-3">
 {campaign.href?<Link className={secondary} href={campaign.href}>Kampagne vorbereiten ({campaign.count})</Link>:<span>Für eine Kampagne auf höchstens 50 aktive Sponsoren eingrenzen.</span>}
 <span className="text-xs text-[var(--muted)]">Alle aktiven Sponsoren im Filter, je einmal. Kontakte vor dem Versand prüfen.</span>
 </div>}
 {!rows.length&&<p className="py-3">{!entries.length?(finance?"Keine Rechnungsanforderungen. Neue Anfragen aus dem Sponsoring erscheinen hier.":"Noch keine Engagements erfasst."):"Keine passenden Abrechnungen."}</p>}
 {rows.slice(0,limit).map(r=><div key={key(r)} className="border-t border-[var(--border)] py-3">
 <div className="flex flex-wrap items-center gap-3">
 {manage&&r.status==="Zu fakturieren"&&<SceCheckbox aria-label={r.d.title+" "+r.period} checked={selected.includes(key(r))} onChange={e=>choose(e.target.checked?[...selected,key(r)].slice(0,100):selected.filter(k=>k!==key(r)))}/>}
 <div className="min-w-0 flex-1 basis-56 [overflow-wrap:anywhere]">
 {!sponsorId&&(finance?<strong>{r.d.sponsor.name}</strong>:<Link className="font-semibold" href={"/dashboard/sponsoring/"+r.d.sponsorId}>{r.d.sponsor.name}</Link>)}
 <div className={sponsorId?"font-semibold":""}>{r.d.title} · {r.d.event?.title??(r.d.eventId?"Anlass":"Verein")}</div>
 <div className="text-xs text-[var(--muted)]">{dateLabel(r.period)} · {r.d.automatic?"Jährlich · automatisch":r.d.annual?"Jährlich":"Einmalig"} · {r.d.costCenter} · Ende {r.d.contractId&&sponsorId?<a className="underline" href={"#sponsor-contract-"+r.d.contractId}>{dateLabel(r.d.endOn)}</a>:dateLabel(r.d.endOn)}{sponsorId&&!r.d.contractId&&!simulate&&<span> · Ohne Vertragsverknüpfung (bisheriges Datum)</span>}</div>
 </div>
 <strong className="tabular-nums">{money(r.amount)}</strong><Status status={r.status}/>
 {r.invoice&&<span className="text-xs">{r.invoice.number} · {r.invoice.sentAt?"Versendet":"Ohne Versand"} · Fällig {dateLabel(r.invoice.dueOn)}</span>}
 {manage&&r.status==="Zu fakturieren"&&<button className={secondary} onClick={()=>request([r])}>Rechnung anfordern</button>}
 </div>
 {r.request?.note&&<p className="mt-2 break-words">{r.request.note}</p>}
 {manage&&r.status==="Rückfrage"&&<form className="mt-2 flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();request([r],String(new FormData(e.currentTarget).get("reply")))}}><Input name="reply" aria-label="Antwort" maxLength={300} required/><button className={secondary}>Antwort an Finanzen</button></form>}
 {finance&&r.status==="Angefordert"&&<details className="mt-2"><summary className="cursor-pointer font-semibold">Anfrage prüfen</summary>
 <Review simulate={!!simulate} entry={r} day={day} debtor={debtors?.find(d=>d.key==="sponsor:"+r.d.sponsorId)} submit={submit}/></details>}
 {sponsorId&&<div className="mt-2 flex flex-wrap gap-3 text-xs">
 {r.d.annual&&r.d.endOn>=day&&Date.parse(r.d.endOn)-Date.parse(day)<=90*86400000&&<strong>Verlängerung prüfen</strong>}
 {manage&&contact&&!simulate&&<a className="underline" href={"mailto:"+encodeURIComponent(contact)+"?subject="+encodeURIComponent(r.d.title+" · "+r.period)}>E-Mail vorbereiten</a>}
 {manage&&!simulate&&r.period===r.d.firstOn&&<button className={secondary} onClick={()=>submit({action:"display",id:r.d.id,display:!r.d.display})}>{r.d.display?"Infoboard-Freigabe widerrufen":"Namen auf Infoboard freigeben"}</button>}
 {r.d.display&&<span>Infoboard freigegeben</span>}
 {r.d.benefit&&<><span>{r.d.benefit}</span>{manage&&!simulate&&<Link className="underline" href={benefitHref(r.d,r.d.benefit+" · "+r.period)}>Aufgabe vorbereiten</Link>}</>}
 </div>}
 </div>)}
 {rows.length>limit&&<button className={secondary} onClick={()=>more(limit+30)}>Weitere anzeigen</button>}
 </fieldset></section>;
}
