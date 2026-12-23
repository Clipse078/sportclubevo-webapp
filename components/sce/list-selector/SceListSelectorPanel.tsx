"use client";
import { SelectionActions } from "./SelectionActions";
import { PersonAvatar } from "@/components/shared/PersonAvatar";

import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import {
  Building2,
  Check,
  Mail,
  Search,
  User,
  UserCircle2,
  Users,
} from "lucide-react";
import { Sheet } from "@/components/ui/Sheet";
import { Button } from "@/components/ui/Button";
import {
  SCE_SELECTOR_CATEGORY_TABS,
  sceSelectorPresentation,
  sceSelectorTypeToCategoryId,
  type SceSelectorCategoryId,
} from "@/lib/sce/list-selector/entity-presentation";
import {
  useSceListSelectorQuery,
  type SceListSelectorFetchParams,
} from "@/lib/sce/list-selector/use-sce-list-selector-query";
import type {
  SceSelectorPick,
  SceSelectorResultGroup,
  SceSelectorSelectionMode,
  SceSelectorSourceType,
} from "@/lib/sce/list-selector/types";
import { sceSelectorPickKey } from "@/lib/sce/list-selector/types";

function SelectorTypeIcon({ type }: { type: SceSelectorSourceType }) {
  if (type === "ORG_UNIT") return <Building2 className="h-5 w-5" aria-hidden="true" />;
  if (type === "TEAM" || type === "TARGET_GROUP") {
    return <Users className="h-5 w-5" aria-hidden="true" />;
  }
  if (type === "ROLE") return <UserCircle2 className="h-5 w-5" aria-hidden="true" />;
  if (type === "EXTERNAL_CONTACT") return <Mail className="h-5 w-5" aria-hidden="true" />;
  if (type === "USER") return <UserCircle2 className="h-5 w-5" aria-hidden="true" />;
  return <User className="h-5 w-5" aria-hidden="true" />;
}

function DiscoverRowSkeleton() {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-transparent px-3 py-3">
      <div className="h-10 w-10 shrink-0 animate-pulse rounded-full bg-[var(--surface-2)]" />
      <div className="min-w-0 flex-1 space-y-2">
        <div className="h-4 w-40 animate-pulse rounded bg-[var(--surface-2)]" />
        <div className="h-3 w-56 animate-pulse rounded bg-[var(--surface-2)]" />
      </div>
      <div className="h-5 w-5 shrink-0 animate-pulse rounded bg-[var(--surface-2)]" />
    </div>
  );
}

export type SceListSelectorPanelHost = "sheet" | "embedded";

export type SceListSelectorPanelProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  searchPlaceholder?: string;
  enabledTypes: readonly SceSelectorSourceType[];
  mode?: SceSelectorSelectionMode;
  /** Keys `${type}:${id}` already committed in parent state. */
  committedKeys?: ReadonlySet<string>;
  fetchResults: (params: SceListSelectorFetchParams) => Promise<{
    groups: SceSelectorResultGroup[];
    noAccess?: boolean;
    error?: string;
  }>;
  onPick?: (pick: SceSelectorPick) => void;
  onConfirm?: (picks: SceSelectorPick[]) => void;
  disabled?: boolean;
  testIdPrefix?: string;
  getCategoryTestId?: (category: SceSelectorCategoryId) => string;
  getOptionTestId?: (type: SceSelectorSourceType, id: string) => string;
  panelTestId?: string;
  searchTestId?: string;
  confirmTestId?: string;
  emptyStateTestId?: string;
  /** When false, single-select rows apply without closing the sheet (Communication composer). */
  dismissOnSinglePick?: boolean;
  /** Sheet (default) or composer-safe embedded region without a second focus trap. */
  host?: SceListSelectorPanelHost;
};

export function SceListSelectorPanel(props: SceListSelectorPanelProps) {
  const scope = [...new Set(props.enabledTypes)].sort().join(",");
  return <SelectorSession key={`${props.mode ?? "single"}:${scope}`} {...props} />;
}

function SelectorSession({
  open,
  onOpenChange,
  title,
  description,
  searchPlaceholder = "Suchen …",
  enabledTypes,
  mode = "single",
  committedKeys,
  fetchResults,
  onPick,
  onConfirm,
  disabled,
  testIdPrefix = "sce-list-selector",
  getCategoryTestId,
  getOptionTestId,
  panelTestId,
  searchTestId,
  confirmTestId,
  emptyStateTestId,
  dismissOnSinglePick = true,
  host = "sheet",
}: SceListSelectorPanelProps) {
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const statusId = useId();
  const [pending, setPending] = useState<Map<string, SceSelectorPick>>(() => new Map());
  const [focusIndex, setFocusIndex] = useState(0);

  const enabledSet = useMemo(() => new Set(enabledTypes), [enabledTypes]);

  const visibleTabs = useMemo(
    () =>
      SCE_SELECTOR_CATEGORY_TABS.filter((tab) => {
        if (tab.type === "all") return true;
        return enabledSet.has(tab.type);
      }),
    [enabledSet],
  );

  const resetPending = useCallback(() => setPending(new Map()), []);
  const queryState = useSceListSelectorQuery({
    open,
    enabledTypes,
    fetchResults,
    onReset: resetPending,
  });

  const groups = queryState.groups.filter(group => enabledSet.has(group.type));
  const options = groups.flatMap(group => group.items);
  const available = new Map<string, SceSelectorPick>();
  const unavailable = new Set<string>(committedKeys);
  for (const item of options) {
    const { type, id, label, description, metadata } = item;
    const key = sceSelectorPickKey(type, id);
    if (item.disabled) unavailable.add(key);
    else if (!unavailable.has(key)) available.set(key, { type, id, label, description, metadata });
  }
  const pendingPicks = [...pending].flatMap(([key, pick]) =>
    unavailable.has(key) ? [] : [available.get(key) ?? pick],
  );
  // Discard revoked choices permanently, even after switching to a different search.
  useEffect(() => {
    if (!open || pendingPicks.length === pending.size) return;
    setPending(new Map(pendingPicks.map(pick => [sceSelectorPickKey(pick.type, pick.id), pick])));
  }, [open, pendingPicks, pending.size]);

  useEffect(() => {
    if (!open) return undefined;
    const initialFocus = document.activeElement;
    const handle = window.setTimeout(() => {
      // Do not pull focus back from a result the user has already selected.
      if (document.activeElement === initialFocus) searchRef.current?.focus();
    }, 50);
    return () => window.clearTimeout(handle);
  }, [open]);

  useEffect(() => {
    // Reset keyboard focus when the result set changes (APG listbox guidance).
    // eslint-disable-next-line react-hooks/set-state-in-effect -- intentional focus reset on new results
    setFocusIndex(0);
  }, [queryState.category, queryState.query, queryState.groups]);

  function isCommitted(type: SceSelectorSourceType, id: string): boolean {
    return committedKeys?.has(sceSelectorPickKey(type, id)) ?? false;
  }

  function isSelected(type: SceSelectorSourceType, id: string): boolean {
    const key = sceSelectorPickKey(type, id);
    if (mode === "multiple") {
      return (available.has(key) && pending.has(key)) || isCommitted(type, id);
    }
    return isCommitted(type, id);
  }

  function togglePending(pick: SceSelectorPick) {
    const key = sceSelectorPickKey(pick.type, pick.id);
    setPending((prev) => {
      const next = new Map(prev);
      if (next.has(key)) next.delete(key);
      else next.set(key, pick);
      return next;
    });
  }

  function handleRowActivate(pick: SceSelectorPick) {
    if (disabled || queryState.loading || queryState.error || queryState.noAccess) return;
    const choice = available.get(sceSelectorPickKey(pick.type, pick.id));
    if (!choice) return;
    if (mode === "multiple") {
      togglePending(choice);
      return;
    }
    onPick?.(choice);
    if (dismissOnSinglePick) {
      onOpenChange(false);
    }
  }

  function selectLoaded(add:boolean) {
    setPending(prev=>{
      const next = new Map(prev);
      for (const [key,pick] of available) {
        if (add) next.set(key,pick); else next.delete(key);
      }
      return next;
    });
  }
  const pendingCount = pendingPicks.length;
  const selectedHere = [...available.keys()].filter(key => pending.has(key)).length;
  const hidden = pendingCount - selectedHere;
  const busy = queryState.loading || queryState.loadingMore || queryState.shortQuery;
  const cannotConfirm = disabled || busy || !!queryState.error || queryState.noAccess || pendingCount === 0;

  function handleConfirm() {
    if (cannotConfirm) return;
    onConfirm?.(pendingPicks);
    onOpenChange(false);
  }

  function handleCategoryKeyDown(event: KeyboardEvent, tabs: typeof visibleTabs) {
    const currentIndex = tabs.findIndex((tab) => {
      const categoryId: SceSelectorCategoryId =
        tab.id === "all" ? "all" : sceSelectorTypeToCategoryId(tab.type as SceSelectorSourceType);
      return queryState.category === categoryId;
    });
    if (currentIndex < 0) return;
    if (event.key === "ArrowRight") {
      event.preventDefault();
      const next = tabs[(currentIndex + 1) % tabs.length];
      if (!next) return;
      const categoryId: SceSelectorCategoryId =
        next.id === "all" ? "all" : sceSelectorTypeToCategoryId(next.type as SceSelectorSourceType);
      queryState.setCategory(categoryId);
      event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[(currentIndex + 1) % tabs.length]?.focus();
    } else if (event.key === "ArrowLeft") {
      event.preventDefault();
      const prev = tabs[(currentIndex - 1 + tabs.length) % tabs.length];
      if (!prev) return;
      const categoryId: SceSelectorCategoryId =
        prev.id === "all" ? "all" : sceSelectorTypeToCategoryId(prev.type as SceSelectorSourceType);
      queryState.setCategory(categoryId);
      event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[(currentIndex - 1 + tabs.length) % tabs.length]?.focus();
    }
  }

  function handleListKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    const row = target.closest<HTMLElement>("[data-sce-selector-option-index]");
    // Leave Enter and Space on focused buttons (including retry and paging) to the browser.
    if (!row && target !== event.currentTarget) return;
    if (event.key === " " || event.key === "Enter") {
      if (row) return;
      event.preventDefault();
      const item = options[focusIndex];
      if (item) handleRowActivate(item);
      return;
    }
    const index = row ? Number(row.dataset.sceSelectorOptionIndex) : focusIndex;
    const step = event.key === "ArrowDown" || event.key === "Home" ? 1 : -1;
    if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const start = event.key === "Home" ? 0 : event.key === "End" ? options.length - 1 : index + step;
    for (let i = start; i >= 0 && i < options.length; i += step) {
      const item = options[i]!;
      if (!available.has(sceSelectorPickKey(item.type, item.id))) continue;
      listRef.current?.querySelector<HTMLElement>(`[data-sce-selector-option-index="${i}"]`)?.focus();
      break;
    }
  }

  let flatCursor = 0;

  const listContent = (
    <>
      {queryState.loading ? (
        <div
          className="space-y-1 py-1"
          aria-busy="true"
          data-testid={`${testIdPrefix}-loading`}
        >
          {Array.from({ length: 6 }).map((_, i) => (
            <DiscoverRowSkeleton key={i} />
          ))}
        </div>
      ) : null}
      {queryState.error ? (
        <div className="space-y-3 py-2">
          <p className="text-sm text-red-600" role="alert" data-testid={`${testIdPrefix}-error`}>
            {queryState.error}
          </p>
          <Button type="button" variant="secondary" onClick={queryState.retry}>
            Erneut versuchen
          </Button>
        </div>
      ) : null}
      {!queryState.loading && !queryState.error && queryState.noAccess ? (
        <p className="py-6 text-sm text-[var(--text-2)]" data-testid={`${testIdPrefix}-no-access`}>
          Keine verfügbaren Empfänger.
        </p>
      ) : null}
      {!queryState.loading && !queryState.error && !queryState.noAccess && groups.length === 0 ? (
        <p
          className="py-6 text-sm text-[var(--text-2)]"
          data-testid={emptyStateTestId ?? `${testIdPrefix}-empty`}
        >
          {queryState.resultCount === 0 ? queryState.statusMessage : "Keine passenden Einträge vorhanden."}
        </p>
      ) : null}
      {queryState.loadingMore ? (
        <p className="py-2 text-sm text-[var(--text-2)]" data-testid={`${testIdPrefix}-loading-more`}>
          Weitere Einträge werden geladen …
        </p>
      ) : null}
      {!queryState.loading && !queryState.error
        ? groups.map((group) => (
            <div key={group.type} className="mb-5 last:mb-0">
              <p className="mb-2 border-b border-[var(--border)] pb-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
                {group.heading}
              </p>
              <ul
                role="listbox"
                aria-multiselectable={mode === "multiple"}
                aria-label={group.heading}
                className="space-y-1"
              >
                {group.items.map((option) => {
                  const committed = isCommitted(option.type, option.id);
                  const selected = isSelected(option.type, option.id);
                  const pendingActive =
                    mode === "multiple" && !committed && selected;
                  const rowDisabled = disabled || committed || option.disabled;
                  const presentation = sceSelectorPresentation(option.type);
                  const secondary =
                    option.description?.trim() || presentation.typeLabel;
                  const optionIndex = flatCursor;
                  flatCursor += 1;
                  const isFocused = optionIndex === focusIndex;
                  return (
                    <li key={`${option.type}-${option.id}`}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={selected}
                        disabled={rowDisabled}
                        onFocus={() => setFocusIndex(optionIndex)}
                        data-sce-selector-option-index={optionIndex}
                        className={`flex w-full min-h-12 items-center gap-3 rounded-lg border px-3 py-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)] ${
                          selected
                            ? "border-[var(--sce-primary)]/40 bg-[var(--sce-primary)]/5"
                            : isFocused
                              ? "border-[var(--border)] bg-[var(--surface-2)]"
                              : "border-transparent hover:border-[var(--border)] hover:bg-[var(--surface-2)]"
                        } disabled:cursor-not-allowed disabled:opacity-60`}
                        data-testid={
                          getOptionTestId?.(option.type, option.id) ??
                          `${testIdPrefix}-option-${option.type}-${option.id}`
                        }
                        onClick={() =>
                          handleRowActivate(option)
                        }
                      >
                        {option.type === "PERSON" || option.type === "USER" ? (
                          <PersonAvatar name={option.label} imageUrl={typeof option.metadata?.imageUrl === "string" ? option.metadata.imageUrl : null} size={40} />
                        ) : <span
                          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[var(--surface-2)] text-[var(--sce-primary)]"
                          aria-hidden="true"
                        >
                          <SelectorTypeIcon type={option.type} />
                        </span>}
                        <span className="min-w-0 flex-1">
                          <span className="block [overflow-wrap:anywhere] font-medium text-[var(--foreground)]">
                            {option.label}
                          </span>
                          {secondary ? (
                            <span className="mt-0.5 block [overflow-wrap:anywhere] text-sm text-[var(--text-2)]">
                              {secondary}
                            </span>
                          ) : null}
                          {option.disabled && !committed && (
                            <span className="block text-xs [overflow-wrap:anywhere]">
                              {option.disabledReason?.trim() || "Nicht auswählbar"}
                            </span>
                          )}
                          {committed ? (
                            <span className="mt-0.5 block text-xs text-[var(--muted)]">
                              Bereits hinzugefügt
                            </span>
                          ) : null}
                        </span>
                        <span
                          className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                            pendingActive || (mode === "single" && committed) || selected
                              ? "border-[var(--sce-primary)] bg-[var(--sce-primary)] text-white"
                              : "border-[var(--border-strong)] bg-[var(--surface)]"
                          }`}
                          aria-hidden="true"
                        >
                          {selected ? <Check className="h-3.5 w-3.5" strokeWidth={3} /> : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
              {group.hasMore ? (
                <div className="mt-2">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={disabled || queryState.loadingMore}
                    data-testid={`${testIdPrefix}-load-more-${group.type}`}
                    onClick={() => queryState.loadMore(group.type)}
                  >
                    Mehr anzeigen
                  </Button>
                </div>
              ) : null}
            </div>
          ))
        : null}
    </>
  );

  const multipleFooter =
    mode === "multiple" ? (
      <div className="flex w-full flex-wrap items-center justify-between gap-3">
        <p
          className="text-sm font-medium text-[var(--foreground)]"
          role="status"
          data-testid={`${testIdPrefix}-pending-count`}
        >
          {pendingCount} ausgewählt
          {hidden > 0 && !busy && !queryState.error && ` · ${hidden} ausserhalb der geladenen Treffer`}
        </p>
        {hidden > 0 && !busy && !queryState.error && !disabled && (
          <button type="button" className="min-h-11 text-sm underline"
            onClick={() => setPending(prev => new Map([...prev].filter(([key]) => available.has(key))))}>
            Ausgeblendete abwählen ({hidden})
          </button>
        )}
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
            Abbrechen
          </Button>
          <Button
            type="button"
            variant="primary"
            disabled={cannotConfirm}
            data-testid={confirmTestId ?? `${testIdPrefix}-confirm`}
            onClick={handleConfirm}
          >
            {pendingCount === 1 ? "1 übernehmen" : `${pendingCount} übernehmen`}
          </Button>
        </div>
      </div>
    ) : null;

  const singleFooter =
    mode === "single" ? (
      <div className="flex w-full justify-end">
        <Button type="button" variant="secondary" onClick={() => onOpenChange(false)}>
          Schliessen
        </Button>
      </div>
    ) : null;

  const panelBody = (
    <div
      className="flex min-h-0 flex-1 flex-col gap-4"
      data-testid={panelTestId ?? `${testIdPrefix}-panel`}
    >
      <div className="relative shrink-0">
        <Search
          className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--muted)]"
          aria-hidden="true"
        />
        <input
          ref={searchRef}
          type="search"
          autoComplete="off"
          className="fca-input fca-search-input min-h-11 w-full text-base"
          placeholder={searchPlaceholder}
          value={queryState.query}
          onChange={(e) => queryState.setQuery(e.target.value)}
          data-testid={searchTestId ?? `${testIdPrefix}-search`}
          aria-label="Suche"
          onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }}
          disabled={disabled}
        />
      </div>
      <div
        className="flex shrink-0 gap-1 overflow-x-auto pb-1 [-ms-overflow-style:none] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        role="tablist"
        aria-label="Kategorien"
        onKeyDown={(event) => handleCategoryKeyDown(event, visibleTabs)}
      >
        {visibleTabs.map((tab) => {
          const categoryId: SceSelectorCategoryId =
            tab.id === "all"
              ? "all"
              : sceSelectorTypeToCategoryId(tab.type as SceSelectorSourceType);
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={queryState.category === categoryId}
              className={`shrink-0 rounded-full px-3.5 py-2 text-sm font-medium whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)] ${
                queryState.category === categoryId
                  ? "bg-[var(--sce-primary)] text-white"
                  : "bg-[var(--surface-2)] text-[var(--text-2)] hover:bg-[var(--surface-3)]"
              }`}
              onClick={() => queryState.setCategory(categoryId)}
              data-testid={
                getCategoryTestId?.(categoryId) ?? `${testIdPrefix}-category-${categoryId}`
              }
            >
              {tab.label}
            </button>
          );
        })}
      </div>
      <p id={statusId} className="sr-only" aria-live="polite">
        {queryState.statusMessage}
      </p>
      {mode==="multiple" && !queryState.noAccess && !queryState.error && !queryState.loading && (
        <SelectionActions total={available.size}
          selected={selectedHere}
          scope="auswählbare geladene Treffer"
          disabled={disabled || queryState.loadingMore}
          add={()=>selectLoaded(true)} remove={()=>selectLoaded(false)} />
      )}
      <div
        ref={listRef}
        className="min-h-[12rem] max-h-[min(24rem,50vh)] flex-1 overflow-y-auto pr-1 outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]"
        tabIndex={0}
        role="region"
        aria-label="Suchergebnisse"
        aria-busy={queryState.loading || queryState.loadingMore}
        onKeyDown={handleListKeyDown}
      >
        {listContent}
      </div>
    </div>
  );

  if (host === "embedded") {
    if (!open) return null;
    return (
      <section
        className="mt-2 space-y-3 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-3"
        aria-label={title}
        data-testid={`${testIdPrefix}-embedded-host`}
      >
        <div className="space-y-1">
          <h4 className="text-sm font-semibold text-[var(--foreground)]">{title}</h4>
          {description ? (
            <p className="text-xs text-[var(--text-2)]">{description}</p>
          ) : null}
        </div>
        {panelBody}
        {multipleFooter ?? singleFooter}
      </section>
    );
  }

  return (
    <Sheet
      open={open}
      onClose={() => onOpenChange(false)}
      title={title}
      description={description}
      footer={multipleFooter ?? singleFooter}
    >
      {panelBody}
    </Sheet>
  );
}
