"use client";
import { NativeSwitch } from "@/components/ui/SwitchToggle";
import { OperationForm, type OperationAction } from "./OperationForm";
import { useRef, useState } from "react";
import { definition, templateChanges, types, type Question, type Definition, type TemplateEvent } from "./templates";

const input="mt-1 block w-full min-w-0 min-h-11 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base";
const button="fca-button-secondary min-h-11";
const blank=():Question=>({label:"",type:"text",options:[],required:false});

export function TemplateHistory({version,load}:{version:number;load:(through:number)=>Promise<TemplateEvent[]>}){
  const [open,toggle]=useState(false);
  const [events,show]=useState<TemplateEvent[]>([]);
  const [busy,wait]=useState(false);
  const [failed,fail]=useState(false);
  const next=(events.at(-1)?.version??version+1)-1;
  async function more(){
    wait(true);fail(false);
    try{
      const result=await load(next);
      if(!result.length)throw Error();
      show([...events,...result]);
    }catch{fail(true)}
    finally{wait(false)}
  }
  return <div className="mb-3">
    <button type="button" aria-expanded={open} className="min-h-11 font-semibold" onClick={()=>{
      if(!open&&!busy&&!events.length)void more();
      toggle(!open);
    }}>{open?"Versionsverlauf ausblenden":"Versionsverlauf anzeigen"}</button>
    {open&&<div aria-busy={busy}>
      <ol>{events.map(e=><li key={e.version} className="border-t border-[var(--border)] py-3">
        <strong>Version {e.version}</strong> · {e.author}
        <time className="block text-xs tabular-nums text-[color:var(--text-2)]" dateTime={e.iso}>{e.when}</time>
        <ul className="mt-1 list-inside list-disc">{e.changes.map(label=><li key={label}>{label}</li>)}</ul>
      </li>)}</ol>
      {busy?<p role="status">Verlauf wird geladen …</p>:failed?<p role="alert">Verlauf nicht verfügbar. Bitte neu laden.</p>:
        next>0&&<button className={button} type="button" onClick={more}>Ältere Versionen anzeigen</button>}
    </div>}
  </div>;
}

export function Questions({fields,values=[]}:{fields:Question[];values?:string[]}) {
  return <div className="space-y-4">{fields.map((f,i)=>{
    const common={name:"answer"+i,required:f.required};
    const label=f.label+(f.required?" *":"");
    return <label key={i} className="block min-w-0 break-words">
      {f.type==="check"?<span className="flex min-h-11 items-center gap-3">
        <NativeSwitch {...common} value="yes" defaultChecked={values[i]==="yes"}/>{label}</span>:<>
        {label}
        {f.type==="choice"?<select className={input} {...common} defaultValue={values[i]??""}>
          <option value="">Auswählen</option>{f.options.map(v=><option key={v} value={v}>{v}</option>)}</select>:
          <input type={f.type} {...common} className={input} defaultValue={values[i]} step={f.type==="number"?"any":undefined} maxLength={800}/>}
      </>}
    </label>
  })}</div>;
}
export function TemplateEditor({initial,save}:{initial?:Definition;save:OperationAction}) {
  const [fields,set]=useState(initial?.fields??[blank()]);
  const [title,name]=useState(initial?.title??"");
  const [instructions,describe]=useState(initial?.instructions??"");
  const [preview,show]=useState<Definition|null>(null);
  const changes=initial&&preview?templateChanges(initial,preview):[];
  const [problem,warn]=useState("");
  const heading=useRef<HTMLHeadingElement>(null);
  const previewButton=useRef<HTMLButtonElement>(null);
  const alert=useRef<HTMLParagraphElement>(null);
  const editor=useRef<HTMLDivElement>(null);
  function validate(form:HTMLFormElement){
    try{
      const result=definition(new FormData(form));
      warn("");
      return result;
    }catch(error){
      warn(error instanceof Error?error.message:"Eingaben prüfen.");
      requestAnimationFrame(()=>alert.current?.focus());
      return null;
    }
  }
  function change(i:number,patch:Partial<Question>){set(fields.map((f,j)=>j===i?{...f,...patch}:f))}
  function move(i:number,to:number){
    if(to<0||to>=fields.length)return;
    const next=fields.slice();
    next.splice(to,0,...next.splice(i,1));
    set(next);
    warn("");
    requestAnimationFrame(()=>editor.current?.querySelector<HTMLInputElement>(`[name="label${to}"]`)?.focus());
  }
  return <div className="my-4 min-w-0 space-y-4" ref={editor}>
    {preview&&<div className="min-w-0 space-y-3 break-words rounded-xl bg-[var(--surface-2)] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>Vorschau · Eingaben werden nicht gespeichert</strong>
        <button type="button" className={button} onClick={()=>{
          show(null);
          requestAnimationFrame(()=>previewButton.current?.focus());
        }}>Weiter bearbeiten</button>
      </div>
      <h3 ref={heading} tabIndex={-1} className="text-lg font-semibold">{preview.title}</h3>
      {initial&&<div className="space-y-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-3 text-sm">
        {changes.length?<><strong>Änderungen zur aktuellen Version</strong>
          <ul>{changes.map(change=><li key={change}>{change}</li>)}</ul>
          <p>Bestehende Zuweisungen bleiben unverändert.</p>
        </>:<p>Keine Änderungen zur aktuellen Version.</p>}
      </div>}
      <p className="whitespace-pre-wrap">{preview.instructions}</p>
      <Questions fields={preview.fields}/>
    </div>}
    <div hidden={!!preview} onChange={()=>warn("")} onSubmitCapture={event=>{
      if(event.target instanceof HTMLFormElement && !validate(event.target)){
        event.preventDefault();
        event.stopPropagation();
      }
    }}>
    <OperationForm action={save} className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <strong>{initial?"Neue Version":"Neue Vorlage"}</strong>
        <button type="button" className={button} ref={previewButton} onClick={event=>{
          const form=event.currentTarget.form;
          if(!form)return;
          const result=validate(form);
          if(result){
            show(result);
            requestAnimationFrame(()=>heading.current?.focus());
          }
        }}>Vorschau</button>
      </div>
      {problem&&<p role="alert" ref={alert} tabIndex={-1} className="rounded-xl bg-amber-50 p-3 text-amber-950">{problem}</p>}
      <label className="block">Titel<input className={input} name="title" value={title} onChange={e=>name(e.target.value)} required maxLength={100}/></label>
      <label className="block">Hinweise<textarea className={input} name="instructions" value={instructions} onChange={e=>describe(e.target.value)} required maxLength={1500}/></label>
      {fields.map((f,i)=><fieldset key={i} className="grid min-w-0 items-end gap-3 border-t pt-3 sm:grid-cols-2">
        <label>Feld {i+1}<input className={input} required maxLength={120} value={f.label} name={"label"+i} onChange={e=>change(i,{label:e.target.value})}/></label>
        <label>Typ<select className={input} name={"type"+i} value={f.type} onChange={e=>change(i,{type:e.target.value as Question["type"]})}>
          {Object.entries(types).map(([key,label])=><option value={key} key={key}>{label}</option>)}
        </select></label>
        {f.type==="choice"&&<label className="sm:col-span-2">Optionen mit | trennen<input className={input} required maxLength={500} name={"options"+i} value={f.options.join("|")} onChange={e=>change(i,{options:e.target.value.split("|")})}/></label>}
        <label className="flex min-h-11 items-center gap-2"><NativeSwitch name={"required"+i} checked={f.required} onChange={e=>change(i,{required:e.target.checked})}/>Pflichtfeld</label>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          {fields.length>1&&<>
            <button type="button" className={button} aria-label={`Feld ${i+1} nach oben`} disabled={!i} onClick={()=>move(i,i-1)}>↑</button>
            <button type="button" className={button} aria-label={`Feld ${i+1} nach unten`} disabled={i===fields.length-1} onClick={()=>move(i,i+1)}>↓</button>
            <button type="button" className={button} aria-label={`Feld ${i+1} entfernen`} onClick={()=>{warn("");set(fields.filter((_,j)=>j!==i))}}>Feld entfernen</button>
          </>}
        </div>
      </fieldset>)}
      <div className="flex flex-wrap gap-3">
        <button type="button" className={button} disabled={fields.length>=20} onClick={()=>{warn("");set([...fields,blank()])}}>+ Feld</button>
        <button className="fca-button-primary min-h-11">Version speichern</button>
      </div>
    </OperationForm>
    </div>
  </div>;
}
