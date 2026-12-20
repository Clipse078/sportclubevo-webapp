"use client";
import {useEffect,useState} from "react";
import {readGuardianSuggestions} from "@/app/(admin)/dashboard/persons/import-contact-actions";
export function ImportedGuardianSuggestions({personId,canViewContact}:{personId:string;canViewContact:boolean}){
 const [state,setState]=useState<{id:string;rows:Awaited<ReturnType<typeof readGuardianSuggestions>>}|null>(null);
 useEffect(()=>{
  if(!canViewContact)return;
  let active=true;
  void readGuardianSuggestions(personId).then(rows=>{if(active)setState({id:personId,rows});})
    .catch(()=>{if(active)setState({id:personId,rows:null});});
  return ()=>{active=false;};
 },[canViewContact,personId]);
 if(!canViewContact)return null;
 if(state?.id!==personId)return <p role="status">Importierte Elternkontakte werden geladen…</p>;
 if(!state.rows)return <p role="alert">Importierte Elternkontakte momentan nicht verfügbar.</p>;
 if(!state.rows.length)return <p>Keine Erziehungsberechtigten hinterlegt.</p>;
 return <section className="space-y-2 rounded-xl border border-[var(--border)] p-4">
  <h3 className="font-semibold">Importierte Elternkontakte · Zu prüfen</h3>
  <p className="text-sm">Noch keine bestätigte Zuordnung. Bitte prüfen Sie die Angaben vor dem Verknüpfen.</p>
  {state.rows.map(g=><div key={JSON.stringify(g)} className="break-words border-t border-[var(--border)] pt-2 text-sm">
   <strong>{g.name||"Name fehlt"}</strong> · {g.source}
   {g.email&&<p>{g.email}</p>}{g.phone&&<p>{g.phone}</p>}
  </div>)}
 </section>;
}
