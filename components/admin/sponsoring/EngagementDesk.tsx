"use client";
import Link from "next/link";
import {useRouter} from "next/navigation";
import {useState,useMemo,useTransition} from "react";
import {SceTextInput as Input} from "@/components/sce/forms/SceTextInput";
import {SceCheckbox} from "@/components/sce/forms/SceCheckbox";
import Select from "@/components/ui/SceToolbarSelect";
import Pill from "@/components/admin/shared/AdminStatusPill";
import {changeDeal} from "@/lib/sponsoring/engagements/actions";
import {schedule,totals,campaignSelection,outlook,benefitHref,type Deal,type Entry} from "@/lib/sponsoring/engagements/periods";
import {dateLabel,money,type Debtor} from "@/lib/finance/invoicing/model";

type Props={canCampaign?:boolean;simulate?:(data:unknown)=>Promise<{error:string}>;deals:Deal[];day:string; sponsorId?:string; manage?:boolean; finance?:boolean;
 contact?:string; events?:{id:string;title:string}[]; debtors?:Debtor[]};
const secondary="fca-button-secondary text-sm";
const primary="fca-button-primary text-sm";
const fields="grid gap-3 sm:grid-cols-2 lg:grid-cols-3";
function Status({status}:{status:string}){
 if(["Überfällig","Abgelehnt"].includes(status))return <strong className="text-[var(--sce-danger)]">{status}</strong>;
 return <Pill label={status} tone={status==="Bezahlt"?"success":["Offen","Rückfrage","Zu fakturieren"].includes(status)?"warning":["Angefordert"].includes(status)?"default":"muted"}/>;
}
function Create({events,submit}:{events:Props["events"];submit:(data:unknown)=>void}){
 return <details className="border-t border-[var(--border)] py-3">
 <summary className="cursor-pointer font-semibold text-[var(--sce-color-accent-primary)]">+ Engagement hinzufügen</summary>
 <form className="mt-4 space-y-4" onSubmit={e=>{
 e.preventDefault();const data=Object.fromEntries(new FormData(e.currentTarget));
 submit({...data,action:"add",eventId:data.eventId||null,annual:data.interval!=="once",automatic:data.interval==="auto",display:data.visibility==="board"});
 }}>
 <div className={fields}>
 <label>Bezeichnung<Input name="title" required maxLength={70} placeholder="z. B. Vereinssponsoring"/></label>
 <label>Zuordnung<Select name="eventId"><option value="">Verein</option>{events?.map(e=><option value={e.id} key={e.id}>{e.title}</option>)}</Select></label>
 <label>Kostenstelle<Input required name="costCenter" maxLength={50}/></label>
 <label>Betrag pro Rechnung · CHF<Input name="amount" inputMode="decimal" required placeholder="750.00"/></label>
 <label>Abrechnung<Select name="interval"><option value="once">Einmalig</option><option value="year">Jährlich · manuell anfordern</option><option value="auto">Jährlich · automatisch anfordern</option></Select></label>
 <label>Erste Rechnungsanforderung<Input name="firstOn" type="date" required/></label>
 <label>Vertragsende inkl.<Input name="endOn" type="date" required/></label>
 <label>Gegenleistung<Input name="benefit" maxLength={180} placeholder="z. B. Bandenwerbung"/></label>
 <label>Infoboard<Select name="visibility"><option value="off">Keine Freigabe</option><option value="board">Für die Anzeige freigeben</option></Select></label>
 </div><p>Pro Fälligkeit entsteht ein Vorschlag. Bei automatischer Anforderung erhält Finanzen alle fälligen Perioden, auch rückwirkend. Der Rechnungsversand bleibt manuell.</p>
 <button className={primary}>Engagement speichern</button></form>
 </details>;
}

function Review({simulate,entry,debtor,day,submit}:{simulate?:boolean;entry:Entry;debtor?:Debtor;day:string;submit:(data:unknown)=>void}){
 const [action,set]=useState("QUESTION");
 const due=new Date(day);due.setUTCDate(due.getUTCDate()+30);
 return <form className="space-y-3 border-t border-[var(--border)] py-3" onSubmit={e=>{
 e.preventDefault();const values=Object.fromEntries(new FormData(e.currentTarget));
 submit({...values,id:entry.request?.id,action:action==="issue"?"issue":"review",state:action});
 }}>
 <label>Entscheid<Select value={action} onChange={e=>set(e.target.value)}>
 <option value="QUESTION">Rückfrage</option><option value="REJECTED">Ablehnen</option><option value="issue">Rechnung erstellen</option></Select></label>
 {action!=="issue"?<label>Begründung für Sponsoring<Input name="note" required maxLength={300}/></label>:debtor?
 <><div className={fields}>
 <label>Strasse<Input name="street" required maxLength={38} defaultValue={debtor.street}/></label>
 <label>Hausnummer<Input name="houseNumber" maxLength={8} defaultValue={debtor.houseNumber}/></label>
 <label>PLZ<Input name="postalCode" required defaultValue={debtor.postalCode}/></label>
 <label>Ort<Input name="city" required defaultValue={debtor.city}/></label>
 <label>Land · ISO<Input name="countryCode" required maxLength={2} defaultValue={debtor.countryCode}/></label>
 <label>Rechnungs-E-Mail<Input name="email" type="email" defaultValue={debtor.email}/></label>
 <label>Fällig am<Input name="dueOn" type="date" min={day} required defaultValue={due.toISOString().slice(0,10)}/></label>
 <label>MWST inkl.<Select name="rate" required defaultValue=""><option disabled value="">Bitte wählen</option>
 <option value="none">Keine</option><option value="81">8.1 %</option><option value="26">2.6 %</option><option value="38">3.8 %</option></Select></label>
 </div><p>Für {debtor.name} {simulate?"simulieren wir":"erstellen wir"} eine Rechnung über {money(entry.amount)}. Der Versand erfolgt separat in der Rechnungsverwaltung.</p></>:
 <p role="alert">Debitor fehlt. Bitte Kundenregister und Sponsoring-Leserecht prüfen.</p>}
 <button className={primary} disabled={action==="issue"&&!debtor}>{action==="issue"?(simulate?"Rechnung simulieren":"Rechnung verbindlich erstellen"):action==="QUESTION"?"Rückfrage senden":"Anfrage ablehnen"}</button>
 </form>;
}
export function EngagementDesk({canCampaign,simulate,contact,deals,day,sponsorId,manage,finance,events,debtors}:Props){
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
 return <section className="mx-auto mb-5 max-w-[1180px] rounded-2xl border border-[var(--border)] bg-[var(--surface)] px-4 py-3 text-sm md:px-6">
 <header className="flex flex-wrap items-center justify-between gap-3 py-2"><h2 className="text-lg font-semibold">{finance?"Rechnungsanforderungen":sponsorId?"Engagements & Rechnungen":"Sponsoring · Abrechnung"}</h2>
 <Select aria-label="Verein oder Anlass" value={scope} onChange={e=>{setScope(e.target.value);choose([])}}>
 <option value="all">Alle Engagements</option><option value="club">Verein</option>
 {Array.from(new Map(deals.flatMap(d=>d.eventId&&d.event?[[d.eventId,d.event.title] as const]:[]))).map(([id,label])=><option key={id} value={id}>{label}</option>)}</Select>
 <Select aria-label="Abrechnungsjahr" value={year} onChange={e=>{setYear(e.target.value);choose([])}}>
 <option value="all">Alle Vertragsjahre</option>{Array.from(new Set(entries.map(r=>r.period.slice(0,4)))).map(y=><option key={y}>{y}</option>)}</Select></header>
 <div className="grid grid-cols-2 gap-3 py-4 sm:grid-cols-3 lg:grid-cols-6">
 {Object.entries(total).map(([label,value])=><div key={label}><div className="capitalize text-[var(--muted)]">{label}</div>
 <strong className="text-base tabular-nums">{money(value)}</strong></div>)}</div>
 {!finance&&rows.length>0&&<details className="mb-4 border-t border-[var(--border)] pt-3">
 <summary className="cursor-pointer font-semibold">Noch zu fakturieren · {renewals.length} Verlängerungen in 90 Tagen</summary>
 <p className="my-2 text-xs">Aktuelle Auswahl nach vereinbartem Abrechnungstermin, inklusive Rückfragen. Bereits erstellte Rechnungen sind ausgeschlossen.</p>
 <div className="flex flex-wrap gap-4">{quarters.map(([quarter,value])=><div key={quarter}>{quarter} <strong>{money(value)}</strong></div>)}</div>
 {renewals.map(d=><div key={d.id} className="mt-3 flex flex-wrap gap-2">{dateLabel(d.endOn)} · {d.sponsor.name} · {d.title}
 {manage&&!simulate&&<Link className="underline" href={benefitHref(d,"Verlängerung prüfen · "+d.title)}>Aufgabe vorbereiten</Link>}</div>)}
 </details>}
 <p role="status" className="font-medium">{busy?"Wird gespeichert …":feedback}</p>
 <fieldset disabled={busy} className="min-w-0" key={version}>
 {manage&&sponsorId&&<Create events={events} submit={submit}/>}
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
 {!rows.length&&<p className="py-3">{!entries.length&&!finance?"Noch keine Engagements erfasst.":"Keine passenden Abrechnungen."}</p>}
 {rows.slice(0,limit).map(r=><div key={key(r)} className="border-t border-[var(--border)] py-3">
 <div className="flex flex-wrap items-center gap-3">
 {manage&&r.status==="Zu fakturieren"&&<SceCheckbox aria-label={r.d.title+" "+r.period} checked={selected.includes(key(r))} onChange={e=>choose(e.target.checked?[...selected,key(r)].slice(0,100):selected.filter(k=>k!==key(r)))}/>}
 <div className="min-w-0 flex-1 basis-56 [overflow-wrap:anywhere]">
 {!sponsorId&&(finance?<strong>{r.d.sponsor.name}</strong>:<Link className="font-semibold" href={"/dashboard/sponsoring/"+r.d.sponsorId}>{r.d.sponsor.name}</Link>)}
 <div className={sponsorId?"font-semibold":""}>{r.d.title} · {r.d.event?.title??(r.d.eventId?"Anlass":"Verein")}</div>
 <div className="text-xs text-[var(--muted)]">{dateLabel(r.period)} · {r.d.automatic?"Jährlich · automatisch":r.d.annual?"Jährlich":"Einmalig"} · {r.d.costCenter} · Ende {dateLabel(r.d.endOn)}</div>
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
