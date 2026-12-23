"use client";

import { useRef, useState, type ReactNode } from "react";
import { normalize } from "./squad-list";
import { SquadPages, squadButton } from "./SquadPages";

type Candidate = { personDisplayName: string; sourceTeamLabel: string };

export function ReleaseCandidateList<T extends Candidate>({
  rows, label, actionLabel, available, children,
}: {
  rows: T[];
  label: string;
  actionLabel: string;
  available?: (row: T) => boolean;
  children: (row: T) => ReactNode;
}) {
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [onlyAvailable, setOnlyAvailable] = useState(false);
  const terms = normalize(query).split(/\s+/).filter(Boolean);
  const active = !!available && onlyAvailable;
  const results = rows.filter(row => {
    if (available && active && !available(row)) return false;
    if (!terms.length) return true;
    const text = normalize(row.personDisplayName + " " + row.sourceTeamLabel);
    return terms.every(term => text.includes(term));
  });

  return (
    <div className="min-w-0 space-y-2 [overflow-wrap:anywhere]">
      {(rows.length > 4 || query || active) && (
        <>
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <input type="search" ref={search} aria-label={label + " durchsuchen"}
              className="min-h-11 min-w-0 flex-1 basis-52 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-base focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)] sm:text-sm"
              placeholder="Name oder Stammteam" value={query}
              onChange={e => setQuery(e.target.value)}
              onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }} />
            {available && (
              <button type="button" aria-pressed={active}
                className={squadButton + " aria-pressed:ring-2 aria-pressed:ring-[var(--sce-primary)]"}
                onClick={() => setOnlyAvailable(!active)}>
                {actionLabel} · {rows.filter(available).length}
              </button>
            )}
            {(query || active) && (
              <button type="button" className={squadButton} onClick={() => {
                setQuery(""); setOnlyAvailable(false); search.current?.focus();
              }}>Filter zurücksetzen</button>
            )}
          </div>
          <p role="status" className="text-xs text-[var(--muted)]">
            {results.length ? results.length + " von " + rows.length + " Freigaben" : "Keine Freigaben für diesen Filter."}
          </p>
        </>
      )}
      <SquadPages rows={results} label={label} key={JSON.stringify([query, active])}>
        {page => <ul className="grid min-w-0 grid-cols-1 gap-3">{page.map(children)}</ul>}
      </SquadPages>
    </div>
  );
}
