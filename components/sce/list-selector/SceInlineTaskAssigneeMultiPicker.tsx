"use client";
import { PersonAvatar } from "@/components/shared/PersonAvatar";
import { lazy, Suspense, useEffect, useId, useMemo, useRef, useState } from "react";
import { Loader2, Search, X } from "lucide-react";
import { useSceListSelectorQuery, type SceListSelectorFetchParams } from "@/lib/sce/list-selector/use-sce-list-selector-query";
import type { SceSelectorDiscoverResponse, SceSelectorItem } from "@/lib/sce/list-selector/types";
import { SCE_SELECTOR_MIN_SEARCH_LENGTH } from "@/lib/sce/list-selector/sources/constants";
import { fetchWithSceSelectorTimeout } from "@/lib/sce/list-selector/fetch-with-timeout";
import { sceSelectorDiscoverErrorForHttpStatus } from "@/lib/sce/list-selector/selector-discover-api-errors";

// Blank tasks need the search box immediately. Fetch the selection review only
// when there are people to display, keeping the form value outside Suspense.
const SelectedPeople = lazy(() => import("./SelectedPeople").then(module => ({ default: module.SelectedPeople })));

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

// Keep the URL independent of selection size. The server still scopes results to
// eligible task assignees. The current and locked accounts are filtered below.
async function discoverAssignees({ query, cursors, signal }: SceListSelectorFetchParams) {
  if (query.trim().length < SCE_SELECTOR_MIN_SEARCH_LENGTH) return { groups: [] };
  const page = cursors ? `&cursors=${encodeURIComponent(JSON.stringify(cursors))}` : "";
  const url = `/api/sce/selector/discover?authContext=TASK_ASSIGNMENT&category=all&q=${encodeURIComponent(query.trim())}&sources=PERSON${page}`;
  const response = await fetchWithSceSelectorTimeout(url, { signal, cache: "no-store" });
  const data = await response.json() as SceSelectorDiscoverResponse;
  if (!response.ok || data.noAccess || data.error) {
    return { groups: [], noAccess: !!data.noAccess, error: sceSelectorDiscoverErrorForHttpStatus(response.status, data.error) };
  }
  return { groups: data.groups.filter(group => group.type === "PERSON") };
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

  const search = useSceListSelectorQuery({
    open: !disabled && allowAdd,
    enabledTypes: ["PERSON"],
    fetchResults: discoverAssignees,
  });
  const { query, setQuery, error, loadingMore } = search;
  const loading = search.loading && query.trim().length >= SCE_SELECTOR_MIN_SEARCH_LENGTH;
  const [active, setOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const group = search.groups.find(entry => entry.type === "PERSON");
  const more = !!group?.hasMore && !!group.nextCursor;
  const unavailable = new Set([...selectedUserIds, ...locked]);
  for (const item of group?.items ?? []) {
    const id = linkedUserIdFromItem(item);
    if (item.disabled && id) unavailable.add(id);
  }
  const results = (group?.items ?? []).filter(item => {
    const id = linkedUserIdFromItem(item);
    if (item.type !== "PERSON" || !item.id || !id || unavailable.has(id)) return false;
    unavailable.add(id);
    return true;
  });
  const open = active && allowAdd && !disabled && !loading && !error && (results.length > 0 || more);

  useEffect(() => {
    if (!open) return;
    if (!results.length) return;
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

  function addItem(item: SceSelectorItem) {
    const userId = linkedUserIdFromItem(item);
    if (disabled || !allowAdd || item.disabled || !userId || locked.has(userId) || selectedUserIds.includes(userId)) return;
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
    setOpen(false);
    setFocusedIndex(0);
    inputRef.current?.focus();
  }

  function addLoaded() {
    if (disabled || !allowAdd || loading || loadingMore || !open) return;
    const next = new Set(selectedUserIds);
    const entries = results.flatMap(item=>{
      const id=linkedUserIdFromItem(item);
      if (!id || item.disabled || locked.has(id) || next.has(id)) return [];
      next.add(id);
      return [{userId:id,personId:item.id,label:item.label,imageUrl:typeof item.metadata?.imageUrl==="string"?item.metadata.imageUrl:null,description:item.description}];
    });
    if (!entries.length) return;
    onSelectedUserIdsChange([...next]);
    onSelectionKnown?.(entries);
    setQuery("");
    setOpen(false);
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
        if (open && results[focusedIndex]) addItem(results[focusedIndex]);
        break;
      case "Escape":
        e.preventDefault();
        setOpen(false);
        setQuery("");
        break;
    }
  }

  return (
    <div className="space-y-1.5" data-testid={testIdPrefix}>
      {hideLabel || !label ? null : (
        <label htmlFor={`${listboxId}-input`} className="text-xs font-medium text-[var(--text-2)]">{label}</label>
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
      {selectedUserIds.length > 0 && (
        <Suspense fallback={<p role="status" className="min-h-11 text-sm">{selectedUserIds.length} ausgewählt · Wird geladen …</p>}>
          <SelectedPeople ids={selectedUserIds} known={knownByUserId} locked={locked}
            change={onSelectedUserIdsChange} disabled={disabled} label={label} testIdPrefix={testIdPrefix} />
        </Suspense>
      )}
      <div ref={containerRef} className="relative w-full"
        onBlur={event => { if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false); }}>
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
              id={`${listboxId}-input`}
              type="text"
              value={query}
              onChange={event => { setQuery(event.target.value); setOpen(true); setFocusedIndex(0); }}
              onKeyDown={handleKeyDown}
              onFocus={() => setOpen(true)}
              placeholder={placeholder}
              disabled={disabled}
              autoComplete="off"
              spellCheck={false}
              aria-expanded={open}
              aria-haspopup="listbox"
              aria-autocomplete="list"
              aria-label={label}
              aria-busy={loading || loadingMore}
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
                  setOpen(false);
                  inputRef.current?.focus();
                }}
                className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full text-[var(--muted)] transition hover:bg-[var(--surface-2)]"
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
        {error ? <p role="alert" className="mt-1.5 text-xs text-rose-600">{error}</p> : null}
        {!loading && !error && !more && query.trim().length >= SCE_SELECTOR_MIN_SEARCH_LENGTH && results.length === 0 ? (
          <p className="mt-1.5 text-xs italic text-[var(--muted)]">Keine Personen gefunden.</p>
        ) : null}

        <span role="status" className="sr-only">
          {loading ? "Suche läuft" : open ? `${results.length} Treffer geladen` : ""}
        </span>
        {open ? (
          <div className="absolute left-0 right-0 top-full z-50 mt-1.5 max-h-56 overflow-y-auto rounded-[var(--radius-xl)] border border-[var(--border-strong)] bg-[var(--surface)] py-1 shadow-[var(--shadow-lg)]">
            {results.length>1 && <button type="button" disabled={disabled || loading || loadingMore} onMouseDown={event => event.preventDefault()} onClick={addLoaded}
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
                    disabled={disabled}
                    onMouseDown={event => event.preventDefault()}
                    onClick={() => addItem(item)}
                    onMouseEnter={() => setFocusedIndex(index)}
                    className={`flex min-h-11 w-full items-center gap-3 px-4 py-2.5 text-left transition-colors${
                      isFocused ? " bg-[var(--surface-2)]" : " hover:bg-[var(--surface-2)]"
                    }`}
                  >
                    <PersonAvatar name={item.label} imageUrl={typeof item.metadata?.imageUrl === "string" ? item.metadata.imageUrl : null} />
                    <div className="min-w-0 flex-1">
                      <p className="[overflow-wrap:anywhere] text-sm font-medium text-[var(--foreground)]">{item.label}</p>
                      {subtitle ? (
                        <p className="[overflow-wrap:anywhere] text-xs text-[var(--muted)]">{subtitle}</p>
                      ) : null}
                    </div>
                  </button>
                </li>
              );
            })}
            </ul>
            {more && (
              <button type="button" className="min-h-11 w-full px-3 text-left text-sm font-medium text-[var(--sce-primary)]"
                aria-disabled={loadingMore}
                onMouseDown={event => event.preventDefault()}
                onClick={() => { if (!loadingMore) search.loadMore("PERSON"); }}>
                {loadingMore ? "Weitere Treffer werden geladen …" : "Weitere Treffer laden"}
              </button>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}
