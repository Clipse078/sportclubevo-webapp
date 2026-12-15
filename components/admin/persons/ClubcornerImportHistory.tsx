"use client";
import {useState} from "react";
import {ClubcornerHeldRecords} from "./ClubcornerHeldRecords";
import {readClubcornerHistory} from "@/app/(admin)/dashboard/mitglieder/import-actions";
import type {ClubcornerHistoryEntry} from "@/lib/clubcorner/import-history";
import {SceDateTile} from "@/components/design-system/date/SceDateTile";
import s from "./MemberUpload.module.css";
export function ClubcornerImportHistory({tenantId}:{tenantId:string}){
 const [entries,setEntries]=useState<ClubcornerHistoryEntry[]>([]),[cursor,setCursor]=useState<string|null>(null),[status,setStatus]=useState("idle"),[timezone,setTimezone]=useState("UTC");
 async function load(more=false){
  setStatus("loading");
  try{const result=await readClubcornerHistory(tenantId,more&&cursor?cursor:undefined);if(!result.ok){setEntries([]);setCursor(null);setStatus("error");return;}if(!result.available){setEntries([]);setCursor(null);setStatus("unavailable");return;}setEntries(old=>more?[...old,...result.entries]:result.entries);setCursor(result.nextBefore);setTimezone(result.timezone??"UTC");setStatus("ready");}
  catch{setEntries([]);setCursor(null);setStatus("error");}
 }
 return <section className={s.box}><header><div><h2>Abgeschlossene Importe</h2><p>Personen- und Zuordnungszahlen ohne private Kontaktwerte.</p></div><button style={{minHeight:44}} type="button" disabled={status==="loading"} onClick={()=>void load()}>Importverlauf laden</button></header>
  {status==="loading"&&<p role="status">Importverlauf wird geladen.</p>}
  {status==="error"&&<p role="alert">Importverlauf nicht verfügbar. Leserechte für den Personenverlauf prüfen und erneut versuchen.</p>}
  {status==="unavailable"&&<p>Importverlauf ist in dieser Umgebung noch nicht verfügbar.</p>}
  {status==="ready"&&!entries.length&&<p>Keine abgeschlossenen Importe vorhanden.</p>}
  {entries.length>0&&<div>{entries.map(entry=><article key={entry.id} className="flex gap-3 border-t border-[var(--border)] py-3"><SceDateTile value={new Date(entry.createdAt)} fmtCfg={{locale:"de",timezone}} size="compact" decorative/><div className="min-w-0"><time dateTime={entry.createdAt}>{new Intl.DateTimeFormat("de",{timeZone:timezone,dateStyle:"medium",timeStyle:"short",hourCycle:"h23"}).format(new Date(entry.createdAt))}</time>
   <p>{entry.createdPeople} neue {entry.createdPeople===1?"Person":"Personen"} · {entry.matchedPeople} bestehende {entry.matchedPeople===1?"Person":"Personen"}</p>
   {entry.summary?<p>{entry.summary.memberships} neue Mitgliedschaften · {entry.summary.guardianPeople} neue Kontaktpersonen · {entry.summary.players} neue Kaderzuordnungen · {entry.summary.staff+entry.summary.functions} neue Funktionen · {entry.summary.contactFields} ergänzte Kontaktfelder</p>:<p>Weitere Zählwerte sind für diesen Import nicht vorhanden.</p>}
   {entry.heldCounts&&<p>{entry.heldCounts.people} Personen und {entry.heldCounts.players} Spielerregistrierungen zurückgestellt · nicht übernommen</p>}
   {Boolean(entry.heldCounts&&(entry.heldCounts.people+entry.heldCounts.players)>0)&&<ClubcornerHeldRecords tenantId={tenantId} runId={entry.id}/>}
  </div></article>)}</div>}
  {status==="ready"&&cursor&&<button style={{minHeight:44}} type="button" onClick={()=>void load(true)}>Weitere Importe laden</button>}
 </section>;
}
