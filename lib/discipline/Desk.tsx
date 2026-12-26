"use client";

import { NativeSwitch } from "@/components/ui/SwitchToggle";
import {clubAuditTime} from "../club-audit-time";
import { useState, useSyncExternalStore, useTransition, type FormEvent } from "react";
import { ArrowLeft, ChevronRight, LockKeyhole, Plus, Search } from "lucide-react";
import { standardCategories, openCase, canManage, measureAgenda, agendaDate, states, type CompareCorrection, type Correction, type Summary, type Ticket, type Reviewer } from "./workflow";

type Props = {
  initialScope?: "mine" | "review";
  compare?:CompareCorrection;
  actor: string; reviewers: Reviewer[]; rows: Summary[]; selected: Ticket | null;
  today: string; zone: string; categories:string[]; configure:(data:FormData)=>Promise<string>; save: (error: string, data: FormData) => Promise<string>;
};
const field = "block mt-1 w-full min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 min-h-11 text-base font-normal text-[color:var(--foreground)] focus:outline-2 focus:outline-[var(--sce-primary)]";
const btn = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50";
const primary = btn + " bg-[#A3501A] text-white hover:bg-[#813C12]";
const secondary = btn + " bg-[var(--surface)] border border-[var(--border)] hover:bg-[var(--surface-2)]";
const panel = "rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-4 min-w-0";
const grid = "grid gap-4 sm:grid-cols-2";
const path = "/dashboard/vorfaelle-disziplin";
const showDate = (iso: string) => iso ? iso.split("-").reverse().join(".") : "–";
const tones = {
  new: "bg-amber-50 text-amber-900", active: "bg-blue-50 text-blue-900",
  closed: "bg-emerald-50 text-emerald-900", archived: "bg-slate-100 text-slate-800"
};
// Do not accept private form input until submit handlers are attached.
const subscribe=()=>()=>{};
function Comparison({revision,compare}:{revision:number;compare:CompareCorrection}) {
  const [rows,setRows]=useState<Correction[] | null>(null);
  const [loading,start]=useTransition();
  return <div className="[overflow-wrap:anywhere]">
    <button type="button" className="min-h-11 font-semibold underline underline-offset-4"
      aria-expanded={rows!==null} disabled={loading}
      onClick={()=>{
        if(rows!==null){setRows(null);return}
        start(async()=>{
          try { setRows(await compare(revision) ?? []) }
          catch { setRows([]) }
        });
      }}>
      {loading?"Wird geladen …":rows!==null?"Vergleich schliessen":"Änderung vergleichen"}
    </button>
    {rows!==null && <div role="status" className="space-y-3 rounded-xl bg-[var(--surface-2)] p-3">
      {!rows.length && <p>Vergleich nicht verfügbar. Bitte Zugriff und aktuellen Stand prüfen.</p>}
      {rows.map(row=><section key={row.label}>
        <strong>{row.label}</strong>
        <dl className="whitespace-pre-wrap">
          <dt className="mt-2 text-xs text-[color:var(--text-2)]">Vorher</dt><dd>{row.before}</dd>
          <dt className="mt-2 text-xs text-[color:var(--text-2)]">Nachher</dt><dd>{row.after}</dd>
        </dl>
      </section>)}
    </div>}
  </div>;
}
function History({history,who,zone,compare}:{compare?:CompareCorrection;history:Ticket["history"];who:(actor:string)=>string;zone:string}){
  const [query,search]=useState("");
  const [size,limit]=useState(20);
  const clock=clubAuditTime(zone);
  const term=query.trim().toLocaleLowerCase("de");
  const matches=term?history.filter(h=>[h.action,h.detail,who(h.actor),String(h.revision),clock.format(new Date(h.changed))]
    .join(" ").toLocaleLowerCase("de").includes(term)):history;
  return <>
    {history.length>5&&<div>
      <input type="search" className={field} autoComplete="off" maxLength={100} value={query}
        aria-label="Fallverlauf durchsuchen" placeholder="Notiz, Datum oder Änderung"
        onChange={e=>{search(e.target.value);limit(20)}}/>
      <p role="status" className="mt-2 text-xs text-[color:var(--text-2)]">{matches.length} von {history.length} Einträgen</p>
    </div>}
    <ol>{matches.slice(0,size).map(h=><li className="space-y-1 border-t border-[var(--border)] py-3" key={h.revision}>
      <strong>{h.action}</strong><p className="text-xs text-[color:var(--text-2)]">Nr. {h.revision} · {who(h.actor)} · <time dateTime={h.changed}>
        {clock.format(new Date(h.changed))}
      </time></p>
      {h.detail && <p className="whitespace-pre-wrap">{h.detail}</p>}
      {compare && h.action==="Falldaten bearbeitet" && <Comparison revision={h.revision} compare={compare}/>}
    </li>)}</ol>
    {matches.length>size&&<button type="button" className={secondary} onClick={()=>limit(size+20)}>
      Ältere Einträge anzeigen · {matches.length-size}
    </button>}
  </>;
}
function Status({ state }: { state: Summary["state"] }) {
  return <span className={"inline-block rounded-full px-2.5 py-1 text-xs font-semibold " + tones[state]}>{states[state]}</span>;
}
function ClosedAccess({body,who,submit}:{
  body:Ticket["body"];who:(id:string)=>string;submit:(e:FormEvent<HTMLFormElement>)=>void;
}){
  const [target,choose]=useState("");
  const others=body.readers.filter(id=>id!==body.creator);
  const reader=others.find(id=>"one:"+id===target);
  const all=target==="all";
  return <details>
    <summary className="cursor-pointer py-3 font-semibold">Zugriff einschränken</summary>
    <form method="post" autoComplete="off" onSubmit={submit} className="space-y-3">
      <label className="block">Zugriff entziehen für
        <select required className={field} value={target} onChange={e=>choose(e.target.value)}>
          <option value="">Bitte auswählen</option>
          {others.map(id=><option key={id} value={"one:"+id}>{who(id)}{body.owner===id?" · Fallleitung":""}</option>)}
          {others.length>1&&<option value="all">Alle ausser mir</option>}
        </select>
      </label>
      {reader&&<input type="hidden" name="reader" value={reader}/>}
      {(reader||all)&&<p role="status" className="rounded-xl bg-[var(--surface-2)] p-3">
        Zugriff behalten · {body.readers.filter(id=>all?id===body.creator:id!==reader).map(who).join(" · ")}.
        {body.owner!==body.creator&&(all||body.owner===reader)?" Du übernimmst die Fallleitung.":""} Der Status bleibt erhalten.
      </p>}
      <label className="block">Begründung<textarea className={field} spellCheck={false} name="reason" maxLength={500} required/></label>
      <button className={secondary} name="action" disabled={!reader&&!all} value={all?"restrict":"revoke"}>
        {all?"Zugriff für alle anderen entziehen":"Zugriff entziehen"}
      </button>
    </form>
  </details>;
}
function AccessEditor({body,reviewers,submit}:{
  body:Ticket["body"];reviewers:Reviewer[];submit:(e:FormEvent<HTMLFormElement>)=>void;
}){
  const eligible=new Map(reviewers.map(person=>[person.id,person.name]));
  const [owner,lead]=useState(eligible.has(body.owner)?body.owner:"");
  const [extra,include]=useState(()=>body.readers.filter(id=>eligible.has(id)&&id!==body.creator&&id!==body.owner));
  const [term,search]=useState("");
  const query=term.trim().toLocaleLowerCase("de");
  const next=new Set([body.creator,owner,...extra].filter(Boolean));
  const candidates=reviewers.filter(r=>r.id!==body.creator&&r.id!==owner);
  // Never unmount a checked control when filtering. FormData contains only
  // successful inputs, so filtering one out would silently revoke access.
  const available=candidates.filter(r=>!next.has(r.id)&&r.name.toLocaleLowerCase("de").includes(query));
  const visible=[...candidates.filter(r=>next.has(r.id)),...available];
  const added=Array.from(next).filter(id=>!body.readers.includes(id));
  const removed=body.readers.filter(id=>!next.has(id));
  const returning=body.measures.filter(m=>!m.done&&m.responsible&&removed.includes(m.responsible));
  const names=(ids:string[])=>ids.map(id=>eligible.get(id)??"Nicht mehr berechtigt").join(" · ");
  return <details id="fallteam" className="scroll-mt-24"><summary className="cursor-pointer py-3 font-semibold">Zugriff und Zuständigkeit ändern</summary>
    <form method="post" autoComplete="off" onSubmit={submit} className="space-y-3">
      <p>Alle im Fallteam sehen die gesamte Akte und den Verlauf. Du und die Fallleitung dürfen den Fall bearbeiten.</p>
      <label className="block">Fallleitung<select name="owner" required className={field} value={owner} onChange={e=>lead(e.target.value)}>
        {!eligible.has(body.owner)&&<option value="">Neue Fallleitung wählen</option>}
        {reviewers.map(r=><option key={r.id} value={r.id}>{r.name}{r.id===body.creator?" (ich)":""}</option>)}
      </select></label>
      {reviewers.length>6&&<div>
        <label className="block">Weitere Personen suchen
          <input className={field} type="search" spellCheck={false} value={term} maxLength={100}
            onChange={e=>search(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")e.preventDefault()}}/>
        </label>
        <span role="status" className="text-sm text-[color:var(--text-2)]">
          {available.length===0?"Keine weiteren Treffer":available.length+" zur Auswahl"} · Ausgewählte bleiben sichtbar
        </span>
      </div>}
      {visible.length>0&&<div className="max-h-60 overflow-y-auto p-1">
        {visible.map(r=>
          <label key={r.id} className="flex min-h-11 cursor-pointer items-center gap-2 break-words">
            <NativeSwitch name="committee" value={r.id} checked={next.has(r.id)}
              onChange={e=>include(e.target.checked?[...extra,r.id]:extra.filter(id=>id!==r.id))}/>
            <span className="min-w-0">{r.name} zusätzlich einbeziehen</span>
          </label>)}
      </div>}
      <div aria-live="polite" className="space-y-1 rounded-xl bg-[var(--surface-2)] p-3">
        <strong>Nach dem Speichern · {next.size} {next.size===1?"Person":"Personen"}</strong>
        {!!added.length&&<p>Neu mit Zugriff · {names(added)}</p>}
        {!!removed.length&&<p>Ohne Zugriff · {names(removed)}</p>}
        {!!returning.length&&<p>Zurück an die Fallleitung · {returning.map(m=>m.title).join(", ")}</p>}
        {returning.some(m=>m.feedback)&&<p>Die bisherigen Rückmeldungen bleiben im Verlauf. Die Fallleitung muss die offenen Massnahmen selbst abschliessen oder neu zuweisen.</p>}
        {owner!==body.owner&&owner&&<p>Neue Leitung · {names([owner])}</p>}
      </div>
      <button className={secondary} disabled={!owner||(!added.length&&!removed.length&&owner===body.owner)} name="action" value="assign">Fallteam speichern</button>
    </form>
  </details>;
}
export function Desk({ compare, actor, reviewers, rows, selected, today, zone, save, initialScope, categories=standardCategories, configure }: Props) {
  const ready=useSyncExternalStore(subscribe,()=>true,()=>false);
  const [creating, setCreating] = useState(false);
  const [q, search] = useState("");
  const [status, filter] = useState("open");
  const [advanced, showFilters] = useState(false);
  const [urgent, onlyUrgent] = useState(false);
  const [category,setCategory]=useState("");
  const [owner, setOwner] = useState("");
  const extraFilters=[owner,category].filter(Boolean).length;
  const [pending, start] = useTransition();
  const [error, fail] = useState("");
  const [page, setPage] = useState(1);
  const b = selected?.body;
  const manager = b && canManage(b,actor);
  const editable = manager && b && openCase(b.state);
  const agenda=b?measureAgenda(b,actor):[];
  const pendingMeasures=agenda.filter(entry=>!entry.measure.done).length;
  const tasks=[
    ["open","Offen",pendingMeasures],
    ["mine","Für mich",agenda.filter(entry=>entry.mine).length],
    ["review","Ergebnisse prüfen",agenda.filter(entry=>entry.review).length],
    ["done","Erledigt",agenda.length-pendingMeasures],
    ["all","Alle",agenda.length]
  ] as const;
  const filters=tasks.filter(([key,,count])=>count>0&&(key!=="all"||pendingMeasures<agenda.length));
  const [scope,setScope]=useState(initialScope&&filters.some(([key])=>key===initialScope)
    ?initialScope:pendingMeasures>0?"open":"all");
  const names = new Map(reviewers.map(r => [r.id, r.id === actor ? "Ich" : r.name]));
  const who = (id: string) => names.get(id) || "Frühere Zuständigkeit";
  const needsLead = (r:Pick<Summary,"state"|"owner">) => openCase(r.state) && !names.has(r.owner);
  const late = (r: Summary) => Boolean(r.due && r.due < today && openCase(r.state));
  const term=q.trim().toLocaleLowerCase("de");
  const availableCategories=Array.from(new Set(rows.map(r=>r.category))).sort((a,b)=>a.localeCompare(b,"de"));
  // A case can have an overdue follow-up and later tasks for different
  // readers. Personal queues must sort and label their own deadlines.
  const taskDate=(r:Summary)=>status==="mine"?r.mineDue:status==="results"?r.reviewDue:undefined;
  const sortDate=(r:Summary)=>status==="week"||status==="today"?agendaDate(r,today):taskDate(r)||r.due;
  function deadlines(r:Summary){
    const specific=taskDate(r);
    const upcoming=status==="today"||status==="week"?agendaDate(r,today):"";
    const due=specific||upcoming||r.due;
    if(!due)return null;
    const missed=due<today&&openCase(r.state);
    const label=status==="mine"?"Meine Frist":"Frist der Massnahme";
    const timing=missed?"Überfällig":due===today?"Heute":specific?"":"Fällig";
    return <>
      <p className={missed?"font-semibold text-[color:var(--sce-danger)]":""}>
        {specific&&label+" · "}{timing&&timing+" · "}
        <time dateTime={due}>{showDate(due)}</time>
      </p>
      {!specific&&!upcoming&&late(r)&&agendaDate(r,today)&&<p>{r.nextDue===today?"Auch heute fällig":"Weitere Frist · "+showDate(agendaDate(r,today))}</p>}
    </>;
  }
  const match = rows.filter(r => (!category||category===r.category) && (!urgent || (r.urgent && openCase(r.state))) && (!owner || r.owner === owner) &&
    [r.title, r.category, who(r.owner)].join(" ").toLocaleLowerCase("de").includes(term));
  const visible = match.filter(r => status === "open" ? openCase(r.state) : status === "late" ? late(r) :
    status === "unassigned" ? needsLead(r) :
    status === "results" ? openCase(r.state) && !!r.awaiting :
    status === "mine" ? openCase(r.state) && !!r.mine :
    status === "today" ? agendaDate(r,today)===today :
    status === "week" ? !!agendaDate(r,today) : status === "all" || r.state === status).sort((a,b) => Number(Boolean(b.urgent && openCase(b.state)))-Number(Boolean(a.urgent && openCase(a.state))) || (sortDate(a) || "z").localeCompare(sortDate(b) || "z"));
  const lastPage=Math.max(1,Math.ceil(visible.length/25));
  const currentPage=Math.min(page,lastPage);
  const choices = reviewers.map(r => <option key={r.id} value={r.id}>{r.name}{r.id === actor ? " (ich)" : ""}</option>);
  const responsibleOptions=reviewers.filter(r=>b?.readers.includes(r.id)).map(r=>
    <option key={r.id} value={r.id}>{who(r.id)}</option>);
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending) return;
    const data = new FormData(e.currentTarget, (e.nativeEvent as SubmitEvent).submitter);
    fail("");
    start(async () => {
      const message = await save("", data);
      if (message) {
        fail(message);
        document.getElementById("akte")?.scrollIntoView({ block: "start" });
      }
    });
  }
  const fields = <form method="post" autoComplete="off" className="space-y-4" onSubmit={submit}>
    <label className="block">Kurztitel<input className={field} name="title" maxLength={110} required defaultValue={b?.title} placeholder="Ohne Namen oder sensible Details" /></label>
    <div className={grid}>
      <label>Kategorie<input className={field} name="category" maxLength={50} required list="kategorien" defaultValue={b?.category} placeholder="Wählen oder eingeben" /></label>
      <datalist id="kategorien">{categories.map(k=><option key={k} value={k}/>)}</datalist>
      <label>Vorfallsdatum<input type="date" className={field} name="occurred" required max={today} defaultValue={b?.occurred ?? today} /></label>
    </div>
    <label className="block">Sachverhalt<textarea spellCheck={false} name="facts" className={field} required rows={4} maxLength={4000} defaultValue={b?.facts} placeholder="Was wurde beobachtet? Nur notwendige Angaben festhalten." /></label>
    <label className="block">Wiedervorlage (optional)<input type="date" name="due" className={field} defaultValue={b?.due}/></label>
    <button className={primary} name="action" value={b ? "edit" : "create"}>{b ? "Änderungen speichern" : "Vertraulich erfassen"}</button>
  </form>;
  return <section id="akte" spellCheck={false} className="sce-premium-workspace mx-auto max-w-[1200px] scroll-mt-24 space-y-4 text-sm text-[color:var(--foreground)] [overflow-wrap:anywhere]">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="flex items-center gap-2 text-[color:var(--text-2)]"><LockKeyhole size={16}/>Nur für das jeweilige Fallteam</p>
      {selected ? <a className={secondary} href={path}><ArrowLeft size={16}/>Alle Fälle</a> :
        <button className={creating ? secondary : primary} onClick={()=>{setCreating(!creating);fail("")}} disabled={pending}>
          {!creating && <Plus size={17}/>}{creating ? "Abbrechen" : "Vorfall erfassen"}</button>}
    </div>
    {error && <div role="alert" className="rounded-xl bg-red-50 p-3 text-red-900">{error} <a className="underline" href={selected ? path+"?fall="+selected.id : path}>Neu laden</a></div>}
    {pending && <p role="status">Speichern …</p>}
    <noscript>Für Änderungen bitte JavaScript aktivieren. Die Akte bleibt schreibgeschützt.</noscript>
    <fieldset disabled={!ready||pending} className="min-w-0 space-y-4">
      {creating && <div className={panel+" mx-auto max-w-2xl"}><h2 className="text-lg font-semibold">Neuer Vorfall</h2>
        <p>Du hast zunächst allein Zugriff. Weitere Personen kannst du nach dem Speichern hinzufügen.</p>{fields}</div>}
      {selected && b && <div className="grid items-start gap-4 lg:grid-cols-[1.5fr_1fr]">
        <div className="min-w-0 space-y-4">
          <article className={panel}>
            <div className="flex flex-wrap items-center gap-3"><Status state={b.state}/>{b.sample && <strong>Testfall</strong>}{b.category} · {showDate(b.occurred)}</div>
            <h2 className="text-xl font-bold">{b.title}</h2>
            {b.urgent && openCase(b.state) && <strong className="text-[color:var(--sce-danger)]">Dringend</strong>}
            <p className="whitespace-pre-wrap leading-relaxed">{b.facts}</p>
            <p>Zuständig · <strong>{who(b.owner)}</strong>{b.due && " · Wiedervorlage "+showDate(b.due)}</p>
            {needsLead(b)&&<div className="rounded-xl bg-amber-50 p-3 text-amber-950">
              <strong>Fallleitung fehlt</strong>
              {b.creator===actor ? <>
                <p>Die bisherige Fallleitung ist nicht mehr berechtigt. Wähle eine neue Person oder übernimm selbst.</p>
                <button type="button" className={secondary+" mt-2"} onClick={()=>{
                  const editor=document.getElementById("fallteam");
                  if(!(editor instanceof HTMLDetailsElement))return;
                  editor.open=true;
                  editor.querySelector<HTMLSelectElement>('select[name="owner"]')?.focus({preventScroll:true});
                  editor.scrollIntoView({block:"start"});
                }}>Fallleitung wählen</button>
              </> : <p>Nur die erfassende Person kann die Fallleitung neu zuweisen.</p>}
            </div>}
            {editable && b.due && <details className="rounded-xl bg-[var(--surface-2)] px-3">
              <summary className={"cursor-pointer py-3 font-semibold "+(b.due<today?"text-[color:var(--sce-danger)]":"")}>
                {b.due<today?"Überfällig · ":b.due===today?"Heute · ":""}Wiedervorlage bearbeiten
              </summary>
              <form method="post" autoComplete="off" onSubmit={submit} className="space-y-3 pb-3">
                <label className="block">Ergebnis<textarea className={field} required spellCheck={false} name="reason" maxLength={1500} rows={2}/></label>
                <label className="block">Nächste Wiedervorlage (optional)
                  <input className={field} name="next" type="date" min={new Date(Date.parse(today)+86400000).toISOString().slice(0,10)}/>
                </label>
                <p>Ohne neuen Termin entfällt die Wiedervorlage. Offene Massnahmen bleiben bestehen.</p>
                <button className={secondary} name="action" value="followup">Wiedervorlage erledigen</button>
              </form>
            </details>}
            {manager && b.state === "new" && <form method="post" autoComplete="off" onSubmit={submit}><button className={primary} name="action" value="start">Bearbeitung beginnen</button></form>}
            {editable && <details>
              <summary className="cursor-pointer py-3 font-semibold">Priorität und Wiedervorlage</summary>
              <form method="post" autoComplete="off" className="space-y-3" onSubmit={submit}>
                <div className={grid}>
                  <label>Priorität<select name="priority" className={field} defaultValue={b.urgent?"urgent":"normal"}>
                    <option value="normal">Normal</option><option value="urgent">Dringend</option>
                  </select></label>
                  <label>Wiedervorlage<input className={field} type="date" name="due" defaultValue={b.due} min={b.occurred}/></label>
                </div>
                <label className="block">Grund der Einstufung<textarea spellCheck={false} name="reason" className={field} required maxLength={1500}/></label>
                <button className={secondary} name="action" value="triage">Einstufung speichern</button>
              </form></details>}
            {editable && <details><summary className="cursor-pointer py-3 font-semibold">Falldaten bearbeiten</summary>{fields}</details>}
          </article>
          <div id="massnahmen" tabIndex={-1} className={panel+" scroll-mt-24"}>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-semibold">Massnahmen</h3>
              {pendingMeasures>0&&filters.length>1&&<select aria-label="Massnahmen anzeigen" className={field+" max-w-60"}
                value={scope} onChange={e=>setScope(e.target.value)}>
                {filters
                  .map(([key,label,count])=><option key={key} value={key}>{label} · {count}</option>)}
              </select>}
            </div>
            {!b.measures.length && <p>Noch keine Massnahmen.</p>}
            {agenda.map(({measure:m,index:i,mine,review})=><div key={i}
              hidden={scope==="open"?m.done:scope==="done"?!m.done:scope==="mine"?!mine:scope==="review"?!review:false}>
              <form method="post" autoComplete="off" className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3" onSubmit={submit}>
              <input type="hidden" name="index" value={i}/>
              <div><strong>{m.title}</strong><p className={!m.done && m.due<today?"text-[color:var(--sce-danger)]":"text-[color:var(--text-2)]"}>{!m.done && (m.due<today?"Überfällig · ":m.due===today?"Heute · ":"")}{showDate(m.due)}</p>
                <p className="text-xs text-[color:var(--text-2)]">{m.responsible?who(m.responsible):"Fallleitung"}</p>
              </div>
              {!m.done&&m.changes&&<p className="w-full whitespace-pre-wrap rounded-lg bg-amber-50 text-amber-950 p-3"><strong>Bitte ergänzen · </strong>{m.changes}</p>}
              {!m.done&&m.feedback&&<div className="w-full min-w-0 space-y-1 rounded-xl bg-[var(--surface-2)] p-3">
                <strong>Rückmeldung · {who(m.feedback.author)}</strong>
                <p className="whitespace-pre-wrap">{m.feedback.result}</p>
                {!editable&&<p className="text-[color:var(--text-2)]">Bestätigung durch die Fallleitung ausstehend</p>}
              </div>}
              {!m.done&&openCase(b.state)&&!manager&&m.responsible===actor&&!m.feedback&&<>
                <label className="block w-full min-w-0">Ergebnis für die Fallleitung
                  <textarea className={field} name="result" rows={2} maxLength={1000} required spellCheck={false}/>
                </label>
                <button className={secondary} name="action" value="sendResult">Ergebnis melden</button>
              </>}
              {!m.done&&editable&&!m.feedback&&<label className="min-w-0 flex-1">Ergebnis (optional)
                <input className={field} name="result" maxLength={1000} spellCheck={false}/>
              </label>}
              {m.done ? <span className="text-[color:var(--sce-success)]">Erledigt</span> : editable && <button className={secondary} name="action" value="complete">{m.feedback?"Bestätigen und abschliessen":"Abschliessen"}</button>}
            </form>
            {!m.done&&editable&&m.feedback&&<details>
              <summary className="cursor-pointer py-3 font-semibold">Ergänzung anfordern</summary>
              <form method="post" autoComplete="off" onSubmit={submit} className="space-y-2">
                <input name="index" type="hidden" value={i}/>
                <label className="block">Was fehlt?<textarea className={field} name="reason" rows={2} maxLength={500} spellCheck={false} required/></label>
                <button className={secondary} name="action" value="reviseResult">Zur Ergänzung zurückgeben</button>
              </form>
            </details>}
            {!m.done&&editable&&<details>
              <summary className="cursor-pointer py-3 font-semibold text-[color:var(--text-2)]">{m.feedback?"Frist ändern":"Frist oder Zuständigkeit ändern"}</summary>
              <form method="post" autoComplete="off" onSubmit={submit} className="space-y-3">
                <input name="index" type="hidden" value={i}/>
                <label className="block">Neue Frist<input className={field} type="date" name="deadline" required min={b.occurred} defaultValue={m.due}/></label>
                <label className="block">Grund der Änderung<textarea className={field} spellCheck={false} name="reason" required maxLength={1500}/></label>
                <button className={secondary} name="action" value="reschedule">Neue Frist speichern</button>
              </form>
              {!m.feedback&&(responsibleOptions.length>1||m.responsible)&&<form method="post" autoComplete="off" onSubmit={submit} className="mt-4 space-y-3 border-t pt-3">
                <input name="index" type="hidden" value={i}/>
                <label className="block">Zuständigkeit<select className={field} name="responsible" defaultValue={m.responsible??""}>
                  <option value="">Fallleitung</option>{responsibleOptions}
                </select></label>
                <label className="block">Grund der Übergabe<input className={field} name="reason" spellCheck={false} required maxLength={500}/></label>
                <button className={secondary} name="action" value="delegate">Zuständigkeit speichern</button>
              </form>}
            </details>}</div>)}
            {editable && <form method="post" autoComplete="off" onSubmit={submit} className="space-y-3">
              <div className={grid}><label>Neue Massnahme<input className={field} name="measure" required maxLength={180}/></label>
                <label>Frist<input className={field} name="deadline" type="date" required min={b.occurred}/></label></div>
              {responsibleOptions.length>1&&<label className="block">Verantwortlich im Fallteam
                <select name="responsible" className={field} defaultValue="">
                  <option value="">Fallleitung</option>{responsibleOptions}
                </select>
                <small>Keine neuen Zugriffsrechte. Die Fallleitung bestätigt den Abschluss.</small>
              </label>}
              <button className={secondary} name="action" value="add">Massnahme hinzufügen</button>
            </form>}
          </div>
          <div className={panel}>
            <h3 className="font-semibold">Fallteam · {b.readers.length}</h3>
            <p>{b.readers.map(who).join(" · ")}</p>
            {!manager&&<p>Bei offenen Fällen kannst du Notizen ergänzen und Ergebnisse für eigene Massnahmen melden.</p>}
            {b.creator===actor && !openCase(b.state) && b.readers.length>1 &&
              <ClosedAccess body={b} who={who} submit={submit}/>}
            {/* Discard stale role selections if the directory changes between renders. */}
            {b.creator===actor && openCase(b.state) && <AccessEditor
              key={b.readers.map(id=>Number(names.has(id))).join("")}
              body={b} reviewers={reviewers} submit={submit}/>}
          </div>
          {manager && <div className={panel}>
            {pendingMeasures>0 && openCase(b.state) ? <p>Vor dem Abschluss noch {pendingMeasures} {pendingMeasures===1?"Massnahme":"Massnahmen"} erledigen.</p> :
            <details><summary className="cursor-pointer py-2 font-semibold">{openCase(b.state)?"Fall abschliessen":"Fall wiedereröffnen"}</summary>
              <form method="post" autoComplete="off" onSubmit={submit} className="space-y-3">
                <label className="block">Begründung<textarea className={field} spellCheck={false} name="reason" maxLength={1500} required/></label>
                {!openCase(b.state) && <label className="block">Wiedervorlage (optional)<input type="date" className={field} name="due"/></label>}
                <button className={primary} name="action" value={openCase(b.state)?"close":"reopen"}>{openCase(b.state)?"Abschluss bestätigen":"Wiedereröffnen"}</button>
              </form></details>}
            {b.state==="closed" && <form method="post" autoComplete="off" onSubmit={submit}><button className={secondary} name="action" value="archive">Archivieren</button></form>}
          </div>}
        </div>
        <aside className={panel}>
          <h3 className="text-base font-semibold">Verlauf</h3>
          {openCase(b.state) && <form method="post" autoComplete="off" onSubmit={submit} className="space-y-3">
            <label className="block">Aktennotiz<textarea className={field} spellCheck={false} name="reason" rows={3} required maxLength={1500}/></label>
            <button name="action" className={secondary} value="note">Notiz speichern</button>
          </form>}
          <History compare={manager?compare:undefined} key={selected.id} history={selected.history} who={who} zone={zone}/>
        </aside>
      </div>}
    </fieldset>
    {!selected && !creating && <div className="overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
      <div className="sce-premium-surface space-y-2 border-b border-[var(--border)] p-3 sm:p-4">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
          <label className="relative col-span-2 min-w-0 sm:col-span-1"><Search size={16} className="absolute top-[18px] left-3"/><input className={field+" pl-10"} type="search" autoComplete="off" value={q} aria-label="Fälle durchsuchen" placeholder="Titel oder Kategorie suchen" onChange={e=>{search(e.target.value);setPage(1)}}/></label>
          <select aria-label="Status" className={field} value={status} onChange={e=>{filter(e.target.value);if(["closed","archived","all"].includes(e.target.value))onlyUrgent(false);setPage(1)}}>
            <option value="open">Offene Fälle</option><option value="mine">Meine offenen Massnahmen</option><option value="results">Ergebnisse prüfen</option><option value="late">Überfällig</option><option value="today">Heute fällig</option><option value="week">Nächste 7 Tage</option>
            {rows.some(needsLead)&&<option value="unassigned">Ohne aktive Fallleitung</option>}
            {Object.entries(states).map(([s,label])=><option key={s} value={s}>{label}</option>)}<option value="all">Alle Fälle</option>
          </select>
          <button type="button" className={secondary+" sm:hidden"} aria-expanded={advanced}
            aria-controls="fallfilter" onClick={()=>showFilters(!advanced)}>
            Filter{extraFilters>0?" · "+extraFilters:""}<ChevronRight aria-hidden size={14} className={advanced?"rotate-90":""}/>
          </button>
          <div id="fallfilter" className={advanced?"contents":"hidden sm:contents"}>
          <select aria-label="Fallkategorie" className={field+" col-span-2 sm:col-span-1"} value={category} onChange={e=>{setCategory(e.target.value);setPage(1)}}>
            <option value="">Alle Kategorien</option>
            {availableCategories.map(value=><option key={value} value={value}>{value}</option>)}
          </select>
          <select aria-label="Zuständigkeit" className={field+" col-span-2 sm:col-span-1"} value={owner} onChange={e=>{setOwner(e.target.value);setPage(1)}}><option value="">Alle Zuständigen</option>{choices}</select>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <strong role="status" className="mr-auto">{visible.length} {visible.length===1?"Fall":"Fälle"}</strong>
          {(q||owner||category||urgent||status!=="open")&&<button type="button" className="min-h-11 underline"
            onClick={()=>{search("");filter("open");setOwner("");setCategory("");onlyUrgent(false);showFilters(false);setPage(1)}}>Filter löschen</button>}
          <label className="flex min-h-11 cursor-pointer items-center gap-2"><NativeSwitch checked={urgent} onChange={e=>{
            onlyUrgent(e.target.checked);
            if(e.target.checked&&["closed","archived","all"].includes(status))filter("open");
            setPage(1);
          }}/>Nur dringende Fälle</label>
        </div>
        <div role="group" aria-label="Schnellfilter" className="flex flex-wrap gap-2">
          {([
            ["mine","Für mich",match.filter(r=>openCase(r.state)&&!!r.mine).length],
            ["late","Überfällig",match.filter(late).length],
            ["today","Heute fällig",match.filter(r=>agendaDate(r,today)===today).length],
          ] as const).map(([key,label,count])=><button key={key} type="button" aria-pressed={status===key}
            className="min-h-11 rounded-xl border border-[var(--border)] px-2.5 font-medium aria-pressed:border-[var(--sce-primary)] aria-pressed:bg-orange-50 aria-pressed:text-amber-950"
            onClick={()=>{filter(status===key?"open":key);setPage(1)}}>{label} · {count}</button>)}
        </div>
      </div>
      <div aria-hidden="true" className="hidden sm:grid grid-cols-2 sm:grid-cols-[2fr_1fr_1fr] gap-2 border-b border-[var(--border)] bg-[var(--surface-2)] px-4 py-2 text-xs font-semibold text-[color:var(--text-2)]">
        <span>Fall & Kategorie</span><span>Status & Fallleitung</span><span>Frist & Massnahmen</span>
      </div>
      {!visible.length && <p className="p-6">{rows.length?"Keine passenden Fälle. Prüfe Status und Suchbegriff.":"Noch keine Fallakten für dich."}</p>}
      {visible.slice((currentPage-1)*25,currentPage*25).map(r=>{
        const href=path+"?fall="+encodeURIComponent(r.id);
        const task=r.awaiting&&(status==="results"||!r.mine)?"review":r.mine?"mine":null;
        const timing=deadlines(r);
        const taskLink=href+(task?"&massnahmen="+task:"")+"#massnahmen";
        return <div key={r.id}
          className="border-b border-[var(--border)] px-4 py-2.5 sm:py-3"
          style={late(r)?{boxShadow:"inset 3px 0 var(--sce-danger)"}:undefined}>
          <div className="grid items-start gap-x-2 gap-y-1.5 grid-cols-2 sm:grid-cols-[2fr_1fr_1fr]">
            <div className="col-span-2 sm:col-span-1">
              <a href={href+"#akte"} className="inline-flex min-h-11 items-center font-semibold hover:underline">{r.title}</a>
              <p className="text-[color:var(--text-2)]">{r.sample&&"Testfall · "}{r.category} · {showDate(r.occurred)}</p>
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-1.5"><Status state={r.state}/>
                {r.urgent&&openCase(r.state)&&<strong className="text-[color:var(--sce-danger)]">Dringend</strong>}</div>
              {needsLead(r)?<p className="mt-1 font-semibold text-[color:var(--sce-warning)]">Fallleitung fehlt</p>:<p className="mt-1">{who(r.owner)}</p>}
            </div>
            <div className="text-[color:var(--text-2)]">{timing}
              {r.pending>0&&<p>{r.pending} {r.pending===1?"Massnahme":"Massnahmen"} offen</p>}
              {task&&<a href={taskLink} className="inline-flex min-h-11 items-center font-semibold text-[color:var(--sce-primary)] underline"
                aria-label={(task==="review"?"Ergebnisse prüfen":"Meine Massnahmen")+" · "+r.title}>
                {task==="review"?"Ergebnisse prüfen · "+r.awaiting:"Für mich · "+r.mine}</a>}
            </div>
          </div>
        </div>;
      })}
      {lastPage>1&&<div className="flex items-center justify-between p-3">
        <button type="button" className={secondary} disabled={currentPage===1} onClick={()=>setPage(currentPage-1)}>Zurück</button>
        <span aria-live="polite">{currentPage} / {lastPage}</span>
        <button type="button" className={secondary} disabled={currentPage===lastPage} onClick={()=>setPage(currentPage+1)}>Weiter</button>
      </div>}
    </div>}
    {!selected&&!creating&&configure&&<details className="px-1 text-[color:var(--text-2)]">
      <summary className="cursor-pointer py-3 font-semibold">Kategorievorschläge verwalten</summary>
      <form method="post" autoComplete="off" className="max-w-xl space-y-3" onSubmit={e=>{
        e.preventDefault();if(pending)return;
        const data=new FormData(e.currentTarget);
        fail("");start(async()=>{const message=await configure(data);if(message){fail(message);document.getElementById("akte")?.scrollIntoView()}});
      }}>
        <p>Diese Vorschläge gelten für den ganzen Verein. Keine Personen oder Falldetails eintragen. Bestehende Akten bleiben unverändert.</p>
        <label className="block">Eine Kategorie pro Zeile<textarea className={field} rows={5} name="categories" disabled={!ready||pending} required maxLength={1800} defaultValue={categories.join("\n")}/></label>
        <button className={secondary} disabled={!ready||pending}>Vorschläge speichern</button>
      </form>
    </details>}
  </section>;
}
