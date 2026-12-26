"use client";

import { useState } from "react";
import { features, type Review } from "@/lib/permissions/access-matrix";
import { temporaryReadAction } from "@/lib/permissions/temporary-read-action";
import styles from "./AccessMatrix.module.css";

export default function TemporaryReadEditor({ review, name, onClose, onSaved }: {
  review: Review; name: string; onClose: () => void; onSaved: () => void;
}) {
  const [key, setKey] = useState("");
  const [duration, setDuration] = useState(1);
  const [plan, setPlan] = useState<{ revision: string; expiresAt: string }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const available = features.filter(f => review.editable.includes(f.read) && review.installed.includes(f.read) &&
    !review.current.includes(f.read) && !review.individual.includes(f.read));
  const selected = available.find(f => f.read === key);
  if (!review.temporaryReads || review.role !== "USER") return null;
  async function submit() {
    if (pending || !selected) return;
    setPending(true);
    setError("");
    const expiresAt = plan?.expiresAt ?? new Date(Date.now() + duration * 3600000).toISOString();
    try {
      const result = await temporaryReadAction(review.tenantId, review.userId, key, expiresAt, plan?.revision ?? null);
      if (!plan && result.status === "preview" && result.key === key && result.expiresAt === expiresAt) {
        setPlan(result);
      } else if (plan && result.status === "issued") {
        onSaved();
      } else {
        setPlan(undefined);
        setError(result.status === "unconfirmed" ? "Speicherung unklar. Bitte neu laden." :
          "Zugriff nicht verfügbar. Bitte Auswahl und Berechtigungen prüfen.");
      }
    } catch {
      setPlan(undefined);
      setError("Speicherung unklar. Bitte neu laden.");
    } finally { setPending(false); }
  }
  return <div className={styles.summary}>
    <h2>Befristetes Leserecht</h2>
    <p>{name} · Vereinsweit · Nur Lesen</p>
    {plan ? <>
      <strong>{selected?.name}</strong>
      <p>Gültig bis {new Intl.DateTimeFormat("de-CH", { dateStyle: "medium", timeStyle: "long",
        timeZone: "Europe/Zurich" }).format(new Date(plan.expiresAt))} (Zürich)</p>
    </> : available.length ? <>
      <label className={styles.search}>
        <select aria-label="Lesebereich" disabled={pending} value={key} onChange={e => setKey(e.target.value)}>
          <option value="">Bereich auswählen</option>
          {available.map(f => <option key={f.read} value={f.read}>{f.name}</option>)}
        </select>
      </label>
      <label className={styles.search}>
        <select aria-label="Dauer" disabled={pending} value={duration} onChange={e => setDuration(Number(e.target.value))}>
          <option value={1}>1 Stunde</option><option value={24}>24 Stunden</option><option value={168}>7 Tage</option>
        </select>
      </label>
    </> : <p>Keine weiteren Leserechte verfügbar.</p>}
    {error && <p role="alert">{error}</p>}
    <button type="button" disabled={pending} onClick={onClose}>Abbrechen</button>
    {selected && <button type="button" className={styles.primary} disabled={pending} onClick={() => void submit()}>
      {plan ? "Leserecht bestätigen" : "Leserecht prüfen"}
    </button>}
  </div>;
}
