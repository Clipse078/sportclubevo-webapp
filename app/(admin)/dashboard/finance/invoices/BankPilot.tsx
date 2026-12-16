"use client";
import {useState} from "react";
import { Landmark, CheckCircle2 } from "lucide-react";
import {changePilot,pilotStatus} from "./pilot-actions";
import {clubState} from "@/lib/finance/invoicing/pilot-labels";
import s from "./invoices.module.css";

type Pilot = Awaited<ReturnType<typeof pilotStatus>>;

export function BankPilot({ tenantId, initial }: { tenantId: string; initial: Pilot | null }) {
  const [data,set]=useState(initial);
  const [busy,wait]=useState(false);
  const [error,fail]=useState(!initial);
  async function retry() {
    wait(true);
    try { set(await pilotStatus(tenantId)); fail(false); }
    catch { fail(true); }
    finally { wait(false); }
  }
  async function update(request:boolean) {
    wait(true);fail(false);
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
      {data.state && <strong role="status"><CheckCircle2 size={16} aria-hidden/>{clubState[data.state as keyof typeof clubState]}</strong>}
      <p>{data.state ? "SCE prüft, ob ein automatischer Abruf für Ihren Verein möglich ist. Bis dahin können Sie Auszüge per Datei abgleichen." :
        "Automatischer Abruf noch nicht verfügbar. SCE kann die Anbindung für Ihren Verein prüfen. Dafür sind keine Kontodaten nötig."}</p>
      <small>Die Anfrage an SCE erteilt keinen Bankzugriff.</small>
    </div>
    <div className={s.actions}>
      {!data.state && <a href="#auszug">Auszug importieren</a>}
      <button type="button" disabled={busy} className={data.state?undefined:s.primary} onClick={()=>update(!data.state)}>
        {busy?"Bitte warten …":data.state?"Anfrage zurückziehen":"Anbindung anfragen"}
      </button>
    </div>
  </div>;
  return data.recommended||data.state ? content : <details className={s.guide}><summary>Raiffeisen-Anbindung anfragen</summary>{content}</details>;
}
