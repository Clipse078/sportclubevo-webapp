"use client";
import { fetchWithSceSelectorTimeout } from "@/lib/sce/list-selector/fetch-with-timeout";
import { SelectedPeople } from "./SelectedPeople";
import { PersonAvatar } from "@/components/shared/PersonAvatar";


import { useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import type { PersonPickerResult } from "@/components/shared/PeoplePicker";

export type SceInlineMultiPersonChip = {
  id: string;
  label: string;
  imageUrl?: string | null;
  description?: string | null;
};

type Props = {
  label?: string;
  hideLabel?: boolean;
  selectedIds: string[];
  onSelectedIdsChange: (ids: string[]) => void;
  onSelectionKnown?: (entries: SceInlineMultiPersonChip[]) => void;
  knownById?: Map<string, SceInlineMultiPersonChip>;
  disabled?: boolean;
  placeholder?: string;
  testIdPrefix?: string;
  searchEndpoint?: string;
};

function getPersonLabel(p: PersonPickerResult): string {
  return p.displayName || `${p.firstName} ${p.lastName}`.trim();
}


export function SceInlineMultiPersonPicker({
  label = "Teilnehmer",
  hideLabel = false,
  selectedIds,
  onSelectedIdsChange,
  onSelectionKnown,
  knownById,
  disabled = false,
  placeholder = "Person im Verein suchen…",
  testIdPrefix = "sce-inline-multi-person-picker",
  searchEndpoint = "/api/people/search",
}: Props) {
  const instanceId = useId();
  const listboxId = `sce-inline-multi-listbox-${instanceId}`;

  const [query, setQuery] = useState("");
  const [loaded, setResults] = useState<PersonPickerResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const selected = new Set(selectedIds);
  const results = loaded.filter(person => !selected.has(person.id));

  useLayoutEffect(() => {
    clearTimeout(debounceRef.current);
    setError(null);

    if (disabled || query.trim().length < 2) {
      setLoading(false);
      setResults([]);
      setOpen(false);
      return;
    }

    const controller = new AbortController();
    setLoading(true);
    setOpen(false);
    setResults([]);
    debounceRef.current = setTimeout(async () => {
      try {
        const url = `${searchEndpoint}?q=${encodeURIComponent(query.trim())}&mode=any`;
        const res = await fetchWithSceSelectorTimeout(url, { cache: "no-store", signal: controller.signal });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error ?? "Personensuche fehlgeschlagen.");

        const all = Array.isArray(data) ? (data as PersonPickerResult[]) : [];
        const seen = new Set<string>();
        const filtered = all.filter(person => {
          if (!person.id || seen.has(person.id)) return false;
          seen.add(person.id);
          return true;
        });

        if (controller.signal.aborted) return;
        setResults(filtered);
        setOpen(filtered.length > 0 && document.activeElement === inputRef.current);
        setFocusedIndex(0);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error && err.message === "SCE_SELECTOR_FETCH_TIMEOUT"
          ? "Die Suche dauert zu lange. Bitte erneut versuchen."
          : err instanceof Error ? err.message : "Fehler bei der Suche.");
        setResults([]);
        setOpen(false);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 300);

    return () => {
      clearTimeout(debounceRef.current);
      controller.abort();
    };
  }, [query, searchEndpoint, disabled]);

  useEffect(() => {
    if (!open) return;
    if (!results.length) { setOpen(false); return; }
    if (focusedIndex >= results.length) { setFocusedIndex(0); return; }
    document.getElementById(`${listboxId}-${focusedIndex}`)?.scrollIntoView?.({ block: "nearest" });
  }, [open, listboxId, focusedIndex, results.length]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  function addPerson(person: PersonPickerResult) {
    if (disabled || !person.id || selectedIds.includes(person.id)) return;
    const label = getPersonLabel(person);
    const nextIds = [...selectedIds, person.id];
    onSelectedIdsChange(nextIds);
    onSelectionKnown?.([
      {
        id: person.id,
        imageUrl: person.imageUrl,
        label,
        description: person.email ?? person.phone,
      },
    ]);
    setQuery("");
    setResults([]);
    setOpen(false);
    setFocusedIndex(0);
    inputRef.current?.focus();
  }

  function addLoaded() {
    if (disabled || loading || !open) return;
    const next = new Set(selectedIds);
    const entries = results.flatMap(item=>{
      const id=item.id;
      if (!id || next.has(id)) return [];
      next.add(id);
      return [{id, label:getPersonLabel(item),imageUrl:item.imageUrl,description:item.email ?? item.phone}];
    });
    if (!entries.length) return;
    onSelectedIdsChange([...next]);
    onSelectionKnown?.(entries);
    setQuery("");
    setOpen(false);
    setResults([]);
    setFocusedIndex(0);
    inputRef.current?.focus();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (disabled || e.nativeEvent.isComposing) return;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        if (!results.length) break;
        if (!open) setOpen(true);
        else setFocusedIndex((prev) => Math.min(prev + 1, results.length - 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        setFocusedIndex((prev) => Math.max(prev - 1, 0));
        break;
      case "Enter":
        e.preventDefault();
        if (open && results[focusedIndex]) addPerson(results[focusedIndex]);
        break;
      case "Escape":
        e.preventDefault();
        setOpen(false);
        setQuery("");
        setResults([]);
        break;
    }
  }

  return (
    <div className="space-y-1.5" data-testid={testIdPrefix}>
      {hideLabel || !label ? null : (
        <label htmlFor={`${listboxId}-input`} className="text-xs font-medium text-[var(--text-2)]">{label}</label>
      )}
      {selectedIds.length > 0 && (
        <SelectedPeople ids={selectedIds} known={knownById}
          change={onSelectedIdsChange} disabled={disabled} label={label} testIdPrefix={testIdPrefix} />
      )}
      <div ref={containerRef} className="relative w-full"
        onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
        <div
          className={`sce-page-search${disabled ? " pointer-events-none opacity-50" : ""}`}
          onClick={() => !disabled && inputRef.current?.focus()}
        >
          {loading ? (
            <Loader2 className="h-4 w-4 flex-shrink-0 animate-spin text-[var(--muted)]" />
          ) : (
            <Search className="h-4 w-4 flex-shrink-0 text-[var(--muted)]" />
          )}
          <input
            ref={inputRef}
            id={`${listboxId}-input`}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={() => {
              if (results.length > 0) setOpen(true);
            }}
            placeholder={placeholder}
            disabled={disabled}
            autoComplete="off"
            spellCheck={false}
            aria-expanded={open}
            aria-haspopup="listbox"
            aria-autocomplete="list"
            aria-label={label}
            aria-busy={loading}
            aria-controls={open ? listboxId : undefined}
            aria-activedescendant={open && results[focusedIndex] ? `${listboxId}-${focusedIndex}` : undefined}
            role="combobox"
            data-testid={`${testIdPrefix}-search`}
          />
          {query.length > 0 ? (
            <button
              type="button"
              tabIndex={-1}
              onClick={() => {
                setQuery("");
                setResults([]);
                setOpen(false);
                inputRef.current?.focus();
              }}
              className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-slate-200"
              aria-label="Suche leeren"
            >
              <X className="h-3 w-3" />
            </button>
          ) : null}
        </div>

        {!loading && query.length > 0 && query.length < 2 ? (
          <p className="mt-1.5 text-[11px] text-[var(--muted)]">Mindestens 2 Zeichen eingeben.</p>
        ) : null}
        {error ? <p role="alert" className="mt-1.5 text-xs text-rose-600">{error}</p> : null}
        {!loading && !error && !open && query.trim().length >= 2 && results.length === 0 ? (
          <p className="mt-1.5 text-xs italic text-[var(--muted)]">Keine Personen gefunden.</p>
        ) : null}

        <span role="status" className="sr-only">
          {loading ? "Suche läuft" : open ? `${results.length} Treffer geladen` : ""}
        </span>
        {!disabled && open && results.length > 0 ? (
          <div className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-64 overflow-y-auto rounded-[var(--radius-xl)] border border-[var(--border-strong)] bg-[var(--surface)] py-1 shadow-[var(--shadow-lg)]">
            {results.length>1 && <button type="button" disabled={disabled || loading} onMouseDown={event => event.preventDefault()} onClick={addLoaded}
              className="sticky top-0 z-10 min-h-11 w-full border-b border-[var(--border)] bg-[var(--surface)] px-3 text-left text-sm font-medium text-[var(--sce-primary)]">
              Alle {results.length} geladenen Treffer auswählen
            </button>}
            <ul id={listboxId} role="listbox" aria-label={label}>
            {results.map((person, index) => {
              const personLabel = getPersonLabel(person);
              const subtitle = person.email || person.phone || null;
              const isFocused = index === focusedIndex;
              return (
                <li key={person.id} id={`${listboxId}-${index}`} role="option" aria-selected={isFocused} className="scroll-mt-14">
                  <button
                    type="button"
                    disabled={disabled}
                    onMouseDown={event => event.preventDefault()}
                    onClick={() => addPerson(person)}
                    onMouseEnter={() => setFocusedIndex(index)}
                    className={`flex min-h-11 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors${
                      isFocused ? " bg-[var(--surface-2)]" : " hover:bg-[var(--surface-2)]"
                    }`}
                  >
                    <PersonAvatar name={personLabel} imageUrl={person.imageUrl} />
                    <div className="min-w-0 flex-1">
                      <p className="[overflow-wrap:anywhere] text-sm font-medium text-[var(--foreground)]">{personLabel}</p>
                      {subtitle ? (
                        <p className="[overflow-wrap:anywhere] text-xs text-[var(--muted)]">{subtitle}</p>
                      ) : null}
                    </div>
                  </button>
                </li>
              );
            })}
            </ul>
          </div>
        ) : null}
      </div>
    </div>
  );
}
