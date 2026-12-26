"use client";
import { OperationForm, type OperationAction } from "./OperationForm";
import { useState } from "react";
import { types, type Question, type Definition } from "./templates";

const input="mt-1 block w-full min-w-0 min-h-11 rounded-xl border border-slate-300 bg-white px-3 text-base";
const button="fca-button-secondary min-h-11";
const blank=():Question=>({label:"",type:"text",options:[],required:false});

export function Questions({fields,values=[]}:{fields:Question[];values?:string[]}) {
  return <div className="space-y-4">{fields.map((f,i)=>{
    const common={name:"answer"+i,required:f.required};
    const label=f.label+(f.required?" *":"");
    return <label key={i} className="block">
      {f.type==="check"?<span className="flex min-h-11 items-center gap-3">
        <input type="checkbox" {...common} value="yes" defaultChecked={values[i]==="yes"}/>{label}</span>:<>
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
  const [preview,toggle]=useState(false);
  function change(i:number,patch:Partial<Question>){set(fields.map((f,j)=>j===i?{...f,...patch}:f))}
  return <div className="my-4 space-y-4">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <strong>{initial?"Neue Version":"Neue Vorlage"}</strong>
      <button type="button" className={button} onClick={()=>toggle(!preview)}>{preview?"Weiter bearbeiten":"Vorschau"}</button>
    </div>
    {preview?<div className="space-y-3 rounded-xl bg-slate-50 p-4">
      <h3 className="text-lg font-semibold">{title}</h3><p className="whitespace-pre-wrap">{instructions}</p>
      <Questions fields={fields}/>
    </div>:<OperationForm action={save} className="space-y-4">
      <label className="block">Titel<input className={input} name="title" value={title} onChange={e=>name(e.target.value)} required maxLength={100}/></label>
      <label className="block">Hinweise<textarea className={input} name="instructions" value={instructions} onChange={e=>describe(e.target.value)} required maxLength={1500}/></label>
      {fields.map((f,i)=><fieldset key={i} className="grid min-w-0 items-end gap-3 border-t pt-3 sm:grid-cols-2">
        <label>Feld {i+1}<input className={input} required maxLength={120} value={f.label} name={"label"+i} onChange={e=>change(i,{label:e.target.value})}/></label>
        <label>Typ<select className={input} name={"type"+i} value={f.type} onChange={e=>change(i,{type:e.target.value as Question["type"]})}>
          {Object.entries(types).map(([key,label])=><option value={key} key={key}>{label}</option>)}
        </select></label>
        {f.type==="choice"&&<label className="sm:col-span-2">Optionen mit | trennen<input className={input} required maxLength={500} name={"options"+i} value={f.options.join("|")} onChange={e=>change(i,{options:e.target.value.split("|")})}/></label>}
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" name={"required"+i} checked={f.required} onChange={e=>change(i,{required:e.target.checked})}/>Pflichtfeld</label>
        <button type="button" className={button} disabled={fields.length===1} onClick={()=>set(fields.filter((_,j)=>j!==i))}>Feld entfernen</button>
      </fieldset>)}
      <div className="flex flex-wrap gap-3">
        <button type="button" className={button} disabled={fields.length>=20} onClick={()=>set([...fields,blank()])}>+ Feld</button>
        <button className="fca-button-primary min-h-11">Version speichern</button>
      </div>
    </OperationForm>}
  </div>;
}
