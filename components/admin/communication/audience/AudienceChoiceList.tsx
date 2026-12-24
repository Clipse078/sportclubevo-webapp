"use client";

import { useRef, useState } from "react";
import { SelectionActions } from "@/components/sce/list-selector/SelectionActions";
import { SceCheckbox } from "@/components/sce/forms/SceCheckbox";
import { PersonAvatar } from "@/components/shared/PersonAvatar";

export type AudienceChoice = {
  id: string;
  name: string;
  detail?: string;
  badge?: string;
  locked?: boolean;
  covered?: boolean;
};

type Props = {
  label: string;
  options: AudienceChoice[];
  selected: string[];
  change: (ids: string[]) => void;
  limit: number;
  disabled?: boolean;
  contacts?: boolean;
};

const pageSize = 12;
const button = "min-h-11 rounded-lg border border-[var(--border)] px-3 text-sm disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]";

export function AudienceChoiceList({ label, options, selected, change, limit, disabled, contacts }: Props) {
  const search = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [onlySelected, setOnlySelected] = useState(false);
  const [pageIndex, setPageIndex] = useState(0);
  const chosen = new Set(selected);
  const words = query.toLocaleLowerCase("de-CH").trim().split(/\s+/);
  const seen = new Set<string>();
  let outside = chosen.size;
  let unavailable = chosen.size;
  const matches = options.filter(row => {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    const checked = chosen.has(row.id);
    if (checked) unavailable--;
    if (onlySelected && !checked) return false;
    const haystack = [row.name, row.detail, row.badge].join(" ").toLocaleLowerCase("de-CH");
    if (!words.every(word => haystack.includes(word))) return false;
    if (checked) outside--;
    return true;
  });
  const editable = matches.filter(row => !row.locked);
  const selectedCount = editable.filter(row => chosen.has(row.id)).length;
  const remaining = Math.max(0, limit - chosen.size);
  const fits = editable.length - selectedCount <= remaining;
  const page = Math.max(0, Math.min(pageIndex, Math.ceil(matches.length / pageSize) - 1));
  const start = page * pageSize;

  function update(rows: AudienceChoice[], add: boolean) {
    if (disabled) return;
    const next = new Set(chosen);
    for (const row of rows) {
      if (row.locked) continue;
      if (add) next.add(row.id);
      else next.delete(row.id);
    }
    if (add && next.size > limit) return;
    change([...next]);
  }

  return (
    <fieldset className="min-w-0 space-y-2 rounded-xl border border-[var(--border)] p-3 [overflow-wrap:anywhere]">
      <legend className="px-1 text-sm font-semibold">{label}</legend>
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <input ref={search} type="search" value={query} aria-label={label + " durchsuchen"}
          placeholder={contacts ? "Name oder Organisation" : label + " durchsuchen"}
          className="fca-input min-h-11 min-w-0 flex-1 basis-48 text-base sm:text-sm"
          onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }}
          onChange={e => { setQuery(e.target.value); setPageIndex(0); }} />
        {query && (
          <button type="button" className={button} onClick={() => {
            setQuery(""); setPageIndex(0); search.current?.focus();
          }}>Suche löschen</button>
        )}
        <button type="button" aria-pressed={onlySelected}
          className={button + " aria-pressed:border-[var(--sce-primary)] aria-pressed:bg-[var(--surface-2)] aria-pressed:font-semibold"}
          onClick={() => { setOnlySelected(!onlySelected); setPageIndex(0); }}>
          Nur Auswahl
        </button>
      </div>
      <div role="status" aria-atomic="true" className="text-xs text-[var(--text-2)]">
        {matches.length ? `${start + 1}–${Math.min(start + pageSize, matches.length)} von ${matches.length}` : "Keine Treffer"}
        {" · "}{chosen.size} {contacts ? "direkt gewählt" : "ausgewählt"}
        {outside > 0 && ` · ${outside} ausserhalb der Treffer`}
        {unavailable > 0 && <p>Davon {unavailable} nicht geladen. Diese Auswahl bleibt erhalten.</p>}
        {!fits && !disabled && <p>Maximal {limit} auswählbar. Bitte die Suche eingrenzen oder einzeln auswählen.</p>}
      </div>
      {!disabled && (
        <SelectionActions total={editable.length} selected={selectedCount}
          scope="bearbeitbare Treffer auf allen geladenen Seiten"
          add={fits && !onlySelected ? () => update(editable, true) : undefined}
          remove={() => update(editable, false)} />
      )}
      <div className="divide-y divide-[var(--border)]">
        {matches.slice(start, start + pageSize).map(row => {
          const checked = chosen.has(row.id);
          const blocked = disabled || row.locked || (!checked && !remaining);
          return (
            <label key={row.id} className="flex min-h-11 min-w-0 items-center gap-2 py-2 text-sm">
              <SceCheckbox checked={checked} disabled={blocked}
                onChange={() => update([row], !checked)} />
              {contacts && <span aria-hidden="true"><PersonAvatar name={row.name} size={28} /></span>}
              <span className="min-w-0 flex-1">
                <span className="font-medium">{row.name}</span>
                {row.detail && <span className="block text-xs text-[var(--text-2)]">{row.detail}</span>}
                {row.covered && <span className="block text-xs text-[var(--text-2)]">
                  {checked ? "Auch über Organisation enthalten" : "Über Organisation enthalten"}
                </span>}
              </span>
              {row.badge && <span className="max-w-[42%] rounded-full bg-[var(--surface-2)] px-2 py-1 text-xs">{row.badge}</span>}
            </label>
          );
        })}
      </div>
      {matches.length > pageSize && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button type="button" className={button} disabled={!page} onClick={() => setPageIndex(page - 1)}>Zurück</button>
          <span className="text-xs">{page + 1} / {Math.ceil(matches.length / pageSize)}</span>
          <button type="button" className={button} disabled={start + pageSize >= matches.length}
            onClick={() => setPageIndex(page + 1)}>Nächste</button>
        </div>
      )}
    </fieldset>
  );
}
