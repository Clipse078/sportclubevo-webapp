"use client";
import { useRef,useState } from "react";
import { useRouter } from "next/navigation";
import { Archive,ArchiveRestore,Pencil,Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { SceTextInput } from "@/components/sce/forms/SceTextInput";

type Props={id:string;name:string;status:"ACTIVE"|"INACTIVE";canChangeStatus:boolean;canDelete:boolean};
export function SponsorLifecycleActions({id,name,status,canChangeStatus,canDelete}:Props){
 const router=useRouter();
 const archived=status==="INACTIVE";
 const [mode,setMode]=useState<"archive"|"restore"|"delete"|null>(null);
 const [confirmation,setConfirmation]=useState("");
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const pending=useRef(false);
 function open(next:NonNullable<typeof mode>){setError("");setConfirmation("");setMode(next);}
 function close(){if(!pending.current)setMode(null);}
 function edit(){
  const details=document.getElementById("sponsor-masterdata") as HTMLDetailsElement|null;
  if(!details)return;
  details.open=true;
  details.scrollIntoView({block:"start"});
  details.querySelector<HTMLInputElement>("input[name='sponsor-name']")?.focus({preventScroll:true});
 }
 async function apply(){
  if(!mode||pending.current||(mode==="delete"&&confirmation!==name))return;
  pending.current=true;setBusy(true);setError("");
  try{
   const deleting=mode==="delete";
   const res=await fetch("/api/sponsoring/organisations/"+encodeURIComponent(id),{
    method:deleting?"DELETE":"PATCH",headers:{"Content-Type":"application/json"},
    body:JSON.stringify(deleting?{confirmation}:{status:mode==="archive"?"INACTIVE":"ACTIVE",expectedStatus:status}),
   });
   if(!res.ok){const data=await res.json().catch(()=>({}));setError(data.error??"Aktion fehlgeschlagen. Bitte erneut versuchen.");return;}
   setMode(null);
   if(deleting){router.replace("/dashboard/sponsoring");router.refresh();}
   else router.refresh();
  }catch{setError("Verbindung unterbrochen. Bitte neu laden und Status prüfen.");}
  finally{pending.current=false;setBusy(false);}
 }
 const deleting=mode==="delete";
 return <div className="flex flex-wrap items-center gap-2">
  <Button type="button" className="min-h-11" iconLeft={<Pencil size={16}/>} onClick={edit}>Stammdaten bearbeiten</Button>
  {canChangeStatus&&<Button type="button" variant="secondary" className="min-h-11" iconLeft={archived?<ArchiveRestore size={16}/>:<Archive size={16}/>} onClick={()=>open(archived?"restore":"archive")}>{archived?"Wiederherstellen":"Archivieren"}</Button>}
  {canDelete&&archived&&<Button type="button" variant="secondary" className="min-h-11 text-[var(--sce-danger)]" iconLeft={<Trash2 size={16}/>} onClick={()=>open("delete")}>Endgültig löschen</Button>}
  <Dialog open={mode!==null} onClose={close} size="sm"
    title={deleting?"Sponsor endgültig löschen":mode==="archive"?"Sponsor archivieren":"Sponsor wiederherstellen"}
    description={deleting?"Diese Aktion kann nicht rückgängig gemacht werden.":mode==="archive"?"Der Sponsor wird aus aktiven Listen und neuen Rechnungsanforderungen ausgeblendet.":"Der Sponsor erscheint wieder in aktiven Listen."}
    footer={<><Button variant="secondary" type="button" disabled={busy} onClick={close}>Abbrechen</Button><Button variant={deleting?"danger":"primary"} type="button" loading={busy} disabled={deleting&&confirmation!==name} onClick={apply}>{deleting?"Endgültig löschen":mode==="archive"?"Archivieren":"Wiederherstellen"}</Button></>}>
   <p className="font-semibold [overflow-wrap:anywhere]">{name}</p>
   {deleting?<div className="mt-3 space-y-2">
    <p className="text-sm text-[var(--text-2)]">Nur Sponsoren ohne verknüpfte Kontakte, Verträge, Engagements, Rechnungen oder Kommunikation können endgültig gelöscht werden.</p>
    <label className="block text-sm font-medium">Sponsorname zur Bestätigung
     <SceTextInput className="mt-1" value={confirmation} onChange={event=>setConfirmation(event.target.value)} autoComplete="off" disabled={busy}/>
    </label>
   </div>:<p className="mt-2 text-sm text-[var(--text-2)]">Kontakte, Verträge, Rechnungen und bisherige Kommunikation bleiben erhalten.</p>}
   {error&&<p role="alert" className="mt-3 text-sm text-[var(--sce-danger)]">{error}</p>}
  </Dialog>
 </div>;
}
