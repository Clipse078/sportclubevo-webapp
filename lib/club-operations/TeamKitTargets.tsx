"use client";
import {useState} from "react";
import {OperationForm,type OperationAction} from "./OperationForm";
import type {TeamKitRow} from "./team-kit";
const field="min-h-11 min-w-0 w-full rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3";
export function TeamKitTargets({rows,save}:{rows:TeamKitRow[]|null;save:OperationAction}){
  const [id,setId]=useState("");
  if(!rows)return <section id="kit-targets" role="alert" className="rounded-xl border p-4">Kit-Ziele nicht verfügbar. Bestand oder Saison prüfen.</section>;
  const selected=rows.find(r=>r.id===id),configured=rows.filter(r=>r.configured);
  return <section id="kit-targets" aria-label="Team-Kit-Ziele" className="min-w-0 space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 scroll-mt-24">
    <div><h2 className="text-lg font-semibold">Team-Kit-Ziele</h2><p className="text-sm text-[var(--text-2)]">Mindest- und Sollmengen für die ausgewählte Saison; keine automatische Buchung.</p></div>
    {configured.length===0?<p>Noch keine Kit-Ziele.</p>:<div className="grid gap-2 sm:grid-cols-2">{configured.map(r=><article key={r.id} className="min-w-0 rounded-xl border p-3">
      <div className="flex flex-wrap justify-between gap-2"><strong>{r.title}</strong><span data-sce-status-tone={r.assigned<r.minimum?"danger":r.shortage?"waiting":"success"} className="rounded-full px-2 py-1 text-xs">{r.shortage?r.shortage+" fehlen":"Soll erfüllt"}</span></div>
      <dl className="grid grid-cols-2 gap-2 py-2 text-sm"><div><dt>Ausgegeben</dt><dd className="font-bold">{r.assigned}</dd></div><div><dt>Im Lager frei</dt><dd>{r.free}</dd></div><div><dt>Minimum</dt><dd>{r.minimum}</dd></div><div><dt>Soll</dt><dd>{r.target}</dd></div></dl>
      <button type="button" className="fca-button-secondary min-h-11" onClick={()=>setId(r.id)}>Ziel bearbeiten</button>
    </article>)}</div>}
    <label className="grid gap-1">Kit-Artikel<select className={field} value={id} onChange={e=>setId(e.target.value)}><option value="">Artikel auswählen</option>{rows.map(r=><option key={r.id} value={r.id}>{r.title}</option>)}</select></label>
    {selected&&<OperationForm key={selected.id+":"+selected.revision} action={save} className="grid gap-3 sm:grid-cols-2">
      <input type="hidden" name="article" value={selected.id}/><input type="hidden" name="revision" value={selected.revision}/>
      <label className="grid gap-1">Kit-Minimum<input className={field} name="minimum" type="number" min={0} max={9999999} defaultValue={selected.minimum} required/></label>
      <label className="grid gap-1">Kit-Soll<input className={field} name="target" type="number" min={1} max={9999999} defaultValue={selected.target||1} required/></label>
      <button className="fca-button-primary min-h-11" name="operation" value="save">Kit-Ziel speichern</button>
      {selected.configured&&<button className="fca-button-secondary min-h-11" name="operation" value="remove" formNoValidate>Ziel entfernen</button>}
    </OperationForm>}
  </section>;
}
