"use client";

import { declaredFormat } from "./document-formats";
import {useRef,useState,useTransition,type FormEvent,type ReactNode} from "react";
import {useRouter} from "next/navigation";

type Operation = "add" | "archive" | "restore";
const captions = {add:"Dokument speichern",archive:"Dokument archivieren",restore:"Dokument wiederherstellen"};
const outcomes = {
  add:"Dokument gespeichert.",
  archive:"Dokument archiviert.",
  restore:"Dokument wiederhergestellt."
};

// Native POST still works before hydration. Enhanced submits retain the file
// after validation errors and never render a response body from the server.
export function DocumentForm({base,operation,children,title}:{
  base:string;operation:Operation;children:ReactNode;title?:string
}){
  const router=useRouter();
  const lock=useRef(false);
  const [saving,setSaving]=useState(false);
  const [refreshing,refresh]=useTransition();
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const busy=saving||refreshing;
  async function submit(event:FormEvent<HTMLFormElement>){
    event.preventDefault();
    if(lock.current||busy)return;
    const form=event.currentTarget;
    const data=new FormData(form);
    setNotice("");setError("");
    if(operation==="add"){
      const file=data.get("pdf");
      if(!(file instanceof File)||!declaredFormat(file)||file.size<8||file.size>3145728){
        setError("Eine Datei bis 3 MB wählen.");return;
      }
      if(!String(data.get("title")??"").trim()){
        setError("Bitte einen Titel eingeben.");return;
      }
    }
    lock.current=true;setSaving(true);
    try{
      const response=await fetch(base,{method:"POST",body:data,credentials:"same-origin",
        cache:"no-store",redirect:"error",headers:{"X-SCE-Document-Request":"inline"}});
      if(response.status!==204){
        setError(response.status===413?"Datei zu gross. Maximal 3 MB.":
          response.status===409?"Dokument bereits vorhanden oder inzwischen geändert. Bestand prüfen.":
          response.status===400?"Titel, Kategorie und Dateiformat prüfen.": "Zugriff oder Dokument nicht mehr verfügbar.");
        return;
      }
      if(operation==="add"){
        form.reset();
        const panel=form.closest("details");
        if(panel){
          panel.open=false;
          panel.querySelector("summary")?.focus({preventScroll:true});
        }else setNotice(outcomes.add);
      }else setNotice(outcomes[operation]);
      refresh(()=>router.refresh());
    }catch{
      setError("Speicherung unbestätigt. Vor einem neuen Versuch den Bestand prüfen.");
    }finally{lock.current=false;setSaving(false)}
  }
  return <form action={base} method="post" encType="multipart/form-data" onSubmit={submit}
    className={operation==="add"?"mt-3 min-w-0":"min-w-0 sm:max-w-60"}
    onChange={()=>{setNotice("");setError("")}}>
    <input type="hidden" name="action" value={operation}/>
    <fieldset disabled={busy} className={operation==="add"
      ?"grid min-w-0 items-end gap-3 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto]":"min-w-0"}>
      {children}
      <button type="submit" aria-label={title?captions[operation]+" · "+title:undefined}
        className={(operation==="add"?"fca-button-primary":"fca-button-secondary")+" min-h-11 disabled:opacity-60"}>
        {busy?"Speichern …":captions[operation]}
      </button>
    </fieldset>
    {error&&<p className="mt-2 text-sm text-[color:var(--sce-danger)]" role="alert">{error}</p>}
    <div role="status">{notice&&<p className="mt-2 text-sm text-[color:var(--sce-success)]">{notice}</p>}</div>
  </form>;
}
