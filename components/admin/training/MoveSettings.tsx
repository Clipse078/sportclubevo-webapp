"use client";
import { useState } from "react";
import { SlidersHorizontal, ShieldCheck } from "lucide-react";
import { activities,type MovePolicy } from "@/lib/training/move-policy";
import styles from "./MoveSettings.module.css";

const names={training:"Training",match:"Spiel",tournament:"Turnier",club:"Vereinsanlass"};
export function MoveSettings({initial}:{initial:MovePolicy}){
  const [saved,save]=useState(initial);
  const [form,set]=useState(initial);
  const [busy,wait]=useState(false);
  const [message,report]=useState("");
  const dirty=activities.some(k=>form[k]!==saved[k]);
  async function submit(){
    if(busy||!dirty)return;
    wait(true);report("");
    try{
      const response=await fetch("/api/training-sessions/move-policy",{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(form)});
      const result=await response.json();
      if(!response.ok)throw Error(result.error||"Speichern fehlgeschlagen.");
      save(result);set(result);report("Einstellungen gespeichert.");
    }catch(e){report(e instanceof Error?e.message:"Bitte erneut versuchen.")}
    finally{wait(false)}
  }
  return <details className={styles.panel}>
    <summary><SlidersHorizontal size={17}/> Freigabe für Verschiebungen <span>{activities.filter(k=>saved[k]).length} von 4 aktiv</span></summary>
    <p>Für welche Aktivitäten muss der Spielbetrieb eine Verschiebung freigeben?</p>
    <div className={styles.grid}>{activities.map(k=><button type="button" role="switch" disabled={busy} key={k}
      aria-label={names[k]} aria-checked={form[k]} onClick={()=>{set({...form,[k]:!form[k]});report("")}}>
      <span>{names[k]}<small>{form[k]?"Freigabe erforderlich":"Direkt verschiebbar"}</small></span><i aria-hidden/>
    </button>)}</div>
    <p><ShieldCheck size={18}/> Bei gebuchten Anlagen bleibt die Freigabe Pflicht. Offene Anfragen bleiben bestehen.</p>
    <footer><span role="status">{message}</span>
      {dirty&&<button type="button" disabled={busy} onClick={()=>{set(saved);report("")}}>Verwerfen</button>}
      <button type="button" disabled={!dirty||busy} onClick={submit}>{busy?"Speichert …":"Speichern"}</button>
    </footer>
  </details>
}
