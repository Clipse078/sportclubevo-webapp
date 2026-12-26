"use client";
import { NativeSwitch } from "@/components/ui/SwitchToggle";
import {reviewerLabels} from "../reviewer-labels";
import {useMemo,useState} from "react";
import {assignmentLimit} from "./templates";

type Target={id:string;firstName:string;lastName:string};

const control="block min-h-11 w-full min-w-0 rounded-xl border bg-[var(--surface)] px-3 text-base";
export function TemplateTargets({people,user}:{people:Target[];user:string}){
  const [batch,enable]=useState(false);
  const [selected,select]=useState<string[]>([]);
  const [query,search]=useState("");
  const accounts=useMemo(()=>reviewerLabels(people.map(p=>({
    id:p.id,name:[p.firstName,p.lastName].join(" ")
  }))),[people]);
  const options=accounts.filter(p=>p.id!==user);
  const term=query.trim().toLocaleLowerCase("de");
  const shown=options.filter(p=>p.name.toLocaleLowerCase("de").includes(term));
  const targets=new Set(selected);
  const hidden=selected.length-shown.filter(p=>targets.has(p.id)).length;
  return <div className="min-w-0 space-y-3">
    {options.length>1&&<label className="flex min-h-11 items-center gap-2">
      <NativeSwitch checked={batch} onChange={e=>{enable(e.target.checked);select([]);search("")}}/>
      Mehrere Personen auswählen
    </label>}
    {batch?<>
      <input type="hidden" name="batch" value="yes"/>
      {selected.map(id=><input key={id} type="hidden" name="owner" value={id}/>)}
      <p>Jede Person erhält einen eigenen privaten Entwurf. Du prüfst die eingereichten Antworten. Kein Versand.</p>
      {options.length>6&&<input type="search" className={control} value={query} maxLength={80}
        placeholder="Name suchen" aria-label="Zuständige suchen" autoComplete="off"
        onChange={e=>search(e.target.value)} onKeyDown={e=>{if(e.key==="Enter")e.preventDefault()}}/>}
      <div className="max-h-60 overflow-y-auto">
        {!shown.length&&<p>Keine Treffer.</p>}
        {shown.map(p=><label key={p.id} className="flex min-h-11 items-center gap-2 border-b [overflow-wrap:anywhere]">
          <NativeSwitch checked={targets.has(p.id)} disabled={!targets.has(p.id)&&selected.length>=assignmentLimit}
            onChange={e=>select(e.target.checked?[...selected,p.id]:selected.filter(id=>id!==p.id))}/>
          {p.name}
        </label>)}
      </div>
      <p role="status">{selected.length} von maximal {assignmentLimit} ausgewählt{hidden>0&&" · "+hidden+" ausserhalb der Suche"}</p>
      {query&&<button className="min-h-11 underline" type="button" onClick={()=>search("")}>Alle anzeigen</button>}
    </>:<label className="block min-w-0">Ausfüllen durch
      <select className={control+" mt-1"} name="owner" defaultValue={user} required>
        {accounts.map(p=><option key={p.id} value={p.id}>{p.id===user?"Mich selbst":p.name}</option>)}
      </select>
    </label>}
    <button className="fca-button-primary min-h-11" disabled={batch&&!selected.length}>
      {batch?"Formular zuweisen · "+selected.length:"Formular zuweisen"}
    </button>
  </div>;
}
