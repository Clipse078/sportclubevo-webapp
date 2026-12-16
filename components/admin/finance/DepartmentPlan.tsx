"use client";

import { useState } from "react";
import { ChevronDown, Plus, Trash2 } from "lucide-react";
import s from "./budgetReview.module.css";

type Entry = { name: string; amount: string };

function minor(value: string) {
  const raw = value.trim().replace(",", ".");
  const clean = /^\d{1,3}(?:['’]\d{3})+(?:\.\d{1,2})?$/.test(raw) ? raw.replace(/['’]/g, "") : raw;
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(clean)) return null;
  return Math.round(Number(clean) * 100);
}

export function DepartmentPlan({ expenses, currency, locale, version }: {
  expenses: number; currency: string; locale: string; version: string;
}) {
  const [rows, setRows] = useState<Entry[]>([{name:"", amount:""}]);
  const [editing, setEditing] = useState<number | null>(null);
  const [error, setError] = useState("");
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const money = (n:number) => format.format(n/100) + " " + currency;
  const amounts = rows.map(row => minor(row.amount));
  const names = rows.map(row => row.name.trim().toLocaleLowerCase());
  const duplicate = new Set(names.filter(Boolean)).size !== names.filter(Boolean).length;
  const valid = !duplicate && amounts.every(n => n !== null) && names.every(Boolean);
  const remaining = expenses - amounts.reduce<number>((total,n)=>total+(n??0),0);
  function change(index: number, patch: Partial<Entry>) {
    setRows(rows.map((row,i)=>i===index?{...row,...patch}:row));
    setError("");
  }
  async function open(file:File) {
    try {
      if (file.size > 65536) throw Error();
      const data = JSON.parse(await file.text());
      if (data.version !== version || data.currency !== currency || !Array.isArray(data.rows) ||
        !data.rows.length || data.rows.length > 100 || !data.rows.every((r:Entry) =>
          typeof r?.name === "string" && r.name.length <= 90 && typeof r.amount === "string" &&
          r.amount.length <= 16 && minor(r.amount) !== null)) throw Error();
      if (rows.some(r=>r.name || r.amount) && !window.confirm("Aktuelle Aufteilung ersetzen?")) return;
      setRows(data.rows.map(({name,amount}:Entry)=>({name,amount})));
      setError("");
    } catch { setError("Bitte eine gültige Aufteilung dieser Budgetversion wählen."); }
  }
  return <details className={s.plan}>
    <summary><ChevronDown aria-hidden size={18}/> Ausgaben nach Abteilung <span>{money(expenses)}</span></summary>
    <p>Planung auf diesem Gerät. Als Datei sichern und wieder öffnen. Die Aufteilung ändert das Vereinsbudget nicht.</p>
    {rows.map((row,i)=>{
      const value = amounts[i];
      const share = expenses > 0 && value != null ? value / expenses : null;
      return <div key={i} className={s.row}>
        <input aria-label={"Abteilung " + (i+1)} placeholder="Abteilung" maxLength={90} value={row.name} onChange={e=>change(i,{name:e.target.value})}/>
        <input aria-label={"Betrag " + (i+1) + " in " + currency} inputMode="decimal" placeholder={"0 " + currency} maxLength={16} value={editing===i || value==null ? row.amount : new Intl.NumberFormat("de-CH",{maximumFractionDigits:2}).format(value/100)} onFocus={()=>setEditing(i)} onBlur={()=>setEditing(null)} aria-invalid={!!row.amount && value===null} onChange={e=>change(i,{amount:e.target.value})}/>
        <span>{share == null ? "—" : format.format(share*100)+" %"}</span>
        <button type="button" aria-label={"Abteilung " + (i+1) + " entfernen"} onClick={()=>setRows(rows.length===1?[{name:"",amount:""}]:rows.filter((_,j)=>j!==i))}><Trash2 size={16} aria-hidden /></button>
        <div aria-hidden className={s.track}><span style={{width: Math.min(100,(share??0)*100)+"%"}} /></div>
      </div>;
    })}
    <div role="status" className={remaining < 0?s.negative:remaining===0&&valid?s.positive:undefined}>
      {duplicate ? "Abteilungen bitte eindeutig benennen." : rows.some((r,i)=>r.amount && amounts[i]===null)
        ? "Betrag mit maximal zwei Nachkommastellen eingeben."
        : remaining<0 ? "Über Budget · "+money(-remaining) : remaining===0&&valid ? "Vollständig verteilt" : "Noch zu verteilen · "+money(remaining)}
    </div>
    <div className={s.actions}>
      <button type="button" disabled={rows.length>=100} onClick={()=>setRows([...rows,{name:"",amount:""}])}><Plus size={16} aria-hidden/> Abteilung</button>
      {valid && <a href={"data:application/json;charset=utf-8,"+encodeURIComponent(JSON.stringify({version,currency,rows}))} download="Abteilungen.json">Datei sichern</a>}
      <label>Datei öffnen<input type="file" accept=".json" onChange={e=>{const file=e.target.files?.[0];e.target.value="";if(file)void open(file);}} /></label>
    </div>
    {error && <p role="alert">{error}</p>}
  </details>;
}
