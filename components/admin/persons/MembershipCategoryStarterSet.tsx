"use client";

import { useId, useRef, useState, type FormEvent } from "react";
import { Plus, X } from "lucide-react";
import {
  DEFAULT_MEMBERSHIP_COLOR, LEGACY_MEMBERSHIP_CLASSES, MAX_MEMBERSHIP_STARTER_TYPES,
  MEMBERSHIP_STARTER_TYPES, MEMBERSHIP_COLOR_PATTERN, membershipCategoryContrast, membershipCategoryPaint, parseMembershipStarterTypes, parseCategoryInput, type MembershipCategoryDraft,
  type LegacyMembershipClass,
} from "@/lib/people/membership-category-policy";
import type { CategoryRow } from "./MembershipCategoryManager";

const control = "min-h-11 min-w-0 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm";
type DraftRow = MembershipCategoryDraft & { key: number };

export function MembershipCategoryStarterSet({ onSaved, onCancel, onDenied }: {
  onSaved: (rows: CategoryRow[]) => void;
  onCancel: () => void;
  onDenied: () => void;
}) {
  const id = useId();
  const nextKey = useRef(MEMBERSHIP_STARTER_TYPES.length);
  const [draft, setDraft] = useState<DraftRow[]>(() => MEMBERSHIP_STARTER_TYPES.map((row, key) => ({ ...row, key })));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const payload = draft.map(({ name, colorHex, legacyType }) => ({ name, colorHex, legacyType }));
  const valid = parseMembershipStarterTypes(payload);
  const parsed = payload.map(row => parseCategoryInput(row));
  const rowErrors = payload.map((row, index) => !MEMBERSHIP_COLOR_PATTERN.test(row.colorHex)
    ? "Hex-Farbwert prüfen."
    : !parsed[index] ? "Eine gültige Bezeichnung erfassen."
    : parsed.some((other, otherIndex) => otherIndex !== index && other?.normalizedName === parsed[index]?.normalizedName)
      ? "Diese Bezeichnung ist bereits im Entwurf vorhanden." : null);

  function edit(key: number, patch: Partial<MembershipCategoryDraft>) {
    setDraft(rows => rows.map(row => row.key === key ? { ...row, ...patch } : row));
    setError("");
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!valid || busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/membership-categories", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "initialize", categories: payload }),
      });
      const data = await response.json().catch(() => null);
      if (response.status === 403) { onDenied(); return; }
      if (!response.ok) {
        setError(typeof data?.error === "string" ? data.error : "Die Einrichtung konnte nicht gespeichert werden.");
        return;
      }
      const rows: CategoryRow[] | undefined = data?.categories;
      if (!Array.isArray(rows) || rows.length !== valid.length ||
          rows.some(row => !row || typeof row.id !== "string" || !row.id || typeof row.updatedAt !== "string" || row.archivedAt !== null) ||
          new Set(rows.map(row => row.id)).size !== rows.length ||
          !valid.every(expected => rows.some(row => row.name === expected.name && row.colorHex === expected.colorHex && row.legacyType === expected.legacyType))) {
        setError("Speichern nicht bestätigt. Bitte Seite neu laden.");
        return;
      }
      onSaved(rows);
    } catch {
      setError("Die Einrichtung konnte nicht gespeichert werden. Bitte vor einem erneuten Versuch neu laden.");
    } finally { setBusy(false); }
  }

  return <form onSubmit={submit} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4" aria-labelledby={id}>
    <div>
      <h3 id={id} className="font-semibold">Eigene Mitgliedschaftstypen einrichten</h3>
      <p className="mt-1 text-sm text-[var(--text-2)]">Bezeichnungen, Grundtypen und Farben frei anpassen. Dies erstellt nur Typen, keine Mitgliedschaften oder Beiträge.</p>
    </div>
    <fieldset disabled={busy} className="min-w-0 space-y-2">
      <legend className="sr-only">Typen konfigurieren</legend>
      {draft.map((row, index) => <div key={row.key} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-end gap-2 border-b border-[var(--border)] pb-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,12rem)_auto]">
        <label className="col-span-2 grid min-w-0 gap-1 text-xs font-medium sm:col-span-1">
          Bezeichnung {index + 1}
          <input aria-invalid={Boolean(rowErrors[index])} required maxLength={80} className={control} value={row.name} onChange={event => edit(row.key, { name: event.target.value })} />
        </label>
        <label className="col-span-2 grid min-w-0 gap-1 text-xs font-medium sm:col-span-1">
          Grundtyp {index + 1}
          <select className={control} value={row.legacyType} onChange={event => edit(row.key, { legacyType: event.target.value as LegacyMembershipClass })}>
            {LEGACY_MEMBERSHIP_CLASSES.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        <label className="grid min-w-0 gap-1 text-xs font-medium">
          Farbe {index + 1}
          <span className="flex min-h-11 min-w-0 items-center gap-2 rounded-xl border border-[var(--border)] px-2">
            <input type="color" aria-label={`Farbe ${index + 1}`} className="size-9 shrink-0 cursor-pointer" value={membershipCategoryPaint(row.colorHex).backgroundColor} onChange={event => edit(row.key, { colorHex: event.target.value.toUpperCase() })} />
            <span className="min-w-0 break-all rounded-full px-2 py-1 text-xs font-semibold" style={membershipCategoryPaint(row.colorHex)}>{row.name.trim() || "Typ"}</span>
          </span>
          <input aria-label={`Hex-Farbwert ${index + 1}`} className={control} maxLength={7} value={row.colorHex}
            onChange={event => edit(row.key, { colorHex: event.target.value.toUpperCase() })} />
          <span className="text-xs text-[var(--muted)]">Kontrast {membershipCategoryContrast(row.colorHex).toFixed(1)}:1</span>
        </label>
        <button type="button" className="inline-flex size-11 items-center justify-center rounded-xl hover:bg-[var(--surface-2)] focus-visible:outline-2"
          aria-label={`Typ ${index + 1} aus Entwurf entfernen`} onClick={() => { setDraft(rows => rows.filter(item => item.key !== row.key)); setError(""); }}><X size={17} aria-hidden /></button>
        {rowErrors[index] && <p className="col-span-full text-xs text-[var(--sce-danger)]" role="alert">{rowErrors[index]}</p>}
      </div>)}
      <button type="button" className="fca-button-secondary min-h-11 gap-2" disabled={draft.length >= MAX_MEMBERSHIP_STARTER_TYPES}
        onClick={() => { const key = nextKey.current++; setDraft(rows => [...rows, { key, name: "", colorHex: DEFAULT_MEMBERSHIP_COLOR, legacyType: "OTHER" }]); setError(""); }}>
        <Plus size={16} aria-hidden /> Typ ergänzen
      </button>
    </fieldset>
    {!valid && <p role="status" className="text-sm text-[var(--text-2)]">Mindestens einen eindeutigen, gültigen Typ erfassen.</p>}
    {error && <p role="alert" className="rounded-lg border border-[var(--sce-danger-border)] bg-[var(--sce-danger-light)] p-3 text-sm text-[var(--sce-danger)]">{error}</p>}
    <div className="flex flex-wrap justify-end gap-2">
      <button type="button" className="fca-button-secondary min-h-11" disabled={busy} onClick={onCancel}>Abbrechen</button>
      <button type="submit" className="fca-button-primary min-h-11" disabled={!valid || busy}>{busy ? "Speichert…" : `${draft.length} ${draft.length === 1 ? "Typ" : "Typen"} erstellen`}</button>
    </div>
  </form>;
}
