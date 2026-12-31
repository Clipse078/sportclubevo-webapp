"use client";

import { lazy, Suspense, useState, type FormEvent } from "react";
import { Archive, Pencil, Plus, RotateCcw, X } from "lucide-react";
import { MembershipCategoryReview } from "./MembershipCategoryReview";

import { DEFAULT_MEMBERSHIP_COLOR, LEGACY_MEMBERSHIP_CLASSES, membershipCategoryPaint, membershipCategoryContrast, MEMBERSHIP_COLOR_PRESETS, parseCategoryInput, type LegacyMembershipClass } from "@/lib/people/membership-category-policy";

// Empty-catalogue setup opens only on explicit intent.
const MembershipCategoryStarterSet = lazy(() => import("./MembershipCategoryStarterSet").then(module => ({ default: module.MembershipCategoryStarterSet })));

export type CategoryRow = {
  id: string; name: string; colorHex: string; legacyType: LegacyMembershipClass;
  archivedAt: string | null; updatedAt: string;
};

const control = "min-h-11 min-w-0 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm";
const initialForm = { name: "", colorHex: DEFAULT_MEMBERSHIP_COLOR, legacyType: "OTHER" as LegacyMembershipClass };

export function MembershipCategoryPill({ name, colorHex }: { name: string; colorHex: string }) {
  return <span className="inline-flex max-w-full items-center rounded-full border border-black/15 px-2.5 py-1 text-xs font-semibold [overflow-wrap:anywhere]" style={membershipCategoryPaint(colorHex)}>{name}</span>;
}

export default function MembershipCategoryManager({ initialCategories, canManage, initialUsage }: { initialCategories: CategoryRow[]; canManage: boolean; initialUsage?: Record<string, number> }) {
  const [categories, setCategories] = useState(initialCategories);
  const [editing, setEditing] = useState<CategoryRow | "new" | null>(null);
  const [form, setForm] = useState(initialForm);
  const [showArchived, setShowArchived] = useState(false);
  const [query, setQuery] = useState("");
  const [lifecycle, setLifecycle] = useState<CategoryRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [showStarter, setShowStarter] = useState(false);
  const [denied, setDenied] = useState(false);
  const canEdit = canManage && !denied;
  const starterOpen = canEdit && showStarter && categories.length === 0;

  function open(row: CategoryRow | "new") {
    setLifecycle(null);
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
      if (response.status === 403) { setDenied(true); setEditing(null); setLifecycle(null); setError("Keine Berechtigung zur Verwaltung von Mitgliedschaftstypen."); return; }
      if (!response.ok || !data?.category) throw new Error(data?.error ?? "Änderung konnte nicht gespeichert werden.");
      const category: CategoryRow = data.category;
      setCategories(current => [...current.filter(row => row.id !== category.id), category]);
      setEditing(null);
      setLifecycle(null);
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
  const search = query.trim().toLocaleLowerCase("de-CH");
  const rows = categories.filter(row => (showArchived || !row.archivedAt) &&
      (!search || [row.name, LEGACY_MEMBERSHIP_CLASSES.find(item => item.value === row.legacyType)?.label ?? ""].some(value => value.toLocaleLowerCase("de-CH").includes(search))))
    .sort((a, b) => Number(Boolean(a.archivedAt)) - Number(Boolean(b.archivedAt)) || a.name.localeCompare(b.name, "de-CH"));
  const usageVisible = canEdit && initialUsage !== undefined;
  const number = new Intl.NumberFormat("de-CH");
  return <section className="space-y-4" aria-labelledby="category-title">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 id="category-title" className="text-base font-semibold">{activeCount} aktive Mitgliedschaftstypen</h2>
        <p className="text-xs text-[var(--text-2)]">Eigene Bezeichnungen und Farben; unabhängig von Zugriffsrechten und Beiträgen. {categories.length - activeCount} archiviert.</p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" role="switch" aria-checked={showArchived}
          onClick={() => setShowArchived(current => !current)}
          className="fca-button-secondary min-h-11 gap-2">
          <span className={`inline-flex h-5 w-9 items-center rounded-full ${showArchived ? "bg-[var(--sce-primary)]" : "bg-[var(--border-strong)]"}`} aria-hidden>
            <span className={`size-4 rounded-full bg-white shadow ${showArchived ? "translate-x-[18px]" : "translate-x-0.5"}`} />
          </span> Archivierte anzeigen
        </button>
        {canEdit && <button type="button" className="fca-button-primary min-h-11 gap-2" onClick={() => open("new")} disabled={busy || starterOpen || !!lifecycle}><Plus size={16} aria-hidden/> Typ hinzufügen</button>}
      </div>
    </div>
    {categories.length > 0 && <div className="flex flex-wrap items-center gap-2"><label className="min-w-0 flex-1 text-xs font-medium">Mitgliedschaftstyp suchen<input type="search" value={query} onChange={event => setQuery(event.target.value)} className={control + " mt-1"} placeholder="Name oder Grundtyp"/></label><span aria-live="polite" className="self-end pb-3 text-xs tabular-nums text-[var(--text-2)]">{rows.length} von {categories.length} Typen</span></div>}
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
        <div className="grid gap-1 text-xs font-medium"><span>Farbe</span>
          <span className="flex min-h-11 items-center gap-2 rounded-xl border border-[var(--border)] px-2"><input type="color" aria-label="Farbe auswählen" className="size-9 cursor-pointer" value={membershipCategoryPaint(form.colorHex).backgroundColor} onChange={event => setForm(current => ({ ...current, colorHex: event.target.value }))}/><input aria-label="Hex-Farbwert" className="min-w-0 w-24 bg-transparent font-mono text-sm" maxLength={7} value={form.colorHex} onChange={event => setForm(current => ({ ...current, colorHex: event.target.value }))}/></span>
        </div>
      </div>
      <div role="group" aria-label="Farbvorschläge" className="flex flex-wrap gap-1.5">{MEMBERSHIP_COLOR_PRESETS.map(preset => <button type="button" key={preset.value} aria-label={preset.name} aria-pressed={form.colorHex.toUpperCase() === preset.value} onClick={() => setForm(current => ({...current, colorHex:preset.value}))} className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--border)] px-2 text-xs focus-visible:outline-2"><span aria-hidden className="size-5 rounded-full border border-black/15" style={{backgroundColor:preset.value}}/>{preset.name}</button>)}</div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2"><span className="text-xs text-[var(--text-2)]">Vorschau</span><MembershipCategoryPill name={form.name.trim() || "Mitgliedschaft"} colorHex={form.colorHex}/><span className="text-xs tabular-nums text-[var(--text-2)]">Kontrast {membershipCategoryContrast(form.colorHex).toFixed(2)}:1</span></div>
        <div className="flex gap-2">
          <button type="button" className="fca-button-secondary min-h-11" onClick={() => setEditing(null)} disabled={busy}>Abbrechen</button>
          <button type="submit" className="fca-button-primary min-h-11" disabled={busy || !parseCategoryInput(form)}>{busy ? "Speichert…" : "Speichern"}</button>
        </div>
      </div>
      {editing !== "new" && <p className="text-xs text-[var(--text-2)]">Der Grundtyp bleibt für bestehende Mitgliedschaften und spätere Beitragszuordnungen unverändert.</p>}
    </form>}
    {starterOpen && <Suspense fallback={<div className="space-y-3 rounded-xl border border-[var(--border)] p-4">
      <p role="status" className="text-sm text-[var(--text-2)]">Vorschläge werden geladen …</p>
      <button type="button" className="fca-button-secondary min-h-11" onClick={() => setShowStarter(false)}>Abbrechen</button>
    </div>}>
      <MembershipCategoryStarterSet
        onCancel={() => setShowStarter(false)}
        onSaved={rows => { setCategories(rows); setShowStarter(false); setNotice("Mitgliedschaftstypen erstellt."); }}
        onDenied={() => { setShowStarter(false); setDenied(true); setError("Keine Berechtigung zur Einrichtung von Mitgliedschaftstypen."); }}
      />
    </Suspense>}
    {lifecycle && canEdit && <div role="region" aria-label="Statusänderung bestätigen" className="space-y-3 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
      <h3 className="text-sm font-semibold">{lifecycle.name} {lifecycle.archivedAt ? "wiederherstellen" : "archivieren"}?</h3>
      <p className="text-sm text-[var(--text-2)]">{lifecycle.archivedAt ? "Der Typ wird für neue Zuordnungen wieder verfügbar." : "Bestehende und historische Mitgliedschaften bleiben erhalten. Neue Zuordnungen sind danach nicht mehr möglich."} Keine Beitragsrechnung wird ausgelöst.</p>
      {usageVisible && <p className="text-sm tabular-nums">{number.format(initialUsage?.[lifecycle.id] ?? 0)} verknüpfte Mitgliedschaften</p>}
      <div className="flex flex-wrap gap-2"><button type="button" className="fca-button-secondary min-h-11" disabled={busy} onClick={() => setLifecycle(null)}>Abbrechen</button><button type="button" className="fca-button-primary min-h-11" disabled={busy} onClick={() => void save({action:lifecycle.archivedAt ? "restore" : "archive",id:lifecycle.id,version:lifecycle.updatedAt},"PATCH")}>{lifecycle.archivedAt ? "Jetzt wiederherstellen" : "Jetzt archivieren"}</button></div>
    </div>}
    {error && <p role="alert" className="rounded-lg border border-[var(--sce-danger-border)] bg-[var(--sce-danger-light)] p-3 text-sm text-[var(--sce-danger)]">{error}</p>}
    {notice && <p role="status" className="text-sm text-[var(--sce-success)]">{notice}</p>}
    {!starterOpen && <div className="divide-y divide-[var(--border)] rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
      {rows.length === 0 ? <div className="p-6 text-sm text-[var(--text-2)]">{categories.length ? "Keine Typen für diese Auswahl." : "Noch keine eigenen Typen. Bestehende Grundtypen bleiben verfügbar."}
          {canEdit && categories.length === 0 && !editing && <div className="mt-3"><button type="button" className="fca-button-secondary min-h-11" disabled={busy} onClick={() => { setShowStarter(true); setNotice(""); setError(""); }}>Mit Vorschlägen starten</button></div>}
        </div> :
        <>{rows.length > 0 && <div className="hidden sm:grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-3 px-4 py-2 text-xs font-semibold text-[var(--text-2)]"><span>Bezeichnung / Grundtyp</span><span>Status</span><span>{usageVisible ? "Mitgliedschaften" : ""}</span><span className="w-[92px]"/></div>}
        {rows.map(row => <div key={row.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto]">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1">
            <MembershipCategoryPill name={row.name} colorHex={row.colorHex}/>
            <span className="text-xs text-[var(--text-2)]">{LEGACY_MEMBERSHIP_CLASSES.find(item => item.value === row.legacyType)?.label}</span>
          </div>
          <span className="row-start-2 text-xs text-[var(--text-2)] sm:row-start-auto">{row.archivedAt ? "Archiviert" : "Aktiv"}</span>
          <span className="row-start-2 text-xs tabular-nums text-[var(--text-2)] sm:row-start-auto">{usageVisible ? <>{number.format(initialUsage?.[row.id] ?? 0)} <span className="sm:hidden">Mitgliedschaften</span></> : null}</span>
          {canEdit && <div className="col-start-2 row-start-1 flex shrink-0 gap-1 sm:col-start-4 sm:row-start-auto">
            <button type="button" title="Bearbeiten" aria-label={row.name + " bearbeiten"} className="inline-flex size-11 items-center justify-center rounded-xl hover:bg-[var(--surface-2)] focus-visible:outline-2" disabled={busy || !!lifecycle} onClick={() => open(row)}><Pencil size={16} aria-hidden/></button>
            <button type="button" title={row.archivedAt ? "Wiederherstellen" : "Archivieren – bestehende Mitgliedschaften bleiben erhalten"} aria-label={row.name + (row.archivedAt ? " wiederherstellen" : " archivieren")} className="inline-flex size-11 items-center justify-center rounded-xl hover:bg-[var(--surface-2)] focus-visible:outline-2" disabled={busy || editing !== null || !!lifecycle} onClick={() => {setLifecycle(row);setError("");setNotice("");}}>{row.archivedAt ? <RotateCcw size={16} aria-hidden/> : <Archive size={16} aria-hidden/>}</button>
          </div>}
        </div>)}</>}
    </div>}
    {canEdit && <MembershipCategoryReview categories={categories} key={categories.map(row => row.updatedAt).join(":")} />}
    <p className="text-xs text-[var(--text-2)]">Archivierte Typen bleiben mit ihren bisherigen Mitgliedschaften verknüpft. Keine Beitragsrechnung wird ausgelöst.</p>
  </section>;
}
