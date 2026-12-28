"use client";

import {useId,useLayoutEffect,useRef,useState,type ReactNode} from "react";
import {Plus,Trash2} from "lucide-react";
import {useRouter} from "next/navigation";
import s from "./DevelopmentTree.module.css";

type Kind="Strategie"|"Ziel"|"Aufgabe";
const club="/api/club-development/";
const levels={Strategie:0,Ziel:1,Aufgabe:2};

export function InlineAdd({kind,parent,org,refresh,details,existing,autoOpen=false,onClose}:{autoOpen?:boolean;onClose?:()=>void;existing?:ReactNode;kind:Kind;parent?:string;org?:string;refresh?:()=>void;details?:ReactNode}){
 const router=useRouter(),button=useRef<HTMLButtonElement>(null),input=useRef<HTMLInputElement>(null);
 const [open,setOpen]=useState(autoOpen),[text,setText]=useState(""),[busy,setBusy]=useState(false);
 const [error,setError]=useState(""),[message,announce]=useState(""),[more,showMore]=useState(false);
 const lock=useRef(false),uid=useId();
 function close(){
   if(lock.current)return;
   onClose?.();setOpen(false);setError("");setText("");showMore(false);
   requestAnimationFrame(()=>button.current?.focus());
 }
 async function save(){
   const title=text.trim();
   if(lock.current||!title)return;
   if(kind==="Aufgabe"&&!parent)return;
   lock.current=true;setBusy(true);setError("");announce("");
   try {
     const path=kind==="Strategie"?club+"club-strategies":kind==="Ziel"?"/api/targets":club+"targets/"+encodeURIComponent(parent!)+"/tasks";
     const body=kind==="Strategie"?{title,scopeClubWide:!org,orgUnitIds:org?[org]:[]}:
       kind==="Ziel"?{title,strategyId:parent}:{title};
     const res=await fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
     const data=await res.json();
     if(!res.ok){setError(typeof data.error==="string"?data.error:"Speichern fehlgeschlagen.");return;}
     if(!(kind==="Strategie"?data.id:kind==="Ziel"?data.target?.id:data.task?.id))throw Error();
     setText("");announce(kind+" erstellt: "+title);
     if(refresh)refresh();else router.refresh();
   }catch{setError("Speicherstatus unklar. Bitte vor dem erneuten Erstellen die Liste prüfen.");}
   finally{lock.current=false;setBusy(false);requestAnimationFrame(()=>input.current?.focus());}
 }
 return <div data-sce-contextual-create-flow="inline-collapsible" className={s.add} data-depth={levels[kind]}>
   <div className="flex flex-wrap items-center gap-x-5">
   <button type="button" ref={button} className={s.trigger} hidden={open} onClick={()=>{setOpen(true);announce("");}}>
     <Plus size={17} aria-hidden/>{existing ? "Neues Ziel erstellen" : kind+" hinzufügen"}
   </button>
   {!open && existing}
   </div>
   {open&&!more&&<form className={s.editor} onSubmit={e=>{e.preventDefault();void save();}}
    onKeyDown={e=>{if(e.key==="Escape"&&!e.nativeEvent.isComposing){e.preventDefault();close();}}}>
     {kind==="Strategie"&&<span className="text-xs">{org?"Aktuelle Org-Einheit":"Gesamtverein"}</span>}
     <input autoFocus ref={input} aria-label={kind+" · Titel"} aria-invalid={!!error} aria-describedby={error?uid:undefined}
       value={text} maxLength={180} disabled={busy} placeholder={kind+" benennen …"}
       onChange={e=>{setText(e.target.value);setError("");announce("");}}/>
     <button className={s.primary} disabled={!text.trim()||busy}>{busy?"Speichert …":"Erstellen"}</button>
     <button type="button" disabled={busy} onClick={close}>Abbrechen</button>
     {details&&!text&&<button type="button" aria-expanded={more} disabled={busy} onClick={()=>showMore(!more)}>Details</button>}
     {error&&<div role="alert" id={uid}>{error}</div>}
   </form>}
   {open&&more&&<div>{details}<button type="button" className={s.trigger} onClick={()=>showMore(false)}>Zurück zur Schnellerfassung</button></div>}
   <span className="sr-only" role="status">{message}</span>
 </div>;
}

export function DeleteRow({kind,id,title,refresh}:{kind:Kind;id:string;title:string;refresh?:()=>void}){
 const router=useRouter(),dialog=useRef<HTMLDialogElement>(null),uid=useId();
 const [busy,wait]=useState(false),[error,fail]=useState("");
 const trigger=useRef<HTMLButtonElement>(null);
 const [impact,setImpact]=useState<Record<string,number>>(),revision=useRef(""),lock=useRef(false);
 useLayoutEffect(()=>{
   const box=dialog.current,anchor=trigger.current;
   if(!box?.open||!anchor)return;
   const position=()=>{
     const rect=anchor.getBoundingClientRect();
     if(window.innerWidth<700){box.style.cssText="";return;}
     const top=Math.min(innerHeight-box.offsetHeight-12,rect.bottom+4);
     Object.assign(box.style,{margin:"0",inset:"auto",top:Math.max(12,top)+"px",
       left:Math.max(12,Math.min(innerWidth-box.offsetWidth-12,rect.right-box.offsetWidth))+"px"});
   };
   position();window.addEventListener("resize",position);
   return ()=>window.removeEventListener("resize",position);
 },[impact,error,busy]);
 async function run(confirm:boolean){
   if(lock.current||confirm&&!impact)return;
   lock.current=true;wait(true);fail("");
   if(!confirm){setImpact(undefined);dialog.current?.showModal();}
   try{
     const url=new URL(kind==="Strategie"?club+"strategy-overview":"/api/"+(kind==="Ziel"?"targets":"tasks")+"/"+encodeURIComponent(id)+"/permanent",location.origin);
     if(kind==="Strategie")url.searchParams.set("id",id);
     if(confirm){url.searchParams.set("confirm","true");if(revision.current)url.searchParams.set("revision",revision.current);}
     const response=await fetch(url,{method:"DELETE",cache:"no-store"});
     const body=await response.json();
     if(!response.ok){fail(typeof body.error==="string"?body.error:"Löschen nicht möglich.");return;}
     if(!confirm){
       if(body.requiresConfirmation!==true||!body.impact)throw Error();
       revision.current=body.revision??"";setImpact(body.impact);
     }else{
       dialog.current?.close();
       refresh?.();router.refresh();
     }
   }catch{fail("Status unklar. Bitte Seite neu laden.");}
   finally{lock.current=false;wait(false);}
 }
 return <>
   <button type="button" ref={trigger} className={s.trash} title={kind+" löschen"} aria-label={kind+" löschen · "+title}
    onClick={()=>void run(false)} aria-disabled={busy}><Trash2 size={16} aria-hidden/><span className={s.deleteLabel}>Löschen</span></button>
   <dialog ref={dialog} className={s.confirm} aria-labelledby={uid} onCancel={e=>{if(busy&&impact)e.preventDefault();}}>
     <h3 id={uid}>{kind} endgültig löschen?</h3>
     <strong>{title}</strong>
     {error?<div role="alert">{error}</div>:!impact?<p role="status">Verknüpfungen werden geprüft …</p>:
       <p>{kind==="Strategie"?"Ziele und Aufgaben bleiben erhalten. Verknüpfungen zu Zielen und Dokumenten werden entfernt.":
        kind==="Ziel"?"Aufgaben bleiben erhalten. Gelöscht werden auch "+impact.metrics+" Kennzahlen und "+impact.dataPoints+" Messwerte.":
        "Die Aufgabe und ihre Verknüpfungen werden entfernt."} Dies kann nicht rückgängig gemacht werden.</p>}
     <footer><button type="button" autoFocus disabled={busy&&!!impact} onClick={()=>dialog.current?.close()}>Abbrechen</button>
       {impact&&!error&&<button type="button" className={s.danger} disabled={busy} onClick={()=>void run(true)}>{busy?"Löscht …":kind+" löschen"}</button>}
     </footer>
   </dialog>
 </>;
}
