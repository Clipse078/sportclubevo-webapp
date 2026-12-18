"use client";
import {CLUBCORNER_LIMIT_REASONS,CLUBCORNER_SELECTION_REASONS} from "@/lib/clubcorner/upload-contract";
import {useState} from "react";
import {readClubcornerImportHolds} from "@/app/(admin)/dashboard/mitglieder/import-actions";
import type {readClubcornerHeldRecords} from "@/lib/clubcorner/held-records";
import s from "./MemberUpload.module.css";
const reason=(value:string)=>({...CLUBCORNER_LIMIT_REASONS,...CLUBCORNER_SELECTION_REASONS,"missing-contact":"Gültige Kontaktadresse ergänzen","guardian-review":"Kontaktperson und Beziehung prüfen","membership-review":"Mitgliedschaft und Eintritt prüfen",unmatched:"In den Originalexporten keine eindeutige Person gefunden",ambiguous:"Mehrere passende Personen", "conflicting-identity":"Abweichende Personendaten", "missing-identity":"Unvollständige Personendaten", "multiple-pass-numbers":"Mehrere Passnummern prüfen"} as Record<string,string>)[value]??(value.startsWith("identity:")?"Personenzuordnung prüfen":"Funktion, Kontakt oder Teamzuordnung prüfen");
export function ClubcornerHeldRecords({tenantId,runId}:{tenantId:string;runId:string}){
 const [result,setResult]=useState<Awaited<ReturnType<typeof readClubcornerHeldRecords>>|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 async function load(page=1){if(busy)return;setBusy(true);setError(false);try{const r=await readClubcornerImportHolds(tenantId,runId,page);if(r.ok)setResult(r.result);else{setResult(null);setError(true);}}catch{setResult(null);setError(true);}finally{setBusy(false);}}
 return <details><summary>Zurückgestellte Datensätze ansehen</summary>
  <p>Quellenreferenzen mit den Originalexporten abgleichen. Offene Kontakte, Beziehungen und Zuordnungen klären und die Dateien für eine neue Prüfung auswählen. Dieser Verlauf bleibt als Nachweis des damaligen Imports unverändert.</p>
  <button type="button" disabled={busy} onClick={()=>void load()}>{busy?"Wird geladen …":"Zurückgestellte Datensätze laden"}</button>
  {error&&<p role="alert">Zurückgestellte Datensätze nicht verfügbar. Verein und Leserechte prüfen und erneut versuchen.</p>}
  {result&&<div aria-live="polite"><p>{result.heldPeople} Personen · {result.heldPlayers} Spielerregistrierungen · nicht übernommen</p>
   {result.rows.map(row=><article key={row.kind+row.reference} className="border-t border-[var(--border)] py-3"><p className="break-all"><strong>{row.kind==="PERSON"?"PersonID":"Passnummer"}: {row.reference}</strong></p><p>{row.reasons.map(reason).join(" · ")}</p></article>)}
   <nav className={s.bar} aria-label="Zurückgestellte Datensätze blättern"><button type="button" disabled={busy||result.page<=1} onClick={()=>void load(result.page-1)}>Zurück</button><span>Seite {result.page} von {result.pages}</span><button type="button" disabled={busy||result.page>=result.pages} onClick={()=>void load(result.page+1)}>Weiter</button></nav>
   <details><summary>Originaldateien abgleichen</summary><p className="break-all">Mitgliederverzeichnis SHA-256: {result.membersSha256}</p><p className="break-all">Spielerexport SHA-256: {result.playersSha256}</p></details>
  </div>}
 </details>;
}
