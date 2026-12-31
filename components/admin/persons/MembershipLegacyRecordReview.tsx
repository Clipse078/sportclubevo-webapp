"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { LEGACY_MEMBERSHIP_CLASSES } from "@/lib/people/membership-category-policy";
import type { MembershipLegacyRecordPage, MembershipLegacyReviewFilter, MembershipLegacyReviewRecord } from "@/lib/people/membership-category-review";

type Category = { id?: string; name: string; legacyType: string; archivedAt: string | null };
const prettyDay = new Intl.DateTimeFormat("de-CH", { dateStyle: "short", timeZone: "UTC" });
const endpoint = "/api/membership-categories/review/legacy";

export function MembershipLegacyRecordReview({
  filter, categories, onAssigned, onSaving,
}: {
  filter: MembershipLegacyReviewFilter;
  categories: readonly Category[];
  onAssigned: (record: MembershipLegacyReviewRecord) => void;
  onSaving: (saving: boolean) => void;
}) {
  const [page, setPage] = useState<MembershipLegacyRecordPage | null>(null);
  const [selected, setSelected] = useState<MembershipLegacyReviewRecord | null>(null);
  const [categoryId, setCategoryId] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const activeRequest = useRef<AbortController | null>(null);
  const writeInFlight = useRef(false);
  const heading = useId();
  const selectId = useId();

  useEffect(() => () => { activeRequest.current?.abort(); }, []);

  async function load(after: string | null = null, preserveNotice = false) {
    activeRequest.current?.abort();
    const controller = new AbortController();
    activeRequest.current = controller;
    setLoading(true);
    setSelected(null);
    setCategoryId("");
    setError("");
    if (!preserveNotice) setNotice("");
    if (!after) setPage(null);
    try {
      const query = new URLSearchParams({ filter });
      if (after) query.set("after", after);
      const response = await fetch(endpoint + "?" + query, { cache: "no-store", signal: controller.signal });
      if (!response.ok) throw new Error("Die offenen Zuordnungen konnten nicht geladen werden.");
      const { page: result } = await response.json() as { page: MembershipLegacyRecordPage };
      if (!result || !Array.isArray(result.records) || result.records.length > 25 || !/^\d{4}-\d{2}-\d{2}$/.test(result.day)) throw new Error("Ungültige Bestandsantwort.");
      if (controller.signal.aborted) return;
      setPage(result);
    } catch (cause) {
      if (!controller.signal.aborted) {
        setPage(null);
        setError(cause instanceof Error ? cause.message : "Die offenen Zuordnungen konnten nicht geladen werden.");
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }
  function choose(record: MembershipLegacyReviewRecord) {
    setSelected(record);
    setCategoryId("");
    setError("");
    setNotice("");
  }
  const matches = selected && !selected.category
    ? categories.filter(category => !!category.id && !category.archivedAt && category.legacyType === selected.legacyType)
    : [];
  async function save() {
    if (!selected || selected.category || !matches.some(category => category.id === categoryId) || writeInFlight.current) return;
    writeInFlight.current = true;
    setSaving(true);
    onSaving(true);
    setError("");
    setNotice("");
    try {
      const response = await fetch(endpoint, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personId: selected.personId, membershipId: selected.id, categoryId, expectedUpdatedAt: selected.updatedAt }),
        cache: "no-store",
      });
      if (!response.ok) {
        const result = await response.json().catch(() => null);
        if (response.status === 409) {
          await load(null, true);
          setError(result?.error || "Die Zuordnung hat sich geändert. Bitte erneut prüfen.");
          return;
        }
        throw new Error(result?.error || "Die Zuordnung konnte nicht gespeichert werden.");
      }
      onAssigned(selected);
      setNotice("Zuordnung gespeichert. Mitgliedschaftszeitraum und Status bleiben unverändert.");
      await load(null, true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Die Zuordnung konnte nicht gespeichert werden.");
    } finally {
      writeInFlight.current = false;
      setSaving(false);
      onSaving(false);
    }
  }
  return (
    <section aria-labelledby={heading} className="mt-4 min-w-0 border-t border-[var(--border)] pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 id={heading} className="text-sm font-semibold">Import abgleichen</h4>
        <Button type="button" variant="secondary" disabled={loading || saving} onClick={() => void load()} className="min-h-11">
          {loading ? "Wird geladen …" : page ? "Liste aktualisieren" : "Datensätze prüfen"}
        </Button>
      </div>
      {notice && <p role="status" className="mt-2 text-sm">{notice}</p>}
      {error && <p role="alert" className="mt-2 text-sm text-[var(--sce-danger)]">{error}</p>}
      {page && (
        <div className="mt-3 grid min-w-0 gap-4 lg:grid-cols-2">
          <div className="min-w-0">
            <p className="mb-2 text-xs text-[var(--text-2)]">Offene Datensätze am {prettyDay.format(new Date(page.day))}</p>
            {page.records.length === 0 && <p className="text-sm">Keine offenen Zuordnungen in dieser Auswahl.</p>}
            <ul className="divide-y divide-[var(--border)] rounded-xl border border-[var(--border)]">
              {page.records.map(record => (
                <li key={record.id}>
                  <button type="button" aria-pressed={selected?.id === record.id} disabled={saving || loading} onClick={() => choose(record)}
                    className="flex min-h-11 w-full min-w-0 flex-wrap items-center justify-between gap-1 rounded-lg px-3 py-2 text-left text-sm focus-visible:outline-2 aria-pressed:bg-[var(--surface-2)] aria-pressed:ring-1 aria-pressed:ring-[var(--sce-primary)]">
                    <span className="min-w-0 break-words font-medium">{record.personName || "Person"}</span>
                    <span className="text-xs text-[var(--text-2)]">{record.category ? "Typ archiviert" : "Ohne Typ"}</span>
                    <span className="w-full text-xs text-[var(--text-2)]">{LEGACY_MEMBERSHIP_CLASSES.find(item => item.value === record.legacyType)?.label} · seit {prettyDay.format(new Date(record.startsAt))}</span>
                  </button>
                </li>
              ))}
            </ul>
            {page.next && <Button type="button" variant="secondary" className="mt-2 min-h-11" disabled={loading || saving} onClick={() => void load(page.next)}>Weitere Datensätze</Button>}
          </div>
          <div className="min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3">
            <h5 className="text-sm font-semibold">Offene Zuordnung</h5>
            {!selected ? <p className="mt-2 text-sm text-[var(--text-2)]">Wähle einen Datensatz aus der Liste.</p> : (
              <>
                <p className="mt-2 break-words text-sm font-medium">{selected.personName}</p>
                <p className="mt-1 text-xs text-[var(--text-2)]">Zeitraum: {prettyDay.format(new Date(selected.startsAt))} – {selected.endsAt ? prettyDay.format(new Date(selected.endsAt)) : "offen"}</p>
                {selected.category ? <p className="mt-3 break-words text-sm">Bisheriger Typ: {selected.category.name}. Archivierte Zuordnungen bleiben erhalten. Ein Typwechsel erfolgt durch eine neue Mitgliedschaft im Personenprofil.</p> :
                  <>
                    <label htmlFor={selectId} className="mt-3 block text-sm font-medium">Zieltyp</label>
                    <select id={selectId} value={categoryId} disabled={saving || matches.length === 0}
                      onChange={event => setCategoryId(event.target.value)}
                      className="mt-1 min-h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm">
                      <option value="">Typ auswählen</option>
                      {matches.map(category => <option value={category.id} key={category.id}>{category.name}</option>)}
                    </select>
                    {matches.length === 0 && <p className="mt-2 text-xs text-[var(--text-2)]">Kein aktiver Typ mit passendem Grundtyp verfügbar.</p>}
                    <Button type="button" disabled={saving || !categoryId || !matches.some(category => category.id === categoryId)}
                      className="mt-3 min-h-11 w-full sm:w-auto" onClick={() => void save()}>
                      {saving ? "Wird gespeichert …" : "Zuordnung speichern"}
                    </Button>
                    <p className="mt-2 text-xs text-[var(--text-2)]">Nur der ausgewählte Typ wird zugeordnet. Keine Änderung des Zeitraums, Status oder früherer Rechnungen.</p>
                  </>}
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
