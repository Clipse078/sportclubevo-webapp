"use client";
import {Plus,Pencil} from "lucide-react";
import s from "./planning.module.css";
import {useState} from "react";
import {useRouter} from "next/navigation";
import {
  createFinancialAccountAction, splitPlanningAccount,
  renameFinancialAccountAction, renameReportingGroupAction,
  deleteFinancialAccountAction, deleteReportingGroupAction,
} from "@/app/(admin)/dashboard/finance/structure/actions";

export function LineTools({name,id,group,expense,adding=false}:{adding?:boolean;name:string;id:string;group:boolean;expense:boolean}){
  const router=useRouter();
  const [mode,set]=useState<"add"|"edit"|"delete"|null>(adding?"add":null);
  const [value,change]=useState("");
  const [busy,lock]=useState(false);
  const [error,warn]=useState("");
  async function save(){
    if(busy || !mode || (mode!=="delete" && !value.trim()))return;
    lock(true);
    warn("");
    try {
      const result=mode==="delete"
        ? await (group?deleteReportingGroupAction:deleteFinancialAccountAction)(id)
        : mode==="edit"
          ? await (group?renameReportingGroupAction:renameFinancialAccountAction)(id,value.trim())
          : group?await createFinancialAccountAction({name:value.trim(),reportingGroupId:id,canonicalSemantic:expense?"EXPENSE":"INCOME"})
            : await splitPlanningAccount(id,name,value.trim());
      if(!result.ok){warn(result.error);return}
      set(null);
      router.refresh();
    }catch{warn("Änderung nicht bestätigt. Bitte neu laden.")}
    finally{lock(false)}
  }
  return <div className={mode?s.lineEditor:s.lineActions}>
    {!mode?<div className="flex items-center gap-1">
      <button type="button" title="Unterposition hinzufügen" aria-label={"Unterposition hinzufügen · "+name} onClick={()=>{change("");set("add")}}><Plus size={16} aria-hidden/></button>
      <button type="button" title="Bearbeiten" aria-label={"Bearbeiten · "+name} onClick={()=>{change(name);set("edit")}}><Pencil size={14} aria-hidden/></button>
    </div>:<div className="flex flex-wrap items-center gap-2 py-2">
      <span className="w-full whitespace-normal">Kontenplan · alle Geschäftsjahre. {mode==="delete"?"«"+name+"» endgültig löschen? Nur ungenutzte Positionen können gelöscht werden.":mode==="add"&&!group?"Die bestehende Position bleibt mit allen Beträgen in einer neuen Gruppe «"+name+"» erhalten.":""}</span>
      {mode!=="delete"&&<input autoFocus className="min-w-0 w-full rounded-lg border p-2" aria-label={mode==="edit"?"Name":"Neue Unterposition"} maxLength={100} disabled={busy} placeholder="Bezeichnung" value={value} onChange={e=>change(e.target.value)}/>}
      <button type="button" disabled={busy||(mode!=="delete"&&!value.trim())} onClick={save}>{mode==="delete"?"Endgültig löschen":"Speichern"}</button>
      <button type="button" disabled={busy} onClick={()=>{set(null);warn("")}}>Abbrechen</button>
      {mode==="edit"&&<button type="button" disabled={busy} onClick={()=>{warn("");set("delete")}}>Löschen</button>}
      {error&&<span role="alert">{error}</span>}
    </div>}
  </div>
}
