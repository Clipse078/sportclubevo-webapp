"use client";
import {useState} from "react";
import {NativeSwitch} from "@/components/ui/SwitchToggle";
import type {OrderRule} from "./order-rule";
export function OrderRuleFields({rule}:{rule:OrderRule|null}){
  const [enabled,setEnabled]=useState(Boolean(rule));
  return <>
    <input type="hidden" name="catalogVisible" value={enabled?"enabled":"disabled"}/>
    <label className="flex min-h-11 items-center gap-3"><NativeSwitch checked={enabled} onChange={e=>setEnabled(e.target.checked)}/>Für Trainer im eigenen Team-Katalog veröffentlichen</label>
    {enabled&&<label className="block">Maximale Menge je Warenkorb<input name="catalogLimit" aria-label="Maximale Menge je Warenkorb" type="number" min={1} max={1000} step={1} required defaultValue={rule?.limit??1} className="mt-1 block min-h-11 w-full max-w-xs rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-base"/></label>}
    <p className="text-sm text-[var(--text-2)]">Nur aktive Trainer ihrer eigenen aktuellen Team-Saison. Artikelname, Kategorie und freie Menge werden angezeigt. Private Notizen, Lagerort und Personen bleiben geschützt. Kein Budget oder Kaufauftrag.</p>
  </>;
}
