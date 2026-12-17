"use client";
import {useState} from "react";
import { Landmark, Clock3 } from "lucide-react";
import {changePilot,pilotStatus} from "./pilot-actions";
import {clubState} from "@/lib/finance/invoicing/pilot-labels";
import s from "./invoices.module.css";

type Pilot = Awaited<ReturnType<typeof pilotStatus>>;

export function BankPilot({ tenantId, initial }: { tenantId: string; initial: Pilot | null }) {
  const [data,set]=useState(initial);
  const [confirm,ask]=useState(false);
  const [busy,wait]=useState(false);
  const [error,fail]=useState(!initial);
  async function retry() {
    ask(false);wait(true);
    try { set(await pilotStatus(tenantId)); fail(false); }
    catch { fail(true); }
    finally { wait(false); }
  }
  async function update(request:boolean) {
    ask(false);wait(true);fail(false);
    try {set(await changePilot(tenantId,request))}
    catch {fail(true)}
    finally {wait(false)}
  }
  if(error)return <div className={s.guide} role="alert">Anfragestatus nicht verfügbar.
    <button type="button" disabled={busy} onClick={retry}>{busy ? "Prüfung läuft …" : "Erneut prüfen"}</button></div>;
  if(!data || data.available)return null;
  const content=<div className={s.pilot}>
    <div>
      <h2><Landmark size={19} aria-hidden/> Raiffeisen · {data.name}</h2>
      {data.state && <strong role="status"><Clock3 size={16} aria-hidden/>{clubState[data.state as keyof typeof clubState]}</strong>}
      <p>{data.state === "WAITING" ? "Die Antwort von Raiffeisen steht noch aus. Sie müssen nichts unternehmen."
        : data.state === "REVIEW" ? "SCE prüft die technischen Voraussetzungen. Sie müssen nichts unternehmen."
        : data.state ? "Ihre Anfrage liegt bei SCE. Sie können Kontoauszüge bereits per Datei abgleichen."
        : "SCE prüft auf Anfrage, ob ein automatischer Abruf möglich ist. Dazu brauchen Sie keine Kontodaten."}</p>
      <small>Die Anfrage an SCE erteilt keinen Bankzugriff.</small>
    </div>
    <div className={s.actions}>
      {confirm ? <>
        <span role="alert">Anfrage für {data.name} wirklich zurückziehen?</span>
        <button type="button" onClick={()=>ask(false)}>Beibehalten</button>
        <button type="button" disabled={busy} onClick={()=>update(false)}>Zurückziehen bestätigen</button>
      </> : <>
        <a href="#auszug">Auszug importieren</a>
        {data.state && <button type="button" disabled={busy} onClick={retry}>Status prüfen</button>}
        <button type="button" disabled={busy} className={data.state?s.withdraw:s.primary}
          onClick={()=>data.state ? ask(true) : update(true)}>
          {busy?"Bitte warten …":data.state?"Anfrage zurückziehen":"Anbindung anfragen"}
        </button>
      </>}
    </div>
  </div>;
  return data.recommended||data.state ? content : <details className={s.guide}><summary>Raiffeisen-Anbindung anfragen</summary>{content}</details>;
}
