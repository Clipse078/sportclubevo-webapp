"use client";
import {useId,useState,useTransition,useRef,useEffect} from "react";
import { historicalConsentTone } from "@/lib/design-system/club-workflow-status";
import type {LogResult} from "./consent-review";
import {CONSENT_CATEGORIES,CONSENT_CATEGORY_LABELS} from "../consent/categories";
import {PersonPicker} from "./PersonPicker";

type Props={
  lookup:(term:string)=>Promise<{id:string;name:string}[]>;
  review:(value:string,purpose:string,before?:number)=>Promise<LogResult>;
};

export function ConsentHistory(props:Props){
  const [open,setOpen]=useState(false);
  return <details className="min-w-0 grow rounded-xl border border-[var(--border)] open:basis-full open:px-4 open:pb-4 sm:grow-0" onToggle={e=>setOpen(e.currentTarget.open)}>
    <summary className="min-h-11 cursor-pointer px-2 py-3 font-semibold sm:px-3">Einwilligungen<span className="sr-only sm:not-sr-only"> und Widerrufe</span></summary>
    {open&&<ConsentLookup {...props}/>}
  </details>;
}

// Closing the panel drops the selected person and the historical response.
// An in-flight lookup can only update its original mounted instance.
function ConsentLookup({lookup,review}:Props){
  const formId=useId();
  const [result,show]=useState<LogResult>(null);
  const selector=useRef<HTMLSelectElement>(null);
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
    <form method="post" id={formId} autoComplete="off" onSubmit={e=>{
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
          <select ref={selector} name="purpose" onChange={clear} className="mt-1 block min-h-11 w-full min-w-0 rounded-xl border bg-[var(--surface)] px-3">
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
        {result.hold&&<div role="status" data-sce-status-tone="waiting" className="rounded-xl p-3">
          Vertretungsbefugnis offen. Vor der Verwendung den Nachweis prüfen.
        </div>}
        <h3 ref={heading} tabIndex={-1} className="scroll-mt-24 font-semibold [overflow-wrap:anywhere]">{result.name} · {result.latest?"Ältere Einträge":result.limited?"Letzte 50 Einträge":result.entries.length+" Einträge"}</h3>
        {result.byPurpose?.length ? <section aria-label="Letzte Entscheidung je Zweck" className="space-y-2">
          <h4 className="font-semibold">Letzte Entscheidung je Zweck</h4>
          <div className="grid min-w-0 gap-2 md:grid-cols-2 xl:grid-cols-3">
            {result.byPurpose.map(row=><button key={row.purpose} type="button" disabled={pending}
              className="min-h-11 min-w-0 rounded-xl border border-[var(--border)] p-3 text-left [overflow-wrap:anywhere] hover:bg-[var(--surface-2)] focus-visible:outline-2"
              onClick={()=>{
                const select=selector.current;
                if(!select?.form)return;
                select.value=row.purpose;
                select.form.requestSubmit();
              }}>
              <span className="block">{CONSENT_CATEGORY_LABELS[row.purpose]}</span>
              <span data-sce-status-tone={historicalConsentTone(row.decision)} className="inline-block rounded-full px-2 py-1 text-xs font-semibold">{row.decision}</span>
              <span className="text-xs text-[color:var(--text-2)]"> · Nr. {row.sequence} · Verlauf →</span>
            </button>)}
          </div>
          <h4 className="pt-2 font-semibold">Verlauf</h4>
        </section> : null}
        {result.latest&&<div className="rounded-xl border p-3">
          <strong>Neueste Entscheidung · <span data-sce-status-tone={historicalConsentTone(result.latest.decision)} className="inline-block rounded-full px-2 py-1 text-xs">{result.latest.decision}</span> · Nr. {result.latest.sequence}</strong>
          <button className="block min-h-11 text-left underline" form={formId} type="submit">Zurück zu den neuesten Einträgen</button>
        </div>}
        {result.limited&&!result.nextBefore&&<p>Für ältere Einträge einen einzelnen Zweck auswählen.</p>}
        {!result.entries.length&&<p>Keine dokumentierte Entscheidung.</p>}
        {result.entries.map((entry,i)=><div key={i} className="grid gap-1 border-t border-[var(--border)] py-3 sm:grid-cols-[2fr_1fr_1fr]">
          <div>{entry.category}<p className="text-xs text-[color:var(--text-2)]">{entry.time} · Nr. {entry.sequence}</p></div>
          <span data-sce-status-tone={historicalConsentTone(entry.decision)} className="w-fit rounded-full px-2 py-1 text-xs font-semibold">{entry.decision}</span><span>{entry.source}</span>
        </div>)}
        {result.nextBefore!==undefined&&<button type="submit" form={formId} name="before" value={result.nextBefore}
          className="fca-button-secondary min-h-11">Ältere Einträge anzeigen</button>}
      </>}
    </div>
  </>;
}
