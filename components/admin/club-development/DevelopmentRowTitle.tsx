"use client";

import {createContext,useContext,useEffect,useId,useRef,useState,type ReactNode} from "react";
import {useRouter} from "next/navigation";
import {Pencil} from "lucide-react";
import s from "./DevelopmentTree.module.css";
import {updateAufgabeTitleAction} from "@/app/(admin)/dashboard/aufgaben/actions";

export type DevelopmentTitleEdit={kind:"ClubStrategy"|"Target"|"Task";id:string;before?:string|null;onCommitted?:(title:string)=>void};
type Scope={active:string|null;open:(key:string)=>boolean;leave:()=>boolean;close:(key:string)=>void;mark:(key:string,dirty:boolean,pending:boolean)=>void};
const Context=createContext<Scope|null>(null);
export function useRowTitleScope(){return useContext(Context);}
export function RowTitleScope({children}:{children:ReactNode}){
 const [active,setActive]=useState<string|null>(null);
 const record=useRef<{key:string;dirty:boolean;pending:boolean}|null>(null);
 function leave(){
   const current=record.current;
   if(current?.pending)return false;
   if(current?.dirty&&!window.confirm("Ungespeicherte Titeländerung verwerfen?"))return false;
   record.current=null;setActive(null);return true;
 }
 useEffect(()=>{
   function beforeUnload(event:BeforeUnloadEvent){
     if(record.current?.dirty||record.current?.pending){event.preventDefault();event.returnValue="";}
   }
   window.addEventListener("beforeunload",beforeUnload);
   return ()=>window.removeEventListener("beforeunload",beforeUnload);
 },[]);
 return <Context.Provider value={{active,leave,open:key=>{
   if(record.current?.key===key)return true;
   if(!leave())return false;
   record.current={key,dirty:false,pending:false};setActive(key);return true;
 },close:key=>{if(record.current?.key===key){record.current=null;setActive(null)}},mark:(key,dirty,pending)=>{
   if(record.current?.key===key)record.current={key,dirty,pending};
 }}}>{children}</Context.Provider>;
}

async function saveTitle(edit:DevelopmentTitleEdit,before:string|null,next:string){
 if(edit.kind==="Task"){
   if(before===null)throw new Error("Aktueller Titel fehlt. Bitte neu laden.");
   const form=new FormData();form.set("taskId",edit.id);form.set("title",next);form.set("before",before);
   const result=await updateAufgabeTitleAction(form);
   if(!result.ok)throw new Error(result.message);
   if(result.taskId!==edit.id||result.title!==next)throw new Error("Speicherbestätigung fehlt. Bitte neu laden.");
   return next;
 }
 const strategy=edit.kind==="ClubStrategy";
 const response=await fetch(strategy?"/api/club-development/club-strategy":"/api/targets/"+encodeURIComponent(edit.id),{
   method:"PATCH",redirect:"error",headers:{"Content-Type":"application/json"},
   body:JSON.stringify(strategy?{clubStrategyId:edit.id,before,title:next}:{field:"title",before,value:next})
 });
 const body=await response.json().catch(()=>null);
 if(!response.ok)throw new Error(typeof body?.error==="string"?body.error:"Titel nicht gespeichert.");
 const result=strategy?body:body?.target;
 if(response.redirected||result?.id!==edit.id||result?.title!==next)throw new Error("Speicherbestätigung fehlt. Bitte neu laden.");
 return next;
}
export function DevelopmentRowTitle({title,href,parent,edit,level}:{title:string;href:string;parent?:string;edit?:DevelopmentTitleEdit;level:number}){
 const scope=useRowTitleScope();
 const router=useRouter();
 const [local,setLocal]=useState(false),[draft,setDraft]=useState(title),[pending,setPending]=useState(false),[error,setError]=useState("");
 const [confirmed,setConfirmed]=useState<{source:string;value:string}|null>(null);
 const trigger=useRef<HTMLButtonElement>(null),baseline=useRef<string|null>(title),alive=useRef(true),lock=useRef(false);
 const uid=useId();
 if(confirmed&&confirmed.source!==title)setConfirmed(null);
 const value=confirmed?.source===title?confirmed.value:title;
 const key=edit?edit.kind+":"+edit.id+":"+uid:"";
 const active=!!edit&&(scope?scope.active===key:local);
 const kind=["Strategie","Ziel","Aufgabe"][level];
 const max=edit?.kind==="Task"?500:180;
 useEffect(()=>{alive.current=true;return()=>{alive.current=false}},[]);
 function close(){
   if(scope)scope.close(key);else setLocal(false);
   setError("");requestAnimationFrame(()=>trigger.current?.focus());
 }
 function open(){
   if(!edit||scope&&!scope.open(key))return;
   baseline.current=confirmed?.source===title?confirmed.value:edit.before===undefined?title:edit.before;
   setDraft(value);setError("");setLocal(true);
 }
 if(active&&edit)return <form className={s.rowTitleForm} data-row-title-editor aria-busy={pending} onSubmit={async e=>{
   e.preventDefault();const next=draft.trim();
   if(lock.current||!next||next.length>max||next===baseline.current)return;
   lock.current=true;setPending(true);scope?.mark(key,true,true);setError("");
   try{
     const saved=await saveTitle(edit,baseline.current,next);
     if(!alive.current)return;
     setConfirmed({source:title,value:saved});close();edit.onCommitted?.(saved);router.refresh();
   }catch(err){if(alive.current){setError(err instanceof Error?err.message:"Titel nicht gespeichert.");scope?.mark(key,true,false)}}
   finally{lock.current=false;if(alive.current)setPending(false)}
 }} onKeyDown={e=>{if(e.key==="Escape"&&!lock.current){e.preventDefault();e.stopPropagation();close()}}}>
   <input autoFocus aria-label={kind+" · Titel bearbeiten"} value={draft} maxLength={max} required disabled={pending}
      onChange={e=>{setDraft(e.target.value);scope?.mark(key,e.target.value.trim()!==baseline.current,false)}}/>
   <button type="submit" disabled={pending||!draft.trim()||draft.trim()===baseline.current}>Speichern</button>
   <button type="button" disabled={pending} onClick={close}>Abbrechen</button>
   {error&&<span role="alert">{error}</span>}
 </form>;
 return <div className={s.rowTitleText} title={parent?value+" · "+parent:value}>
   <a href={href} className={s.recordLink}>{value}</a>
   {parent&&<span className={s.rowParent}>{parent}</span>}
   {edit&&<button ref={trigger} className={s.rowTitleEdit} type="button" aria-label={value+" · Titel bearbeiten"} onClick={open}>
     <Pencil size={14} aria-hidden/>
   </button>}
 </div>;
}
