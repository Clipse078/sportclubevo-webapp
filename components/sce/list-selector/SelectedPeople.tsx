"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { PersonAvatar } from "@/components/shared/PersonAvatar";

type Identity = { label: string; imageUrl?: string | null; description?: string | null };
type Props = {
  ids: string[];
  known?: ReadonlyMap<string, Identity>;
  locked?: ReadonlySet<string>;
  disabled: boolean;
  label: string;
  testIdPrefix: string;
  change: (ids: string[]) => void;
};

const size = 12;
const action = "min-h-11 rounded-lg px-2 text-sm font-medium text-[var(--sce-primary)] focus-visible:ring-2 disabled:opacity-50";

export function SelectedPeople({ ids, known, locked, label, disabled, testIdPrefix, change }: Props) {
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const term = query.trim().toLowerCase();
  const matches = term ? ids.filter(id => {
    const person = known?.get(id);
    return person?.label.toLowerCase().includes(term) || person?.description?.toLowerCase().includes(term);
  }) : ids;
  const editable = new Set(matches.filter(id => !locked?.has(id)));
  const last = Math.max(0, Math.ceil(matches.length / size) - 1);
  const current = Math.min(page, last);
  const start = current * size;
  const showSearch = ids.length > size || !!query;

  return (
    <div className="mb-2 min-w-0 space-y-2" data-testid={`${testIdPrefix}-chips`}>
      {showSearch && (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <input type="search" aria-label={`${label} · Auswahl durchsuchen`}
            placeholder="Auswahl durchsuchen" value={query}
            onChange={event => { setQuery(event.target.value); setPage(0); }}
            onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }}
            className="min-h-11 min-w-0 flex-[1_1_10rem] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 text-base" />
          {query && <button type="button" className={action}
            onClick={() => { setQuery(""); setPage(0); }}>Suche löschen</button>}
          <span className="basis-full text-xs text-[var(--text-2)]" role="status">
            {matches.length ? `${start + 1}–${Math.min(start + size, matches.length)} von ${matches.length}` : "Keine Treffer"}
            {" · "}{ids.length} ausgewählt
          </span>
          {last > 0 && (
            <div role="group" aria-label={`${label} · Seiten`} className="flex flex-wrap">
              <button type="button" className={action} disabled={!current}
                onClick={() => setPage(current - 1)}>Vorherige</button>
              <button type="button" className={action} disabled={current === last}
                onClick={() => setPage(current + 1)}>Nächste</button>
            </div>
          )}
        </div>
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {matches.slice(start, start + size).map((id, index) => {
          const person = known?.get(id);
          const name = person?.label || `Person ${start + index + 1}`;
          const fixed = locked?.has(id);
          return (
            <span key={id} data-testid={`${testIdPrefix}-chip-${id}`}
              className="inline-flex max-w-full items-center gap-1 rounded-2xl border border-[var(--border)] bg-[var(--surface-2)]/60 py-1 pl-2 pr-1 text-xs text-[var(--text-2)]">
              <PersonAvatar name={name} imageUrl={person?.imageUrl} size={24} />
              <span className="min-w-0 [overflow-wrap:anywhere]">
                {name}{fixed && <span className="font-medium"> · Fixiert</span>}
                {showSearch && person?.description && <span className="block text-[var(--muted)]">{person.description}</span>}
              </span>
              {!disabled && !fixed && (
                <button type="button" aria-label={`${name} entfernen`}
                  className="inline-flex size-11 shrink-0 items-center justify-center rounded-full hover:bg-[var(--surface-3)] focus-visible:ring-2"
                  onClick={() => change(ids.filter(key => key !== id))}>
                  <X className="size-4" aria-hidden="true" />
                </button>
              )}
            </span>
          );
        })}
      </div>
      {!disabled && editable.size > 1 && (
        <button type="button" className={action}
          onClick={() => change(ids.filter(id => !editable.has(id)))}>
          {term ? "Alle bearbeitbaren Treffer abwählen" : "Alle bearbeitbaren abwählen"} ({editable.size})
        </button>
      )}
    </div>
  );
}
