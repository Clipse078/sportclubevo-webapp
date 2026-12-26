"use client";
import {useId,useState,useTransition,useRef,useEffect} from "react";
import type {LogResult} from "./consent-review";
import {CONSENT_CATEGORIES,CONSENT_CATEGORY_LABELS} from "../consent/categories";
import {PersonPicker} from "./PersonPicker";

type Props={
  lookup:(term:string)=>Promise<{id:string;name:string}[]>;
  review:(value:string,purpose:string,before?:number)=>Promise<LogResult>;
};

export function ConsentHistory(props:Props){
  const [open,setOpen]=useState(false);
  return <details className="rounded-2xl border border-[var(--border)] p-4" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="min-h-11 cursor-pointer py-3 font-semibold">Einwilligungen und Widerrufe</summary>
    {open&&<ConsentLookup {...props}/>}
  </details>;
}

// Closing the panel drops the selected person and the historical response.
// An in-flight lookup can only update its original mounted instance.
function ConsentLookup({lookup,review}:Props){
  const formId=useId();
  const [result,show]=useState<LogResult>(null);
  const heading=useRef<HTMLHeadingElement>(null);
  useEffect(()=>{
    if(!result||!heading.current)return;
    heading.current.focus({preventScroll:true});
    heading.current.scrollIntoView({block:"nearest"});
  },[result]);
  const [failed,fail]=useState(false);
  const [pending,start]=useTransition();
  const clear=()=>{show(null);fail(false)};
  return <>
    <p className="my-3">Historische Nachweise für eine Person. Vor einer Veröffentlichung ist die aktuelle Berechtigung gesondert zu prüfen.</p>
    <form id={formId} autoComplete="off" onSubmit={e=>{
      e.preventDefault();
      const data=new FormData(e.currentTarget,(e.nativeEvent as SubmitEvent).submitter);
      const before=Number(data.get("before")??0);
      const value=data.get("holder");
      const purpose=String(data.get("purpose")??"");
      clear();
      if(typeof value!=="string"||!value){fail(true);return}
      start(async()=>{
        try{const history=await review(value,purpose,before);show(history);fail(!history)}
        catch{fail(true)}
      });
    }}>
      <fieldset disabled={pending} className="min-w-0 space-y-3">
        <div onClick={clear} onChange={clear}><PersonPicker lookup={lookup}/></div>
        <label className="block min-w-0">Zweck
          <select name="purpose" onChange={clear} className="mt-1 block min-h-11 w-full min-w-0 rounded-xl border bg-[var(--surface)] px-3">
            <option value="">Alle Zwecke</option>
            {CONSENT_CATEGORIES.map(key=><option key={key} value={key}>{CONSENT_CATEGORY_LABELS[key]}</option>)}
          </select>
        </label>
        <button className="fca-button-secondary min-h-11">{pending?"Wird geprüft …":"Verlauf prüfen"}</button>
      </fieldset>
    </form>
    <div className="mt-3 space-y-2">
      {failed&&<p role="alert">Bitte eine berechtigte Person auswählen oder den Zugriff prüfen.</p>}
      {result&&<>
        {result.hold&&<p role="status" className="rounded-xl bg-amber-50 p-3 text-amber-950">
          Vertretungsbefugnis offen. Vor der Verwendung den Nachweis prüfen.
        </p>}
        <h3 ref={heading} tabIndex={-1} className="scroll-mt-24 font-semibold [overflow-wrap:anywhere]">{result.name} · {result.latest?"Ältere Einträge":result.limited?"Letzte 50 Einträge":result.entries.length+" Einträge"}</h3>
        {result.latest&&<div className="rounded-xl border p-3">
          <strong>Neueste Entscheidung · {result.latest.decision} · Nr. {result.latest.sequence}</strong>
          <button className="block min-h-11 text-left underline" form={formId} type="submit">Zurück zu den neuesten Einträgen</button>
        </div>}
        {result.limited&&!result.nextBefore&&<p>Für ältere Einträge einen einzelnen Zweck auswählen.</p>}
        {!result.entries.length&&<p>Keine dokumentierte Entscheidung.</p>}
        {result.entries.map((entry,i)=><div key={i} className="grid gap-1 border-t border-[var(--border)] py-3 sm:grid-cols-[2fr_1fr_1fr]">
          <div>{entry.category}<p className="text-xs text-[color:var(--text-2)]">{entry.time} · Nr. {entry.sequence}</p></div>
          <strong className={entry.decision==="Widerrufen"?"text-[color:var(--sce-warning)]":""}>{entry.decision}</strong><span>{entry.source}</span>
        </div>)}
        {result.nextBefore!==undefined&&<button type="submit" form={formId} name="before" value={result.nextBefore}
          className="fca-button-secondary min-h-11">Ältere Einträge anzeigen</button>}
      </>}
    </div>
  </>;
}
