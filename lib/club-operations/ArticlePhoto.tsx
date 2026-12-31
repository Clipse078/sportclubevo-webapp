"use client";
import Image from "next/image";
import {Package} from "lucide-react";
import {useState,useTransition} from "react";
import {OperationForm,type OperationAction} from "./OperationForm";
type Photo={src:string;name:string};
type Choice={documentId:string;versionId:string;name:string};
export function ArticleThumb({photo,large=false}:{photo?:Photo;large?:boolean}){
  const [broken,setBroken]=useState(false);
  return <span className={large?"flex aspect-[4/3] w-full max-w-sm items-center justify-center overflow-hidden rounded-xl bg-[var(--surface-2)]":"flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[var(--surface-2)]"}>{photo?.src&&!broken?<Image unoptimized src={photo.src} alt={large?"Artikelbild":""} width={large?320:40} height={large?240:40} className="h-full w-full object-contain" onError={()=>setBroken(true)}/>:<Package size={large?48:20} aria-hidden/>}</span>;
}
export function ArticlePhotoPanel({photo,hasRef,editable,search,save}:{photo?:Photo;hasRef:boolean;editable:boolean;search:(term:string)=>Promise<Choice[]>;save:OperationAction}){
  const [term,setTerm]=useState("");const [choices,setChoices]=useState<Choice[]|null>(null);const [selected,select]=useState<Choice|null>(null);const [pending,start]=useTransition();
  return <section id="artikelbild" aria-label="Artikelbild" className="space-y-3 border-t border-[var(--border)] pt-3 min-w-0"><h3 className="font-semibold">Artikelbild</h3>
    <ArticleThumb key={photo?.src??"none"} photo={photo} large/>
    {photo?<p className="break-words text-sm">{photo.name}</p>:<p className="text-sm">{hasRef?"Bild derzeit nicht verfügbar.":"Kein Artikelbild."}</p>}
    {editable&&<details className="space-y-3"><summary className="min-h-11 cursor-pointer font-semibold">{hasRef?"Bild ersetzen oder entfernen":"Bild auswählen"}</summary>
      <p className="text-sm">Bereits geprüfte private JPEG-, PNG- oder WebP-Bilder aus Workspace (bis 512 KiB). Keine öffentliche Freigabe oder neue Dateiablage.</p>
      <form className="flex flex-wrap gap-2" onSubmit={e=>{e.preventDefault();select(null);start(async()=>{try{setChoices(await search(term))}catch{setChoices([])}})}}>
        <input type="search" aria-label="Private Bilder suchen" maxLength={100} value={term} onChange={e=>setTerm(e.target.value)} className="min-h-11 min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"/>
        <button className="fca-button-secondary min-h-11" disabled={pending}>Suchen</button>
      </form>
      {pending?<p role="status">Bilder werden gesucht …</p>:choices!==null&&<div className="space-y-2">{choices.length===0?<p role="status">Keine freigegebenen, geprüften Bilder gefunden.</p>:choices.map(c=><button type="button" key={c.versionId} aria-pressed={selected?.versionId===c.versionId} className={"block min-h-11 w-full rounded-xl border p-2 text-left break-words "+(selected?.versionId===c.versionId?"border-[var(--sce-color-action-primary)] bg-[var(--surface-2)]":"border-[var(--border)]")} onClick={()=>select(c)}>{c.name}</button>)}</div>}
      {selected&&<OperationForm action={save} className="space-y-2"><input type="hidden" name="documentId" value={selected.documentId}/><input type="hidden" name="versionId" value={selected.versionId}/><p>{selected.name}</p><button name="photoAction" value="set" className="fca-button-primary min-h-11">Bild verknüpfen</button></OperationForm>}
      {hasRef&&<OperationForm action={save}><button name="photoAction" value="remove" className="fca-button-secondary min-h-11">Bildzuordnung entfernen</button></OperationForm>}
    </details>}
  </section>;
}
