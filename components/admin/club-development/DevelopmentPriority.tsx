"use client";
import {useEffect,useState} from "react";
import type {TaskPriority} from "@prisma/client";
import {useRouter} from "next/navigation";
import PriorityMenu from "../aufgaben/PriorityMenu";
import {changePriority} from "./change-priority";

export default function DevelopmentPriority({kind,id,value,label,editable,compact=false}:{
 kind:"ClubStrategy"|"Target"|"Task";id:string;value?:TaskPriority;label:string;editable:boolean;compact?:boolean
}){
 const router=useRouter();
 const [current,setCurrent]=useState(value);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState(false);
 const key="sce-priority-"+kind+"-"+id;
 useEffect(()=>setCurrent(value),[value]);
 useEffect(()=>{
   function sync(event:Event){setCurrent((event as CustomEvent<TaskPriority>).detail);setError(false)}
   window.addEventListener(key,sync);
   return ()=>window.removeEventListener(key,sync);
 },[key]);
 if(!current)return null;
 async function save(next:TaskPriority){
   if(!current||busy||!editable)return;
   setBusy(true);setError(false);
   try{
     if(!await changePriority(kind,id,current,next))throw Error();
     window.dispatchEvent(new CustomEvent(key,{detail:next}));
     router.refresh();
   }catch{setError(true)}finally{setBusy(false)}
 }
 return <div aria-busy={busy} className={busy?"animate-pulse":undefined}>
   <PriorityMenu label={label} value={current} disabled={!editable||busy} compact={compact} onChange={save}/>
   {error&&<button type="button" role="alert" className="text-xs text-red-700" title="Speichern fehlgeschlagen. Seite neu laden" onClick={()=>location.reload()}>Fehler</button>}
 </div>;
}
