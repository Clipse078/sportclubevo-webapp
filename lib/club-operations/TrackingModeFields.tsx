"use client";
import {useState} from "react";
import {trackingLabels,type TrackingMode} from "./inventory-tracking";
const input="block w-full min-h-11 mt-1 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base";
export function TrackingModeFields(){
  const [mode,setMode]=useState<TrackingMode>("quantity");
  return <>
    <label>Bestandsart<select aria-label="Bestandsart" name="trackingMode" value={mode} onChange={e=>setMode(e.target.value as TrackingMode)} className={input}>
      {Object.entries(trackingLabels).map(([key,label])=><option key={key} value={key}>{label}</option>)}
    </select></label>
    {mode==="serialized"&&<label>Seriennummer<input aria-label="Seriennummer" required name="serialNumber" className={input} maxLength={64} autoCapitalize="characters"/><span className="text-xs text-[var(--text-2)]">Ein physischer Gegenstand je Serienartikel; Bestand 0 oder 1.</span></label>}
    {mode==="consumable"&&<p className="self-end text-xs text-[var(--text-2)]">Verbrauch wird direkt ausgebucht, ohne Rückgabefrist oder Ausleihe.</p>}
  </>;
}
