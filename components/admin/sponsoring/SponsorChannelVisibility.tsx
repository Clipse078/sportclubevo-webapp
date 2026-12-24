"use client";
import {useId,useRef,useState} from "react";
import {useRouter} from "next/navigation";
import {SwitchToggle} from "@/components/ui/SwitchToggle";

type Props={id:string;infoboard:boolean|null;website:boolean;legacyDisplay:boolean;active:boolean;canManage:boolean;available?:boolean};
export function SponsorChannelVisibility({id,infoboard,website,legacyDisplay,active,canManage,available=true}:Props){
 const prefix=useId();const router=useRouter();const lock=useRef(false);
 const [data,setData]=useState({infoboard,website});
 const [busy,setBusy]=useState(false);const [error,setError]=useState("");const [saved,setSaved]=useState("");
 async function change(channel:"infoboard"|"website",visible:boolean){
  if(!available||!canManage||!active||lock.current)return;
  lock.current=true;setBusy(true);setError("");setSaved("");
  try{
   const response=await fetch("/api/sponsoring/organisations/"+encodeURIComponent(id),{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({channel,visible,expected:data[channel]})});
   if(!response.ok){const result=await response.json().catch(()=>({}));setError(result.error??"Freigabe konnte nicht gespeichert werden.");return;}
   setData(previous=>({...previous,[channel]:visible}));setSaved("Freigabe gespeichert.");router.refresh();
  }catch{setError("Verbindung unterbrochen. Bitte neu laden und Freigabe prüfen.");}
  finally{lock.current=false;setBusy(false);}
 }
 const disabled=!canManage||!active||busy;
 if(!available)return <section aria-label="Veröffentlichung" className="sce-premium-surface rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 space-y-2 sm:p-4"><h2 className="font-semibold">Veröffentlichung</h2><p role="status" className="text-sm text-[var(--muted)]">Die neuen Freigaben sind nach dem Datenbank-Update verfügbar. Bestehende Freigaben bleiben unverändert.</p></section>;
 return <section aria-label="Veröffentlichung" className="sce-premium-surface rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-3 space-y-2 sm:p-4">
  <div className="flex flex-wrap items-baseline justify-between gap-2"><h2 className="font-semibold">Veröffentlichung</h2>{!active&&<span className="text-xs text-[var(--muted)]">Archiviert · Veröffentlichung pausiert</span>}</div>
  <div className="grid gap-2 sm:grid-cols-2">
   <SwitchToggle id={prefix+"-board"} label="Infoboard" checked={active&&(data.infoboard??legacyDisplay)} disabled={disabled} onChange={value=>void change("infoboard",value)}
     description={data.infoboard===null&&legacyDisplay?"Bisherige zeit- und anlassgebundene Freigabe; ausschalten widerruft sie.":"Sponsorname auf dem Infoboard freigeben."}/>
   <SwitchToggle id={prefix+"-website"} label="Website" checked={active&&data.website} disabled={disabled} onChange={value=>void change("website",value)}
     description="Freigabe für Website-Synchronisierung (Anbindung separat)."/>
  </div>
  {error?<p role="alert" className="text-sm text-[var(--sce-danger)]">{error}</p>:<p role="status" className="text-xs text-[var(--muted)] empty:sr-only">{busy?"Wird gespeichert …":saved}</p>}
 </section>;
}
