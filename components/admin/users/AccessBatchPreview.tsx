"use client";

import { useState } from "react";
import { accessTemplates, features, templateDraft } from "@/lib/permissions/access-matrix";
import { readAccessMatrix } from "@/lib/permissions/access-matrix-actions";
import type { PermissionKey } from "@/lib/permissions/permissions";
import styles from "./AccessMatrix.module.css";

type Person = { userId: string; name: string; email: string };
type Row = { person: Person; text: string; revision?: string };
type Props = {
  users: Person[];
  tenantId: string;
  onReview: (person: Person, revision: string, keys: readonly PermissionKey[]) => void;
};

export default function AccessBatchPreview({ users, tenantId, onReview }: Props) {
  const [index, setIndex] = useState(0);
  const [ids, setIds] = useState<string[]>([]);
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false);
  const template = accessTemplates[index];
  const people = users.filter(person => ids.includes(person.userId));

  async function preview() {
    if (busy || !people.length) return;
    setBusy(true);
    setRows([]);
    const result: Row[] = [];
    // Each request uses the existing server gate. Retain only the visible delta.
    for (const person of people) {
      const unavailable = { person, text: "Nicht verfügbar" };
      try {
        const response = await readAccessMatrix(tenantId, person.userId);
        if ("error" in response || response.review.tenantId !== tenantId ||
            response.review.userId !== person.userId) {
          result.push(unavailable);
          continue;
        }
        const review = response.review;
        if (review.role !== "USER" || !review.editable.length) {
          result.push({ person, text: "Geschütztes Konto" });
          continue;
        }
        const missing = template.keys.filter(key => !review.current.includes(key));
        const next = templateDraft(review, review.current, template.keys);
        if (!missing.length) result.push({ person, text: "Bereits vorhanden" });
        else if (!next) result.push({ person, text: "Vorlage gesperrt" });
        else result.push({ person, revision: review.revision,
          text: "Neu lesen: " + missing.map(key => features.find(f => f.read === key)?.name).join(", ") });
      } catch {
        result.push(unavailable);
      }
    }
    setRows(result);
    setBusy(false);
  }

  return <details className={styles.group}>
    <summary>Vorlage für mehrere Personen prüfen</summary>
    <p>Nur Vorschau. Änderungen werden pro Person geprüft und gespeichert.</p>
    <label className={styles.search}>
      <select aria-label="Leserechte auswählen" style={{ width: "100%", minWidth: 0 }}
        disabled={busy} value={index} onChange={e => { setRows([]); setIndex(Number(e.target.value)); }}>
        {accessTemplates.map((item, i) => <option value={i} key={item.name}>{item.name}</option>)}
      </select>
    </label>
    <label className={styles.search}>
      <select aria-label="Person hinzufügen" value="" disabled={busy} style={{ width: "100%", minWidth: 0 }}
        onChange={e => { if (e.target.value) { setIds([...ids, e.target.value]); setRows([]); } }}>
        <option value="">Person hinzufügen</option>
        {users.filter(p => !ids.includes(p.userId)).map(p =>
          <option key={p.userId} value={p.userId}>{p.name} · {p.email}</option>)}
      </select>
    </label>
    {people.map(person => <div key={person.userId}>
      <strong>{person.name}</strong><small style={{ display: "block", overflowWrap: "anywhere" }}>{person.email}</small>
      <button type="button" disabled={busy} aria-label={person.name + " aus Auswahl entfernen"}
        onClick={() => { setIds(ids.filter(id => id !== person.userId)); setRows([]); }}>Entfernen</button>
    </div>)}
    <button type="button" disabled={!people.length || busy} onClick={() => void preview()}>
      {busy ? "Prüfung läuft …" : "Vorschau erstellen"}
    </button>
    {rows.length > 0 && <p role="status">{rows.filter(r => r.revision).length} von {rows.length} mit Änderungen</p>}
    {rows.map(({ person, text, revision }) => <div key={person.userId}>
      <strong>{person.name}</strong><small style={{ display: "block", overflowWrap: "anywhere" }}>{person.email}</small>
      <p>{text}</p>
      {revision && <button type="button" aria-label={person.name + " einzeln prüfen"}
        onClick={() => {
          setRows(current => current.filter(row => row.person.userId !== person.userId));
          onReview(person, revision, template.keys);
        }}>Einzeln prüfen</button>}
    </div>)}
  </details>;
}
