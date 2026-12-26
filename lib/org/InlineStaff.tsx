"use client";

import { useEffect,useState,useTransition,type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { PERSON_FUNCTION_OPTIONS,PERSON_FUNCTIONS,getPersonFunctionLabel } from "@/lib/people/functions";
import { searchStaff,saveStaff,setStaffStatus,unitStaff } from "./staff-actions";

type Scope={tenantId:string;actor:string;unitId:string};
type Entry=NonNullable<Awaited<ReturnType<typeof unitStaff>>>[number];
type Option={id:string;name:string};
const field="mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base";
const button="fca-button-secondary min-h-11";
function FunctionField({entry}:{entry?:Entry}){
  const custom=entry?.key.startsWith("ANDERE:");
  const [key,choose]=useState(custom?PERSON_FUNCTIONS.OTHER:entry?.key??"");
  return <>
    <label className="block">Funktion
      <select className={field} required value={key} onChange={e=>choose(e.target.value)} name="function">
        <option value="">Funktion wählen</option>
        {PERSON_FUNCTION_OPTIONS.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </label>
    {key===PERSON_FUNCTIONS.OTHER&&<label className="block">Bezeichnung
      <input required maxLength={80} name="custom" className={field} defaultValue={custom?getPersonFunctionLabel(entry?.key):""}/>
    </label>}
  </>;
}

export default function InlineStaff(scope:Scope){
  return <StaffPanel key={JSON.stringify([scope.tenantId,scope.actor,scope.unitId])} {...scope}/>;
}

function StaffPanel({tenantId,actor,unitId}:Scope){
  const [ended,showEnded]=useState(false);
  const router=useRouter();
  const [entries,setEntries]=useState<Entry[]|null>(null);
  const [term,search]=useState("");
  const [options,suggest]=useState<Option[]|null>(null);
  const [selection,pick]=useState<Option|null>(null);
  const [editing,edit]=useState<Entry|null>(null);
  const [busy,start]=useTransition();
  const [notice,notify]=useState("");
  const [revision,reload]=useState(0);
  useEffect(()=>{
    let ignore=false;
    unitStaff({tenantId,actor,unitId},ended).then(rows=>{
      if(!ignore){setEntries(rows);if(!rows)notify("Kein Zugriff. Bitte neu laden.")}
    }).catch(()=>{if(!ignore)notify("Funktionen konnten nicht geladen werden.")});
    return ()=>{ignore=true};
  },[tenantId,actor,unitId,revision,ended]);
  useEffect(()=>{
    if(selection||editing||term.trim().length<2)return;
    let ignore=false;
    const timer=setTimeout(()=>{
      searchStaff({tenantId,actor,unitId},term).then(rows=>{if(!ignore)suggest(rows)})
        .catch(()=>{if(!ignore){suggest([]);notify("Suche fehlgeschlagen. Bitte erneut versuchen.")}});
    },300);
    return ()=>{ignore=true;clearTimeout(timer)};
  },[tenantId,actor,unitId,term,selection,editing]);
  function reset(){
    pick(null);edit(null);search("");suggest(null);notify("");
  }
  function switchView(value:boolean){
    reset();setEntries(null);showEnded(value);
  }
  function toggleStatus(entry:Entry){
    if(busy)return;
    start(async()=>{
      try{
        const error=await setStaffStatus({tenantId,actor,unitId},entry.id,entry.version,ended?"restore":"end");
        if(error){notify(error);return}
        reset();setEntries(null);reload(n=>n+1);
        notify(ended?"Funktion wiederhergestellt.":"Funktion beendet.");
        router.refresh();
      }catch{notify("Bitte aktuellen Stand neu laden.")}
    });
  }
  function submit(e:FormEvent<HTMLFormElement>){
    e.preventDefault();
    if(busy)return;
    const data=new FormData(e.currentTarget);
    start(async()=>{
      try{
        const error=await saveStaff({tenantId,actor,unitId},data);
        if(error){notify(error);return}
        reset();notify("Funktion gespeichert.");setEntries(null);reload(n=>n+1);router.refresh();
      }catch{notify("Bitte aktuellen Stand neu laden.")}
    });
  }
  return <section className="min-w-0 space-y-3 [overflow-wrap:anywhere]">
    <h3 className="font-semibold">Personen & Funktionen</h3>
    <p className="text-[color:var(--text-2)]">Für diese Einheit, ohne Saison oder Team. Zugriffsrechte bleiben unverändert.</p>
    {!selection&&!editing&&<button className={button} type="button" disabled={busy} onClick={()=>switchView(!ended)}>
      {ended?"Aktive Funktionen":"Beendete Funktionen"}
    </button>}
    {notice&&<p role="status" className="rounded-xl bg-[var(--surface-2)] p-3">{notice}</p>}
    {!entries?!notice&&<p role="status">Laden …</p>:editing||selection?
      <form method="post" autoComplete="off" key={editing?.id??selection?.id} className="min-w-0 space-y-3" onSubmit={submit}>
        <strong>{editing?.name??selection?.name}</strong>
        {editing?<><input type="hidden" name="assignment" value={editing.id}/><input type="hidden" name="version" value={editing.version}/></>:
          <input type="hidden" name="person" value={selection?.id}/>}
        <FunctionField entry={editing??undefined}/>
        <div className="flex flex-wrap gap-2">
          <button className="fca-button-primary min-h-11" disabled={busy}>{busy?"Speichern …":"Funktion speichern"}</button>
          <button className={button} type="button" disabled={busy} onClick={reset}>Abbrechen</button>
        </div>
      </form>:<>
      {!ended&&<>
      <label className="block">Person hinzufügen
        <input type="search" className={field} autoComplete="off" maxLength={60} disabled={busy} placeholder="Mindestens zwei Zeichen"
          value={term} onChange={e=>{search(e.target.value);suggest(null);notify("")}}/>
      </label>
      {!notice&&term.trim().length>=2&&<div aria-live="polite">
        {!options?"Suche …":!options.length?"Keine Treffer":options.map(r=><button type="button"
          className="block min-h-11 w-full border-b px-1 text-left hover:bg-[var(--surface-2)]" key={r.id} disabled={busy}
          onClick={()=>pick(r)}>{r.name}</button>)}
      </div>}
      </>}
      <h4 className="font-semibold">{ended?"Beendet":"Zugewiesen"} · {entries.length}</h4>
      {entries.map(r=><div className="flex flex-wrap items-center justify-between gap-2 border-t py-2" key={r.id}>
        <div><strong>{r.name}</strong><p>{getPersonFunctionLabel(r.key)}</p></div>
        {!ended&&<button className={button} type="button" disabled={busy} aria-label={r.name+" · "+getPersonFunctionLabel(r.key)+" ändern"} onClick={()=>{reset();edit(r)}}>Ändern</button>}
        <details className="min-w-0">
          <summary className="min-h-11 cursor-pointer py-3 font-semibold" aria-label={r.name+" · "+getPersonFunctionLabel(r.key)+(ended?" wiederherstellen":" beenden")}>{ended?"Wiederherstellen":"Beenden"}</summary>
          <p className="mb-2"><strong>{r.name} · {getPersonFunctionLabel(r.key)}</strong><br/>Nur diese Funktion in dieser Einheit ändern. Mitgliedschaft und Zugriffsrechte bleiben unverändert.</p>
          <button type="button" disabled={busy} className={button} onClick={()=>toggleStatus(r)}>
            {ended?"Funktion wiederherstellen":"Funktion beenden"}
          </button>
        </details>
      </div>)}
    </>}
  </section>;
}
