"use client";
import { PersonAvatar } from "@/components/shared/PersonAvatar";


/**
 * PeoplePicker — reusable person search + select widget.
 *
 * Features:
 * - Search-as-you-type (300 ms debounce, min 2 chars)
 * - Keyboard navigation (↑ ↓ Enter Escape)
 * - Avatar/initials
 * - Person name + email/phone subtitle
 * - Role badges (Spieler / Trainer)
 * - Single-select: shows selected chip with X to clear
 * - Multi-select: calls onSelect per pick; caller manages chip list + passes excludeIds
 * - Loading, empty, and error states
 * - SCE design tokens only
 * - useId() ensures unique ARIA IDs when multiple instances are mounted on the same page
 */

import { useEffect, useId, useRef, useState } from "react";
import { Loader2, Search, X } from "lucide-react";

export type PersonPickerResult = {
  id: string;
  firstName: string;
  lastName: string;
  displayName: string | null;
  imageUrl?: string | null;
  email: string | null;
  phone: string | null;
  dateOfBirth?: string | null;
  isPlayer?: boolean;
  isTrainer?: boolean;
};

export type PeoplePickerProps = {
  /** Search mode forwarded to /api/people/search */
  mode?: "any" | "player" | "trainer";
  /** Passed to API to filter by team season (birth year, existing members) */
  teamSeasonId?: string;
  /** IDs to exclude from results (already-selected / already-added persons) */
  excludeIds?: string[];
  /** Currently selected person — renders a chip instead of the input */
  selected?: PersonPickerResult | null;
  /** Called when a person is picked from the dropdown */
  onSelect: (person: PersonPickerResult) => void;
  /** Called when the user clears the chip (single-select deselect) */
  onClearSelected?: () => void;
  inputId?: string;
  placeholder?: string;
  disabled?: boolean;
};

function getPersonLabel(p: PersonPickerResult): string {
  return p.displayName || `${p.firstName} ${p.lastName}`;
}


function PeoplePickerLegacySearch({
  mode = "any",
  teamSeasonId,
  excludeIds = [],
  selected = null,
  onSelect,
  onClearSelected,
  inputId,
  placeholder = "Person suchen\u2026",
  disabled = false,
}: PeoplePickerProps) {
  // useId() generates a unique, stable ID per component instance.
  // This prevents duplicate id/aria-controls collisions when multiple
  // PeoplePicker widgets are rendered on the same page simultaneously.
  const instanceId = useId();
  const listboxId = `people-picker-listbox-${instanceId}`;

  const [query, setQuery] = useState("");
  const [dismissed, setDismissed] = useState(false);
  const [response, setResponse] = useState<{
    key: string;
    people: PersonPickerResult[];
    error?: string;
  } | null>(null);
  const [focusedIndex, setFocusedIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const term = query.trim();
  const active = !selected && !disabled && !dismissed && term.length >= 2;
  const key = active
    ? `/api/people/search?q=${encodeURIComponent(term)}&mode=${mode}` +
      (teamSeasonId ? `&teamSeasonId=${encodeURIComponent(teamSeasonId)}` : "")
    : null;
  // Never render or select candidates belonging to an earlier term or roster.
  // Drop a settled response when disabling the picker or changing its context.
  // Re-enabling the same search must still wait for a fresh response.
  if (response && response.key !== key) setResponse(null);
  const current = response?.key === key ? response : null;
  const loading = active && !current;
  const error = current?.error;
  const results = current?.people.filter(person => !excludeIds.includes(person.id)) ?? [];
  const open = results.length > 0;
  const activeIndex = Math.min(focusedIndex, results.length - 1);

  const keyboardMove = useRef(false);
  useEffect(() => {
    if (!open || !keyboardMove.current) return;
    keyboardMove.current = false;
    document.getElementById(`${listboxId}-${activeIndex}`)?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex, listboxId, open]);

  useEffect(() => {
    keyboardMove.current = false;
    if (!key) return;
    const controller = new AbortController();
    const { signal } = controller;
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(key, { cache: "no-store", signal });
        const data = await res.json().catch(() => null);
        if (signal.aborted) return;
        if (!res.ok || !Array.isArray(data)) {
          throw new Error(data?.error ?? "Personensuche fehlgeschlagen.");
        }
        setResponse({ key, people: data });
        setFocusedIndex(0);
      } catch (err) {
        if (signal.aborted) return;
        setResponse({
          key,
          people: [],
          error: err instanceof Error ? err.message : "Fehler bei der Suche.",
        });
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key]);

  function dismiss() {
    setDismissed(true);
    setResponse(null);
  }

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) dismiss();
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  function changeQuery(value: string) {
    if (value.trim() !== term) setResponse(null);
    setQuery(value);
    setDismissed(false);
    setFocusedIndex(0);
  }

  function handleSelect(person: PersonPickerResult) {
    onSelect(person);
    changeQuery("");
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        if (!open) {
          setDismissed(false);
          return;
        }
        keyboardMove.current = true;
        setFocusedIndex(Math.min(activeIndex + 1, results.length - 1));
        break;
      case "ArrowUp":
        e.preventDefault();
        if (!open) return;
        keyboardMove.current = true;
        setFocusedIndex(Math.max(activeIndex - 1, 0));
        break;
      case "Enter":
        e.preventDefault();
        if (open && results[activeIndex]) handleSelect(results[activeIndex]);
        break;
      case "Escape":
        if (!open && !query) return;
        e.stopPropagation();
        e.preventDefault();
        changeQuery("");
        break;
    }
  }

  return (
    <div ref={containerRef} className="relative w-full">
      {/* Single-select chip */}
      {selected ? (
        <div className="flex items-center gap-3 rounded-[var(--radius-lg)] border border-[var(--border-strong)] bg-[var(--surface-2)] px-3 py-2.5">
          <PersonAvatar name={getPersonLabel(selected)} imageUrl={selected.imageUrl} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-[var(--foreground)]">
              {getPersonLabel(selected)}
            </p>
            {selected.email ? (
              <p className="truncate text-xs text-[var(--muted)]">{selected.email}</p>
            ) : selected.phone ? (
              <p className="truncate text-xs text-[var(--muted)]">{selected.phone}</p>
            ) : null}
          </div>
          {onClearSelected ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => {
                onClearSelected();
                setTimeout(() => inputRef.current?.focus(), 0);
              }}
              className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-slate-200 hover:text-[var(--foreground)]"
              aria-label="Auswahl aufheben"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      ) : (
        /* Search input */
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
            id={inputId}
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => changeQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            onFocus={() => setDismissed(false)}
            onBlur={dismiss}
            placeholder={placeholder}
            disabled={disabled}
            autoComplete="off"
            spellCheck={false}
            aria-expanded={open}
            aria-haspopup="listbox"
            aria-autocomplete="list"
            aria-controls={open ? listboxId : undefined}
            aria-busy={loading}
            aria-activedescendant={open ? `${listboxId}-${activeIndex}` : undefined}
            role="combobox"
          />
          {query.length > 0 ? (
            <button
              type="button"
              tabIndex={-1}
              onClick={() => {
                changeQuery("");
                inputRef.current?.focus();
              }}
              className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-slate-200"
              aria-label="Suche leeren"
              disabled={disabled}
            >
              <X className="h-3 w-3" />
            </button>
          ) : null}
        </div>
      )}

      {/* Hint */}
      {!selected && !disabled && !dismissed && term.length === 1 ? (
        <p className="mt-1.5 text-[11px] text-[var(--muted)]">
          Mindestens 2 Zeichen eingeben.
        </p>
      ) : null}

      {/* Error */}
      {error ? (
        <p className="mt-1.5 text-xs text-rose-600">{error}</p>
      ) : null}

      {/* Empty state */}
      {current && !error && !open ? (
        <p role="status" className="mt-1.5 text-xs italic text-[var(--muted)]">
          Keine Personen gefunden.
        </p>
      ) : null}

      {/* Results dropdown */}
      {open && results.length > 0 ? (
        <ul
          id={listboxId}
          role="listbox"
          className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-64 overflow-y-auto rounded-[var(--radius-xl)] border border-[var(--border-strong)] bg-[var(--surface)] py-1 shadow-[var(--shadow-lg)]"
        >
          {results.map((person, index) => {
            const label = getPersonLabel(person);
            const subtitle = person.email || person.phone || null;
            const isFocused = index === activeIndex;

            return (
              <li key={person.id} id={`${listboxId}-${index}`} role="option" aria-selected={isFocused}>
                <button
                  type="button"
                  tabIndex={-1}
                  onMouseDown={(e) => {
                    // Prevent input blur before click registers
                    e.preventDefault();
                    handleSelect(person);
                  }}
                  onMouseMove={() => { keyboardMove.current = false; setFocusedIndex(index); }}
                  className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors${
                    isFocused ? " bg-[var(--surface-2)]" : " hover:bg-[var(--surface-2)]"
                  }`}
                >
                  <PersonAvatar name={label} imageUrl={person.imageUrl} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-[var(--foreground)]">
                      {label}
                    </p>
                    {subtitle ? (
                      <p className="truncate text-xs text-[var(--muted)]">{subtitle}</p>
                    ) : null}
                  </div>
                  {person.isPlayer || person.isTrainer ? (
                    <div className="flex flex-shrink-0 items-center gap-1">
                      {person.isPlayer ? (
                        <span className="sce-role-badge sce-role-badge-player">S</span>
                      ) : null}
                      {person.isTrainer ? (
                        <span className="sce-role-badge sce-role-badge-trainer">T</span>
                      ) : null}
                    </div>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

export function PeoplePicker(props: PeoplePickerProps) {
  return <PeoplePickerLegacySearch {...props} />;
}
