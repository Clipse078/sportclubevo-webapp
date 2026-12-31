"use client";

import { lazy, memo, Suspense, useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";

import { LEGACY_MEMBERSHIP_CLASSES } from "@/lib/people/membership-category-policy";
import type { MembershipCategoryReviewResult } from "@/lib/people/membership-category-review";

// Named-record review is unavailable until the operator loads the aggregate.
const MembershipLegacyRecordReview = lazy(() => import("./MembershipLegacyRecordReview").then(module => ({ default: module.MembershipLegacyRecordReview })));

const int = new Intl.NumberFormat("de-CH");
const date = new Intl.DateTimeFormat("de-CH", { dateStyle: "short", timeZone: "UTC" });

type Candidate = { id?: string; legacyType: string; name: string; archivedAt: string | null };
type Filter = "all" | "unclassified" | "archived";

// Catalogue search does not alter these rows or review state; avoid re-rendering the independent review on every keystroke.
export const MembershipCategoryReview = memo(function MembershipCategoryReview({ categories = [] }: { categories?: readonly Candidate[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [savingRecord, setSavingRecord] = useState(false);
  const label = useId();
  const requestInFlight = useRef(false);
  const [phase, setPhase] = useState<"initial" | "loading" | "error" | "ready">("initial");
  const [review, setReview] = useState<MembershipCategoryReviewResult | null>(null);

  async function load() {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
    setFilter("all");
    setReview(null);
    setPhase("loading");
    try {
      const response = await fetch("/api/membership-categories?review=legacy", { cache: "no-store" });
      if (!response.ok) throw new Error();
      const { review: result } = await response.json();
      if (!result || !/^\d{4}-\d{2}-\d{2}$/.test(result.day) ||
          !Number.isFinite(Date.parse(result.day)) || !Array.isArray(result.rows) ||
          result.rows.length !== LEGACY_MEMBERSHIP_CLASSES.length ||
          !LEGACY_MEMBERSHIP_CLASSES.every(({ value }, index) => {
            const row = result.rows[index];
            return row?.legacyType === value &&
              [row.current, row.unclassified, row.archived].every(n => Number.isSafeInteger(n) && n >= 0) &&
              row.unclassified + row.archived <= row.current;
          })) throw new Error();
      setReview(result);
      setPhase("ready");
    } catch {
      setPhase("error");
    } finally {
      requestInFlight.current = false;
    }
  }

  const rows = review?.rows ?? [];
  const visible = rows.filter(row => filter === "all" ? row.current > 0 : row[filter] > 0);
  const totals = rows.reduce((sum, row) => ({
    current: sum.current + row.current,
    unclassified: sum.unclassified + row.unclassified,
    archived: sum.archived + row.archived,
  }), { current: 0, unclassified: 0, archived: 0 });
  const options = [
    ["all", "Alle aktiven", totals.current],
    ["unclassified", "Ohne Typ", totals.unclassified],
    ["archived", "Typ archiviert", totals.archived],
  ] as const;

  return (
    <section aria-labelledby={label} className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <h3 id={label} className="text-sm font-semibold">Mitgliedschaftsbestand prüfen</h3>
          <p className="mt-1 text-xs text-[var(--text-2)]">Aktuelle Mitgliedschaften ohne eigenen oder mit archiviertem Typ erkennen.</p>
        </div>
        <Button type="button" variant="secondary" className="min-h-11" disabled={phase === "loading" || savingRecord} onClick={() => void load()}>
          {phase === "loading" ? "Wird geprüft …" : phase === "ready" ? "Erneut prüfen" : phase === "error" ? "Erneut versuchen" : "Bestand prüfen"}
        </Button>
      </div>
      {phase === "error" && <p role="alert" className="px-4 pb-4 text-sm text-[var(--sce-danger)]">Der Bestand konnte nicht geprüft werden.</p>}
      {review && <div className="min-w-0 border-t border-[var(--border)] px-4 pb-4">
        <p role="status" className="py-3 text-xs text-[var(--text-2)]">
          Aktive Mitgliedschaften am <time dateTime={review.day}>{date.format(new Date(review.day))}</time>.
        </p>
        {review.rows.every(row => row.current === 0) ? <p className="text-sm">Keine aktiven Mitgliedschaften vorhanden.</p> : (
          <>
          <div role="group" aria-label="Bestand filtern" className="flex flex-wrap gap-2">
            {options.map(([key,title,count]) => <button key={key} type="button" aria-pressed={filter === key} disabled={savingRecord}
              className="min-h-11 rounded-xl border border-[var(--border)] px-3 text-sm tabular-nums focus-visible:outline-2 aria-pressed:bg-[var(--surface-2)] aria-pressed:font-semibold aria-pressed:ring-1 aria-pressed:ring-[var(--sce-primary)]"
              onClick={() => setFilter(key)}>{title} · {int.format(count)}</button>)}
          </div>
          <p aria-live="polite" className="py-3 text-sm">{visible.length ? "Zu prüfen · " + int.format(visible.reduce((sum,row) => sum + (filter === "all" ? row.unclassified + row.archived : row[filter]), 0)) : "Keine Mitgliedschaften für diesen Filter."}</p>
          <dl className="divide-y divide-[var(--border)]">
            {visible.map(row => {
              const matches = categories.filter(c => !c.archivedAt && c.legacyType === row.legacyType);
              return (
              <div key={row.legacyType} className="grid gap-1 py-2 sm:grid-cols-[minmax(7rem,1fr)_3fr] sm:items-center">
                <dt className="text-sm font-semibold">{LEGACY_MEMBERSHIP_CLASSES.find(type => type.value === row.legacyType)?.label}</dt>
                <dd className="flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums text-[var(--text-2)]">
                  <span><b>{int.format(row.current)}</b> aktiv</span>
                  {filter !== "archived" && <span><b>{int.format(row.unclassified)}</b> ohne eigenen Typ</span>}
                  {filter !== "unclassified" && <span><b>{int.format(row.archived)}</b> mit archiviertem Typ</span>}
                  {row.unclassified + row.archived > 0 && <div className="w-full min-w-0 py-1 [overflow-wrap:anywhere]">
                    {matches.length === 0 ? "Kein aktiver Typ für diesen Grundtyp." :
                      matches.length === 1 ? <>Möglicher Typ · <strong>{matches[0].name}</strong></> :
                      <details><summary className="min-h-11 cursor-pointer py-3 focus-visible:outline-2">{matches.length} mögliche Typen vergleichen</summary>
                        <ul className="list-disc pl-5">{matches.map(c => <li key={c.name}>{c.name}</li>)}</ul>
                      </details>}
                  </div>}
                </dd>
              </div>
            );})}
          </dl>
          <p className="pt-2 text-xs text-[var(--text-2)]">Die Prüfung zählt Mitgliedschaften, nicht Personen. Ohne explizites Speichern bleiben Zuordnungen und Beiträge unverändert.</p>
          <Suspense fallback={<p aria-live="polite" className="py-3 text-sm text-[var(--text-2)]">Datensatzprüfung wird geladen …</p>}>
            <MembershipLegacyRecordReview key={filter} filter={filter} categories={categories} onSaving={setSavingRecord} onAssigned={record => setReview(previous => previous && ({ ...previous, rows: previous.rows.map(row => row.legacyType === record.legacyType ? { ...row, unclassified: Math.max(0, row.unclassified - 1) } : row) }))} />
          </Suspense>
          </>
        )}
      </div>}
    </section>
  );
});
