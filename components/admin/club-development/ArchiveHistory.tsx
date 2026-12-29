"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { journal } from "@/lib/club-development/journal";
import { reopen } from "./reopen";

const labels: Record<string,string> = {
  CLOSED:"Abgeschlossen", REOPENED:"Wieder geöffnet", INSERT:"Erstellt", UPDATE:"Geändert", DELETE:"Gelöscht",
  RELATION_INSERT:"Hinzugefügt", RELATION_DELETE:"Entfernt", RELATION_UPDATE:"Aktualisiert", BACKLOG_CHANGED:"Backlog geändert", ORDER_CHANGED:"Reihenfolge geändert",
};

export default function ArchiveHistory({kind,id,locked,ancestorLocked=false,allowed,entries}:{
  kind:"ClubStrategy"|"Target"|"Task"; id:string; locked:boolean; ancestorLocked?:boolean; allowed:boolean;
  entries:Awaited<ReturnType<typeof journal>>;
}) {
  const router=useRouter();
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState(false);
  const [reason,setReason]=useState("");
  if (!locked && !ancestorLocked && !entries.length) return null;
  return <div className="my-4 space-y-3 rounded-xl border border-[var(--border)] p-4 text-sm">
    {ancestorLocked ? <p className="font-semibold">
      {kind === "Target" ? "Schreibgeschützt · Zuerst die Strategie wieder öffnen." : "Schreibgeschützt · Zuerst den übergeordneten Eintrag prüfen."}
    </p> : locked && <p className="font-semibold">Abgeschlossen · Schreibgeschützt</p>}
    {locked && !ancestorLocked && allowed && <details>
      <summary className="cursor-pointer font-semibold">Wieder öffnen</summary>
      <form className="mt-3 space-y-2" onSubmit={async event=>{
        event.preventDefault();
        if (busy || !reason.trim()) return;
        setBusy(true);setError(false);
        try {
          if (await reopen({kind,id,reason: reason.trim()})) router.refresh();
          else setError(true);
        } catch {setError(true);} finally {setBusy(false);}
      }}>
        <label>Begründung für den Verlauf<textarea className="block w-full rounded-lg border p-2" name="reason" required maxLength={500} value={reason} disabled={busy} onChange={event => { setReason(event.target.value); setError(false); }}/></label>
        <button className="rounded-lg bg-[#994415] px-4 py-2 text-white" disabled={busy || !reason.trim()}>Wieder öffnen</button>
        {error && <p role="alert">Öffnen fehlgeschlagen. Bitte Begründung, Berechtigung und übergeordnete Einträge prüfen.</p>}
      </form>
    </details>}
    <details><summary className="cursor-pointer">Verlauf · {entries.length}</summary>
      <ol className="divide-y">{entries.map(e=><li key={e.id} className="break-words py-3">
        <strong>{labels[e.action]??e.action}</strong> · {e.by} · {new Date(e.at).toLocaleString("de-CH",{timeZone:"Europe/Zurich"})}
        {e.note && <p>{e.note}</p>}</li>)}</ol>
    </details>
  </div>;
}
