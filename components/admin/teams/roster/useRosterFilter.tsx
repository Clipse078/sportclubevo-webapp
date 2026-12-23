"use client";

import { useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";

type Entry = {
  status: string;
  person: { id: string; firstName: string; lastName: string; displayName: string | null; dateOfBirth?: string | null };
  roleLabel?: string | null;
  positionLabel?: string | null;
  shirtNumber?: number | null;
  isCaptain?: boolean;
  isViceCaptain?: boolean;
};

function normalize(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

const size = 20;
const button = "min-h-11 rounded-lg border border-[var(--border)] px-3 text-sm font-medium text-[var(--sce-primary)] disabled:opacity-50 focus-visible:outline-2";

export function useRosterFilter<T extends Entry>(
  members: T[],
  options: { value: string; label: string }[],
  kind: "Spieler" | "Trainer",
  selected?: ReadonlySet<string>,
) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [pageIndex, setPageIndex] = useState(0);
  const [review, setReview] = useState(false);
  const search = useRef<HTMLInputElement>(null);
  const reviewing = !!selected && review;
  const index = useMemo(() => members.map(item => {
    const { firstName, lastName, displayName, dateOfBirth } = item.person;
    const terms = normalize([firstName, lastName, displayName, item.positionLabel,
      item.roleLabel, item.shirtNumber, kind === "Spieler" ? dateOfBirth?.slice(0, 4) : null,
      item.isCaptain ? "Captain" : null, item.isViceCaptain ? "Vice-Captain" : null].join(" "));
    return { item, terms };
  }), [members, kind]);
  const tokens = normalize(query).split(/\s+/);
  const matches = index.filter(({ item, terms }) => {
    if (status && item.status !== status) return false;
    if (reviewing && !selected?.has(item.person.id)) return false;
    return tokens.every(part => /^#\d+$/.test(part)
      ? item.shirtNumber != null && String(item.shirtNumber) === part.slice(1)
      : terms.includes(part));
  }).map(row => row.item);
  const filtered = Boolean(query || status || reviewing);
  const statusLabel = (value: string) => options.find(opt => opt.value === value)?.label ?? value;
  const last = Math.max(0, Math.ceil(matches.length / size) - 1);
  const page = Math.min(pageIndex, last);
  const start = page * size;
  const results = matches.slice(start, start + size);
  function reset(onlySelected = false) {
    setPageIndex(0);
    setQuery("");
    setStatus("");
    setReview(onlySelected);
    search.current?.focus();
  }
  const field = "min-h-11 w-full min-w-0 rounded-xl border border-[var(--border-strong)] bg-white px-3 text-base sm:text-sm focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]";
  const controls = members.length > 4 || filtered || selected ? (
    <div className="mb-2 grid min-w-0 gap-2 grid-cols-[repeat(auto-fit,minmax(min(100%,14rem),1fr))]">
      <label className="relative min-w-0">
        <Search aria-hidden className="pointer-events-none absolute left-3 top-3.5 size-4 text-[var(--muted)]" />
        <input ref={search} type="search" className={field + " pl-10"} aria-label={kind + " suchen"}
          placeholder={kind === "Spieler" ? "Name, Position, Jahrgang, #Nr." : "Name oder Rolle"}
          onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }}
          value={query} onChange={e => { setQuery(e.target.value); setPageIndex(0); }} />
      </label>
      <select aria-label={kind + "status"} className={field} value={status} onChange={e => {
        setStatus(e.target.value); setPageIndex(0);
      }}>
        <option value="">Alle Status</option>
        {options.map(({ value, label }) => (
          <option key={value} value={value}>{label} ({members.filter(m => m.status === value && (!reviewing || selected?.has(m.person.id))).length})</option>
        ))}
      </select>
      {(filtered || last > 0 || selected) && (
        <div className="col-span-full flex min-w-0 flex-wrap items-center gap-2 text-sm">
          <span role="status" className="mr-auto">
            {reviewing && "Nur Auswahl · "}
            {last > 0 ? `${start + 1}–${start + results.length} von ${matches.length}`
              : matches.length ? matches.length + " von " + members.length : "Keine Treffer"}
          </span>
          {filtered && <button type="button" className={button} onClick={() => reset()}>Filter zurücksetzen</button>}
          {last > 0 && (
            <div className="flex flex-wrap gap-2" role="group" aria-label={kind + " · Seiten"}>
              <button type="button" className={button} disabled={!page} onClick={() => setPageIndex(page - 1)}>Vorherige</button>
              <button type="button" className={button} disabled={page === last} onClick={() => setPageIndex(page + 1)}>Nächste</button>
            </div>
          )}
        </div>
      )}
    </div>
  ) : null;
  return { scopeKey: JSON.stringify([query, status, reviewing]), matches, results, controls, statusLabel, reset, reviewing };
}
