"use client";
import { PersonAvatar } from "@/components/shared/PersonAvatar";


import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import type { SceSelectorItem } from "@/lib/sce/list-selector/types";
import { SCE_SELECTOR_MIN_SEARCH_LENGTH } from "@/lib/sce/list-selector/sources/constants";
import { fetchWithSceSelectorTimeout } from "@/lib/sce/list-selector/fetch-with-timeout";
import { sceSelectorDiscoverErrorForHttpStatus } from "@/lib/sce/list-selector/selector-discover-api-errors";

export type SceInlineTaskAssigneeChip = {
  userId: string;
  personId: string;
  label: string;
  imageUrl?: string | null;
  description?: string | null;
};

type Props = {
  label?: string;
  hideLabel?: boolean;
  fieldName?: string;
  form?: string;
  omitHiddenField?: boolean;
  selectedUserIds: string[];
  onSelectedUserIdsChange: (userIds: string[]) => void;
  onSelectionKnown?: (entries: SceInlineTaskAssigneeChip[]) => void;
  knownByUserId?: Map<string, SceInlineTaskAssigneeChip>;
  disabled?: boolean;
  lockedUserIds?: readonly string[];
  allowAdd?: boolean;
  placeholder?: string;
  testIdPrefix?: string;
};


function linkedUserIdFromItem(item: SceSelectorItem): string | null {
  const linked = item.metadata?.linkedUserId;
  return typeof linked === "string" && linked.length > 0 ? linked : null;
}

export function SceInlineTaskAssigneeMultiPicker({
  label = "Verantwortlich",
  hideLabel = false,
  fieldName,
  form,
  omitHiddenField = false,
  selectedUserIds,
  onSelectedUserIdsChange,
  onSelectionKnown,
  knownByUserId,
  disabled = false,
  lockedUserIds = [],
  allowAdd = true,
  placeholder = "Personen suchen …",
  testIdPrefix = "sce-inline-task-assignee-picker",
}: Props) {
  const instanceId = useId();
  const listboxId = `sce-inline-task-assignee-listbox-${instanceId}`;
  const locked = useMemo(() => new Set(lockedUserIds), [lockedUserIds]);

  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SceSelectorItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(0);

  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const selectedRef = useRef(selectedUserIds);
  selectedRef.current = selectedUserIds;

  useEffect(() => {
    clearTimeout(debounceRef.current);
    setError(null);

    if (query.trim().length < SCE_SELECTOR_MIN_SEARCH_LENGTH) {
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
        const excludeParam =
          selectedRef.current.length > 0
            ? `&excludeUserIds=${encodeURIComponent(selectedRef.current.join(","))}`
            : "";
        const url = `/api/sce/selector/discover?authContext=TASK_ASSIGNMENT&category=all&q=${encodeURIComponent(query.trim())}&sources=PERSON${excludeParam}`;
        const res = await fetchWithSceSelectorTimeout(url, { signal: controller.signal });
        const data = (await res.json()) as {
          groups?: Array<{ type: string; items: SceSelectorItem[] }>;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(sceSelectorDiscoverErrorForHttpStatus(res.status, data.error));
        }
        const items =
          data.groups?.flatMap((group) =>
            group.type === "PERSON" ? group.items : [],
          ) ?? [];
        const eligible = items.filter((item) => {
          const userId = linkedUserIdFromItem(item);
          return userId && !selectedRef.current.includes(userId);
        });
        if (controller.signal.aborted) return;
        setResults(eligible);
        setOpen(eligible.length > 0);
        setFocusedIndex(0);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : "Suche fehlgeschlagen.");
        setResults([]);
        setOpen(false);
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }, 250);

    return () => {
      clearTimeout(debounceRef.current);
      controller.abort();
    };
  }, [query]);

  useEffect(() => {
    if (!open) return;
    document.getElementById(`${listboxId}-${focusedIndex}`)?.scrollIntoView?.({ block: "nearest" });
  }, [open, listboxId, focusedIndex]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  function addItem(item: SceSelectorItem) {
    const userId = linkedUserIdFromItem(item);
    if (!userId || selectedUserIds.includes(userId)) return;
    const next = [...selectedUserIds, userId];
    onSelectedUserIdsChange(next);
    onSelectionKnown?.([
      {
        userId,
        personId: item.id,
        label: item.label,
        imageUrl: typeof item.metadata?.imageUrl === "string" ? item.metadata.imageUrl : null,
        description: item.description,
      },
    ]);
    setQuery("");
    setResults([]);
    setOpen(false);
    setFocusedIndex(0);
    inputRef.current?.focus();
  }

  function removeUserId(userId: string) {
    if (locked.has(userId)) return;
    onSelectedUserIdsChange(selectedUserIds.filter((id) => id !== userId));
  }

  function addLoaded() {
    if (disabled || loading || !open) return;
    const next = new Set(selectedUserIds);
    const entries = results.flatMap(item=>{
      const id=linkedUserIdFromItem(item);
      if (!id || next.has(id)) return [];
      next.add(id);
      return [{userId:id,personId:item.id,label:item.label,imageUrl:typeof item.metadata?.imageUrl==="string"?item.metadata.imageUrl:null,description:item.description}];
    });
    if (!entries.length) return;
    onSelectedUserIdsChange([...next]);
    onSelectionKnown?.(entries);
    setQuery("");
    setOpen(false);
    setResults([]);
    setFocusedIndex(0);
    inputRef.current?.focus();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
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
        if (open && results[focusedIndex]) addItem(results[focusedIndex]);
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
        <label className="text-xs font-medium text-[var(--text-2)]">{label}</label>
      )}
      {omitHiddenField || !fieldName ? null : (
        <input
          type="hidden"
          name={fieldName}
          form={form}
          value={selectedUserIds.join(",")}
          readOnly
        />
      )}
      {!disabled && selectedUserIds.length>1 && <button type="button" className="min-h-11 text-sm font-medium text-[var(--sce-primary)]" disabled={selectedUserIds.every(id=>locked.has(id))}
        onClick={()=>onSelectedUserIdsChange(selectedUserIds.filter(id=>locked.has(id)))}>
        Alle bearbeitbaren abwählen ({selectedUserIds.filter(id=>!locked.has(id)).length})
      </button>}
      <div ref={containerRef} className="relative w-full">
        {selectedUserIds.length > 0 ? (
          <div className="mb-2 flex flex-wrap items-center gap-1.5" data-testid={`${testIdPrefix}-chips`}>
            {selectedUserIds.map((userId) => {
              const known = knownByUserId?.get(userId);
              const chipLabel = known?.label ?? userId;
              return (
                <span
                  key={userId}
                  className="inline-flex max-w-full items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-2)]/60 pl-2 pr-1 py-0.5 text-xs text-[var(--text-2)]"
                  data-testid={`${testIdPrefix}-chip-${userId}`}
                >
                  <PersonAvatar name={known?.label ?? ""} imageUrl={known?.imageUrl} size={20} />
                  <span className="truncate">{chipLabel}</span>
                  {disabled || locked.has(userId) ? null : (
                    <button
                      type="button"
                      className="rounded p-0.5 text-[var(--muted)] hover:bg-[var(--surface-3)]"
                      aria-label={`${chipLabel} entfernen`}
                      onClick={() => removeUserId(userId)}
                    >
                      <X className="h-3 w-3" aria-hidden="true" />
                    </button>
                  )}
                </span>
              );
            })}
          </div>
        ) : null}

        {allowAdd ? (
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
                className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-[var(--surface-2)]"
                aria-label="Suche leeren"
              >
                <X className="h-3 w-3" />
              </button>
            ) : null}
          </div>
        ) : null}

        {!loading && query.length > 0 && query.length < SCE_SELECTOR_MIN_SEARCH_LENGTH ? (
          <p className="mt-1.5 text-[11px] text-[var(--muted)]">Mindestens 2 Zeichen eingeben.</p>
        ) : null}
        {error ? <p className="mt-1.5 text-xs text-rose-600">{error}</p> : null}
        {!loading && !error && !open && query.trim().length >= SCE_SELECTOR_MIN_SEARCH_LENGTH && results.length === 0 ? (
          <p className="mt-1.5 text-xs italic text-[var(--muted)]">Keine Personen gefunden.</p>
        ) : null}

        <span role="status" className="sr-only">
          {loading ? "Suche läuft" : open ? `${results.length} Treffer geladen` : ""}
        </span>
        {open && results.length > 0 ? (
          <div className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-56 overflow-y-auto rounded-[var(--radius-xl)] border border-[var(--border-strong)] bg-[var(--surface)] py-1 shadow-[var(--shadow-lg)]">
            {results.length>1 && <button type="button" disabled={disabled || loading} onClick={addLoaded}
              className="sticky top-0 z-10 min-h-11 w-full border-b border-[var(--border)] bg-[var(--surface)] px-3 text-left text-sm font-medium text-[var(--sce-primary)]">
              Alle {results.length} geladenen Treffer auswählen
            </button>}
            <ul id={listboxId} role="listbox" aria-label={label}>
            {results.map((item, index) => {
              const subtitle = item.description ?? null;
              const isFocused = index === focusedIndex;
              return (
                <li key={item.id} id={`${listboxId}-${index}`} role="option" aria-selected={isFocused} className="scroll-mt-14">
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      addItem(item);
                    }}
                    onMouseEnter={() => setFocusedIndex(index)}
                    className={`flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors${
                      isFocused ? " bg-[var(--surface-2)]" : " hover:bg-[var(--surface-2)]"
                    }`}
                  >
                    <PersonAvatar name={item.label} imageUrl={typeof item.metadata?.imageUrl === "string" ? item.metadata.imageUrl : null} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-[var(--foreground)]">{item.label}</p>
                      {subtitle ? (
                        <p className="truncate text-xs text-[var(--muted)]">{subtitle}</p>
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
