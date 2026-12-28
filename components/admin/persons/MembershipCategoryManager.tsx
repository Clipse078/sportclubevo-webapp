"use client";

import { useState, type FormEvent } from "react";
import { Archive, Pencil, Plus, RotateCcw, X } from "lucide-react";
import { MembershipCategoryReview } from "./MembershipCategoryReview";
import { MembershipCategoryStarterSet } from "./MembershipCategoryStarterSet";
import { DEFAULT_MEMBERSHIP_COLOR, LEGACY_MEMBERSHIP_CLASSES, membershipCategoryPaint, parseCategoryInput, type LegacyMembershipClass } from "@/lib/people/membership-category-policy";

export type CategoryRow = {
  id: string; name: string; colorHex: string; legacyType: LegacyMembershipClass;
  archivedAt: string | null; updatedAt: string;
};

const control = "min-h-11 min-w-0 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm";
const initialForm = { name: "", colorHex: DEFAULT_MEMBERSHIP_COLOR, legacyType: "OTHER" as LegacyMembershipClass };

export function MembershipCategoryPill({ name, colorHex }: { name: string; colorHex: string }) {
  return <span className="inline-flex max-w-full items-center rounded-full border border-black/15 px-2.5 py-1 text-xs font-semibold [overflow-wrap:anywhere]" style={membershipCategoryPaint(colorHex)}>{name}</span>;
}

export default function MembershipCategoryManager({ initialCategories, canManage }: { initialCategories: CategoryRow[]; canManage: boolean }) {
  const [categories, setCategories] = useState(initialCategories);
  const [editing, setEditing] = useState<CategoryRow | "new" | null>(null);
  const [form, setForm] = useState(initialForm);
  const [showArchived, setShowArchived] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [showStarter, setShowStarter] = useState(false);
  const [denied, setDenied] = useState(false);
  const canEdit = canManage && !denied;
  const starterOpen = canEdit && showStarter && categories.length === 0;

  function open(row: CategoryRow | "new") {
    setEditing(row);
    setForm(row === "new" ? initialForm : { name: row.name, colorHex: row.colorHex, legacyType: row.legacyType });
    setError("");
    setNotice("");
  }

  async function save(payload: Record<string, unknown>, method: "POST" | "PATCH") {
    if (!canEdit || busy) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/membership-categories", {
        method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
      });
      const data = await response.json().catch(() => null);
      if (response.status === 403) { setDenied(true); setEditing(null); setError("Keine Berechtigung zur Verwaltung von Mitgliedschaftstypen."); return; }
      if (!response.ok || !data?.category) throw new Error(data?.error ?? "Änderung konnte nicht gespeichert werden.");
      const category: CategoryRow = data.category;
      setCategories(current => [...current.filter(row => row.id !== category.id), category]);
      setEditing(null);
      setNotice("Gespeichert.");
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Änderung konnte nicht gespeichert werden.");
    } finally { setBusy(false); }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!editing || !parseCategoryInput(form)) { setError("Name und Farbe prüfen."); return; }
    const values = { name: form.name, colorHex: form.colorHex };
    if (editing === "new") await save({ ...values, legacyType: form.legacyType }, "POST");
    else await save({ ...values, action: "edit", id: editing.id, version: editing.updatedAt }, "PATCH");
  }

  const activeCount = categories.filter(row => !row.archivedAt).length;
  const rows = categories.filter(row => showArchived || !row.archivedAt)
    .sort((a, b) => Number(Boolean(a.archivedAt)) - Number(Boolean(b.archivedAt)) || a.name.localeCompare(b.name, "de-CH"));
  return <section className="space-y-4" aria-labelledby="category-title">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 id="category-title" className="text-base font-semibold">{activeCount} aktive Mitgliedschaftstypen</h2>
        <p className="text-xs text-[var(--text-2)]">Eigene Bezeichnungen und Farben; unabhängig von Zugriffsrechten und Beiträgen.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" role="switch" aria-checked={showArchived}
          onClick={() => setShowArchived(current => !current)}
          className="fca-button-secondary min-h-11 gap-2">
          <span className={`inline-flex h-5 w-9 items-center rounded-full ${showArchived ? "bg-[var(--sce-primary)]" : "bg-[var(--border-strong)]"}`} aria-hidden>
            <span className={`size-4 rounded-full bg-white shadow ${showArchived ? "translate-x-[18px]" : "translate-x-0.5"}`} />
          </span> Archivierte anzeigen
        </button>
        {canEdit && <button type="button" className="fca-button-primary min-h-11 gap-2" onClick={() => open("new")} disabled={busy || starterOpen}><Plus size={16} aria-hidden/> Typ hinzufügen</button>}
      </div>
    </div>
    {editing && canEdit && <form onSubmit={submit} className="space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{editing === "new" ? "Neuer Mitgliedschaftstyp" : "Mitgliedschaftstyp bearbeiten"}</h3>
        <button type="button" className="inline-flex size-11 items-center justify-center rounded-xl focus-visible:outline-2" onClick={() => setEditing(null)} disabled={busy} aria-label="Bearbeitung schliessen"><X size={17}/></button>
      </div>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] sm:items-end">
        <label className="grid min-w-0 gap-1 text-xs font-medium">Bezeichnung
          <input autoFocus required maxLength={80} className={control} placeholder="z. B. Kinderfussball" value={form.name} onChange={event => setForm(current => ({ ...current, name: event.target.value }))}/>
        </label>
        <label className="grid min-w-0 gap-1 text-xs font-medium">Grundtyp
          <select className={control} value={form.legacyType} disabled={editing !== "new"} onChange={event => setForm(current => ({ ...current, legacyType: event.target.value as LegacyMembershipClass }))}>
            {LEGACY_MEMBERSHIP_CLASSES.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
          </select>
        </label>
        <label className="grid gap-1 text-xs font-medium">Farbe
          <span className="flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] px-2"><input type="color" className="size-9 cursor-pointer" value={form.colorHex} onChange={event => setForm(current => ({ ...current, colorHex: event.target.value }))}/><span className="tabular-nums">{form.colorHex.toUpperCase()}</span></span>
        </label>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2"><span className="text-xs text-[var(--text-2)]">Vorschau</span><MembershipCategoryPill name={form.name.trim() || "Mitgliedschaft"} colorHex={form.colorHex}/></div>
        <div className="flex gap-2">
          <button type="button" className="fca-button-secondary min-h-11" onClick={() => setEditing(null)} disabled={busy}>Abbrechen</button>
          <button type="submit" className="fca-button-primary min-h-11" disabled={busy || !parseCategoryInput(form)}>{busy ? "Speichert…" : "Speichern"}</button>
        </div>
      </div>
      {editing !== "new" && <p className="text-xs text-[var(--text-2)]">Der Grundtyp bleibt für bestehende Mitgliedschaften und spätere Beitragszuordnungen unverändert.</p>}
    </form>}
    {starterOpen && <MembershipCategoryStarterSet
      onCancel={() => setShowStarter(false)}
      onSaved={rows => { setCategories(rows); setShowStarter(false); setNotice("Mitgliedschaftstypen erstellt."); }}
      onDenied={() => { setShowStarter(false); setDenied(true); setError("Keine Berechtigung zur Einrichtung von Mitgliedschaftstypen."); }}
    />}
    {error && <p role="alert" className="rounded-lg border border-[var(--sce-danger-border)] bg-[var(--sce-danger-light)] p-3 text-sm text-[var(--sce-danger)]">{error}</p>}
    {notice && <p role="status" className="text-sm text-[var(--sce-success)]">{notice}</p>}
    {!starterOpen && <div className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
      {rows.length === 0 ? <div className="p-6 text-sm text-[var(--text-2)]">Noch keine eigenen Typen. Bestehende Grundtypen bleiben verfügbar.
          {canEdit && categories.length === 0 && !editing && <div className="mt-3"><button type="button" className="fca-button-secondary min-h-11" disabled={busy} onClick={() => { setShowStarter(true); setNotice(""); setError(""); }}>Mit Vorschlägen starten</button></div>}
        </div> :
        rows.map(row => <div key={row.id} className="flex min-w-0 items-center gap-3 px-4 py-2.5">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
            <MembershipCategoryPill name={row.name} colorHex={row.colorHex}/>
            <span className="text-xs text-[var(--text-2)] sm:ml-auto">{LEGACY_MEMBERSHIP_CLASSES.find(item => item.value === row.legacyType)?.label}</span>
            {row.archivedAt && <span className="rounded-lg bg-[var(--surface-2)] px-2 py-1 text-xs text-[var(--text-2)]">Archiviert</span>}
          </div>
          {canEdit && <div className="flex shrink-0 gap-1">
            <button type="button" title="Bearbeiten" aria-label={row.name + " bearbeiten"} className="inline-flex size-11 items-center justify-center rounded-xl hover:bg-[var(--surface-2)] focus-visible:outline-2" disabled={busy} onClick={() => open(row)}><Pencil size={16} aria-hidden/></button>
            <button type="button" title={row.archivedAt ? "Wiederherstellen" : "Archivieren – bestehende Mitgliedschaften bleiben erhalten"} aria-label={row.name + (row.archivedAt ? " wiederherstellen" : " archivieren")} className="inline-flex size-11 items-center justify-center rounded-xl hover:bg-[var(--surface-2)] focus-visible:outline-2" disabled={busy || editing !== null} onClick={() => void save({ action: row.archivedAt ? "restore" : "archive", id: row.id, version: row.updatedAt }, "PATCH")}>{row.archivedAt ? <RotateCcw size={16} aria-hidden/> : <Archive size={16} aria-hidden/>}</button>
          </div>}
        </div>)}
    </div>}
    {canEdit && <MembershipCategoryReview key={categories.map(row => row.updatedAt).join(":")} />}
    <p className="text-xs text-[var(--text-2)]">Archivierte Typen bleiben mit ihren bisherigen Mitgliedschaften verknüpft. Keine Beitragsrechnung wird ausgelöst.</p>
  </section>;
}
