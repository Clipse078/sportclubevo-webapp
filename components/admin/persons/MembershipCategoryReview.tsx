"use client";

import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/Button";
import { LEGACY_MEMBERSHIP_CLASSES } from "@/lib/people/membership-category-policy";
import type { MembershipCategoryReviewResult } from "@/lib/people/membership-category-review";

const int = new Intl.NumberFormat("de-CH");
const date = new Intl.DateTimeFormat("de-CH", { dateStyle: "short", timeZone: "UTC" });

export function MembershipCategoryReview() {
  const label = useId();
  const requestInFlight = useRef(false);
  const [phase, setPhase] = useState<"initial" | "loading" | "error" | "ready">("initial");
  const [review, setReview] = useState<MembershipCategoryReviewResult | null>(null);

  async function load() {
    if (requestInFlight.current) return;
    requestInFlight.current = true;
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

  return (
    <section aria-labelledby={label} className="min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)]">
      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="min-w-0">
          <h3 id={label} className="text-sm font-semibold">Mitgliedschaftsbestand prüfen</h3>
          <p className="mt-1 text-xs text-[var(--text-2)]">Aktuelle Mitgliedschaften ohne eigenen oder mit archiviertem Typ erkennen.</p>
        </div>
        <Button type="button" variant="secondary" className="min-h-11" disabled={phase === "loading"} onClick={() => void load()}>
          {phase === "loading" ? "Wird geprüft …" : phase === "ready" ? "Erneut prüfen" : phase === "error" ? "Erneut versuchen" : "Bestand prüfen"}
        </Button>
      </div>
      {phase === "error" && <p role="alert" className="px-4 pb-4 text-sm text-[var(--sce-danger)]">Der Bestand konnte nicht geprüft werden.</p>}
      {review && <div className="min-w-0 border-t border-[var(--border)] px-4 pb-4">
        <p role="status" className="py-3 text-xs text-[var(--text-2)]">
          Aktive Mitgliedschaften am <time dateTime={review.day}>{date.format(new Date(review.day))}</time>.
        </p>
        {review.rows.every(row => row.current === 0) ? <p className="text-sm">Keine aktiven Mitgliedschaften vorhanden.</p> : (
          <dl className="divide-y divide-[var(--border)]">
            {review.rows.filter(row => row.current > 0).map(row => (
              <div key={row.legacyType} className="grid gap-1 py-2 sm:grid-cols-[minmax(7rem,1fr)_3fr] sm:items-center">
                <dt className="text-sm font-semibold">{LEGACY_MEMBERSHIP_CLASSES.find(type => type.value === row.legacyType)?.label}</dt>
                <dd className="flex flex-wrap gap-x-4 gap-y-1 text-sm tabular-nums text-[var(--text-2)]">
                  <span><b>{int.format(row.current)}</b> aktiv</span>
                  <span><b>{int.format(row.unclassified)}</b> ohne eigenen Typ</span>
                  <span><b>{int.format(row.archived)}</b> mit archiviertem Typ</span>
                </dd>
              </div>
            ))}
          </dl>
        )}
      </div>}
    </section>
  );
}
