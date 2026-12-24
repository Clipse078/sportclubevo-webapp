"use client";

import { useEffect, useRef, useState } from "react";
import { SceCheckbox } from "@/components/sce/forms/SceCheckbox";
import { SelectionActions } from "@/components/sce/list-selector/SelectionActions";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import type { MatchSquadPlayerPresentation as Player } from "@/lib/match-squad/types";
import { batchEligible, squadChange, type SquadAction } from "./squad-list";
import { SquadPages, squadButton, squadPageSize } from "./SquadPages";
import MatchAvailabilityStatusBadge from "./MatchAvailabilityStatusBadge";

type Props = {
  action: SquadAction;
  selected: Player[];
  remaining: Player[];
  matches: Player[];
  filterKey: string;
  saving: boolean;
  reviewing: boolean;
  onReview: (review: boolean) => void;
  onCancel: () => void;
  onSave: (ids: string[]) => void;
};

export function MatchSquadBatch({
  action, selected, remaining, matches, filterKey, saving, reviewing, onReview, onCancel, onSave,
}: Props) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [pending, setPending] = useState(new Set<string>());
  const [allFor, setAllFor] = useState<string | null>(null);
  if (allFor !== null && allFor !== filterKey) setAllFor(null);
  const { changed, ids } = squadChange(selected, remaining, action, pending);
  const filtered = matches.filter(row => batchEligible(row, action));
  const hidden = pending.size - filtered.filter(row => pending.has(row.personId)).length;
  const verb = action === "add" ? "aufbieten" : "entfernen";
  const all = allFor === filterKey && matches.length > squadPageSize;
  const valid = changed.length > 0 && changed.length === pending.size;
  useEffect(() => { heading.current?.focus(); }, [reviewing]);

  function update(rows: Player[], add: boolean) {
    if (reviewing || saving) return;
    setPending(prev => {
      const next = new Set(prev);
      for (const row of rows) {
        if (!batchEligible(row, action)) continue;
        if (add) next.add(row.personId);
        else next.delete(row.personId);
      }
      return next;
    });
  }

  return (
    <section className="min-w-0 space-y-2 [overflow-wrap:anywhere]" aria-label="Mehrfachauswahl">
      <h3 ref={heading} tabIndex={-1} className="scroll-mt-24 text-base font-semibold">
        {reviewing ? "Änderungen prüfen" : "Mehrere Spieler " + verb}
      </h3>
      <div role="status" className="text-sm text-[var(--text-2)]">
        {changed.length} {verb} · Aufgebot {selected.length} → {ids.length}
        {!reviewing && hidden > 0 && <p>{hidden} ausgewählt ausserhalb des Filters</p>}
        {!reviewing && matches.length > filtered.length && <p>{matches.length - filtered.length} für diese Aktion gesperrt</p>}
        {reviewing && <p>Alle Änderungen aus sämtlichen Seiten und Filtern. Erst beim Bestätigen wird gespeichert.</p>}
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={squadButton} disabled={saving}
          onClick={() => reviewing ? onReview(false) : onCancel()}>
          {reviewing ? "Zurück zur Auswahl" : "Abbrechen"}
        </button>
        {reviewing ? (
          <button key="commit" type="button" className="fca-button-primary min-h-11 max-w-full whitespace-normal"
            disabled={!valid || saving} onClick={() => { if (valid && !saving) onSave(ids); }}>
            {saving ? "Speichert …" : changed.length + " Spieler " + verb}
          </button>
        ) : (
          <button key="review" type="button" className={squadButton} disabled={!valid}
            onClick={() => onReview(true)}>Auswahl prüfen</button>
        )}
      </div>
      {!reviewing && matches.length > squadPageSize && (
        <select aria-label="Umfang der Auswahl" className="min-h-11 w-full min-w-0 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-base sm:w-auto sm:text-sm"
          value={all ? "all" : "page"} onChange={e => setAllFor(e.target.value === "all" ? filterKey : null)}>
          <option value="page">Diese Seite</option>
          <option value="all">Alle Treffer ({matches.length})</option>
        </select>
      )}
      <SquadPages key={reviewing ? "review" : filterKey} rows={reviewing ? changed : matches} label="Mehrfachauswahl">
        {page => {
          const scope = all ? filtered : page.filter(row => batchEligible(row, action));
          return (
            <>
              {!reviewing && (
                <SelectionActions total={scope.length}
                  selected={scope.filter(row => pending.has(row.personId)).length}
                  scope={all ? "alle wählbaren Treffer" : "wählbar auf dieser Seite"}
                  add={() => update(scope, true)} remove={() => update(scope, false)} />
              )}
              {!page.length && <p className="text-sm">Keine Treffer für diesen Filter.</p>}
              <ul className="divide-y divide-[var(--border)]">
                {page.map(row => {
                  const locked = !batchEligible(row, action);
                  const identity = (
                    <>
                      <span aria-hidden="true"><PersonAvatar name={row.displayName} imageUrl={row.imageUrl} size={32} /></span>
                      <span className="min-w-0 flex-1 basis-32">
                        <span className="block font-medium">{row.shirtNumber != null && "#" + row.shirtNumber + " "}{row.displayName}</span>
                        {row.planningNote && <span className="block text-xs">{row.planningNote}</span>}
                        {locked && <span className="block text-xs">{row.rosterIneligibleLabel || "Nicht wählbar"}</span>}
                      </span>
                      <MatchAvailabilityStatusBadge label={row.availabilityLabel} tone={row.presentationTone} icon={row.presentationIcon} size="md" />
                    </>
                  );
                  const line = "flex min-h-11 min-w-0 flex-wrap items-center gap-2 py-2 text-sm";
                  return (
                    <li key={row.personId}>
                      {reviewing ? <div className={line}>{identity}</div> : (
                        <label className={line}>
                          <SceCheckbox disabled={locked || saving} checked={pending.has(row.personId)}
                            onChange={e => update([row], e.target.checked)} />
                          {identity}
                        </label>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          );
        }}
      </SquadPages>
    </section>
  );
}
