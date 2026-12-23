"use client";
import { PersonAvatar } from "@/components/shared/PersonAvatar";

import { useMemo, useState } from "react";
import { Plus, X } from "lucide-react";
import {
  SceListSelectorPanel,
  type SceListSelectorPanelHost,
} from "@/components/sce/list-selector/SceListSelectorPanel";
import { sceGenericDiscoverFetch } from "@/lib/sce/list-selector/sce-generic-discover-client";
import type { SceSelectorAuthorizationContext } from "@/lib/sce/list-selector/selector-authorization-context";
import type { SceSelectorPick, SceSelectorSourceType } from "@/lib/sce/list-selector/types";
import { sceSelectorPickKey } from "@/lib/sce/list-selector/types";

export type SceChipSelection = {
  id: string;
  label: string;
  imageUrl?: string | null;
  description?: string | null;
};

type Props = {
  label?: string;
  fieldName?: string;
  form?: string;
  omitHiddenField?: boolean;
  hideLabel?: boolean;
  selected: SceChipSelection[];
  selectedIds: string[];
  onSelectedIdsChange: (ids: string[], additions?: SceChipSelection[]) => void;
  onSelectionKnown?: (entries: SceChipSelection[], picks?: SceSelectorPick[]) => void;
  authContext: SceSelectorAuthorizationContext;
  sourceTypes: readonly SceSelectorSourceType[];
  mapPickToId: (pick: SceSelectorPick) => string | null;
  mapPickToChip: (pick: SceSelectorPick) => SceChipSelection;
  disabled?: boolean;
  addButtonLabel?: string;
  dialogTitle?: string;
  dialogDescription?: string;
  testIdPrefix?: string;
  lockedIds?: readonly string[];
  allowAdd?: boolean;
  /** Turn off for controls which persist changes immediately. */
  allowBulkRemove?: boolean;
  excludeUserIds?: readonly string[];
  /** When ids in selectedIds differ from selector pick ids (e.g. task assignee userId vs personId). */
  committedPickKeys?: ReadonlySet<string>;
  searchPlaceholder?: string;
  /** Sheet for standalone forms; embedded for Activity Composer (no nested sheet). */
  panelHost?: SceListSelectorPanelHost;
};

export function SceChipMultiSelectorField({
  label,
  fieldName,
  form,
  omitHiddenField = false,
  hideLabel = false,
  selected,
  selectedIds,
  onSelectedIdsChange,
  onSelectionKnown,
  authContext,
  sourceTypes,
  mapPickToId,
  mapPickToChip,
  disabled = false,
  addButtonLabel = "Hinzufügen",
  dialogTitle = "Auswahl",
  dialogDescription,
  testIdPrefix = "sce-chip-multi-selector",
  lockedIds = [],
  allowAdd = true,
  allowBulkRemove = true,
  excludeUserIds,
  committedPickKeys,
  searchPlaceholder,
  panelHost = "sheet",
}: Props) {
  const [open, setOpen] = useState(false);
  const locked = useMemo(() => new Set(lockedIds), [lockedIds]);

  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const chips = useMemo(() => {
    const known = new Map(selected.map(entry => [entry.id, entry]));
    return selectedIds.flatMap(id => {
      const entry = known.get(id);
      return entry ? [entry] : [];
    });
  }, [selected, selectedIds]);
  const term = query.trim().toLowerCase();
  const matches = term ? chips.filter(entry =>
    entry.label.toLowerCase().includes(term) || entry.description?.toLowerCase().includes(term)
  ) : chips;
  const pageSize = 12;
  const last = Math.max(0, Math.ceil(matches.length / pageSize) - 1);
  const current = Math.min(page, last);
  const start = current * pageSize;
  const editable = new Set(matches.filter(entry => !locked.has(entry.id)).map(entry => entry.id));
  const showSearch = chips.length > pageSize || !!query;
  const showKinds = sourceTypes.includes("TEAM") && sourceTypes.includes("ORG_UNIT");

  const fetchResults = useMemo(
    () =>
      sceGenericDiscoverFetch({
        authContext,
        sourceTypes,
        // Already-selected ids are suppressed in the panel via committedPickKeys only.
        // Do not pass persistence ids (e.g. assignee userIds) as excludeUserIds — that
        // wrongly hides eligible Persons server-side (TASK_ASSIGNMENT / Person.id vs User.id).
        excludeUserIds: excludeUserIds ?? [],
      }),
    [authContext, excludeUserIds, sourceTypes],
  );

  const committedKeys = useMemo(() => {
    if (committedPickKeys) return committedPickKeys;
    const type = sourceTypes[0] ?? "PERSON";
    return new Set(selectedIds.map((id) => sceSelectorPickKey(type, id)));
  }, [committedPickKeys, selectedIds, sourceTypes]);

  function removeId(id: string) {
    if (disabled || locked.has(id)) return;
    onSelectedIdsChange(selectedIds.filter((x) => x !== id));
  }

  function handleConfirm(picks: SceSelectorPick[]) {
    if (disabled || !allowAdd) return;
    const nextKnown: SceChipSelection[] = [];
    const appliedPicks: SceSelectorPick[] = [];
    const nextIds = new Set(selectedIds);
    for (const pick of picks) {
      const id = mapPickToId(pick);
      if (!id || nextIds.has(id)) continue;
      nextIds.add(id);
      const chip = mapPickToChip(pick);
      nextKnown.push(typeof pick.metadata?.imageUrl === "string" ? { ...chip, imageUrl: pick.metadata.imageUrl } : chip);
      appliedPicks.push(pick);
    }
    if (nextKnown.length > 0) {
      onSelectionKnown?.(nextKnown, appliedPicks);
      onSelectedIdsChange([...nextIds], nextKnown);
      setQuery("");
      setPage(Math.floor((nextIds.size - 1) / pageSize));
    }
    setOpen(false);
  }

  return (
    <div className="space-y-1" data-testid={testIdPrefix}>
      {hideLabel || !label ? null : (
        <span className="text-xs font-medium text-[var(--text-2)]">{label}</span>
      )}
      {omitHiddenField || !fieldName ? null : (
        <input type="hidden" name={fieldName} form={form} value={selectedIds.join(",")} readOnly />
      )}
      {showSearch && (
        <div className="flex min-w-0 flex-wrap items-center gap-2 text-sm">
          <input type="search" aria-label={`${label ?? dialogTitle} durchsuchen`}
            placeholder="Auswahl durchsuchen" value={query}
            onKeyDown={event => { if (event.key === "Enter") event.preventDefault(); }}
            onChange={event => { setQuery(event.target.value); setPage(0); }}
            className="min-h-11 min-w-0 flex-[1_1_10rem] rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3" />
          {query && (
            <button type="button" className="min-h-11 underline"
              onClick={() => { setQuery(""); setPage(0); }}>Suche löschen</button>
          )}
          <span role="status" className="basis-full text-xs text-[var(--text-2)]">
            {matches.length ? `${start + 1}–${Math.min(start + pageSize, matches.length)} von ${matches.length}` : "Keine Treffer"}
            {" · "}{selectedIds.length} ausgewählt
          </span>
          {last > 0 && (
            <div role="group" aria-label={`${label ?? dialogTitle} · Seiten`} className="flex flex-wrap gap-3">
              <button type="button" className="min-h-11 underline disabled:opacity-50"
                disabled={!current} onClick={() => setPage(current - 1)}>Vorherige</button>
              <button type="button" className="min-h-11 underline disabled:opacity-50"
                disabled={current === last} onClick={() => setPage(current + 1)}>Nächste</button>
            </div>
          )}
        </div>
      )}
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {matches.slice(start, start + pageSize).map((entry) => (
          <span
            key={entry.id}
            className="inline-flex max-w-full items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--surface-2)]/60 pl-2 pr-1 py-0.5 text-xs text-[var(--text-2)]"
            data-testid={`${testIdPrefix}-chip-${entry.id}`}
          >
            {sourceTypes.length > 0 && sourceTypes.every(type => type === "PERSON" || type === "USER") && (
              <PersonAvatar name={entry.label} imageUrl={entry.imageUrl} size={20} />
            )}
            <span className="min-w-0 py-1 [overflow-wrap:anywhere]">
              {entry.label}
              {showKinds && entry.description && <span className="text-[var(--muted)]"> · {entry.description}</span>}
              {locked.has(entry.id) && <span className="text-[var(--muted)]"> · Fixiert</span>}
            </span>
            {locked.has(entry.id) || disabled ? null : (
              <button
                type="button"
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-full text-[var(--muted)] hover:bg-[var(--surface-3)] focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]"
                aria-label={`${entry.label}${showKinds && entry.description ? ` · ${entry.description}` : ""} entfernen`}
                onClick={() => removeId(entry.id)}
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            )}
          </span>
        ))}
        {allowBulkRemove && !disabled && editable.size > 1 && (
          <button type="button" className="min-h-11 px-2 text-sm font-medium text-[var(--sce-primary)]"
            onClick={() => onSelectedIdsChange(selectedIds.filter(id => !editable.has(id)))}>
            {term ? "Alle bearbeitbaren Treffer abwählen" : "Alle bearbeitbaren abwählen"} ({editable.size})
          </button>
        )}
        {allowAdd && !disabled ? (
          <button
            type="button"
            className="inline-flex min-h-11 items-center gap-0.5 rounded-full border border-dashed border-[var(--border)] px-2 py-0.5 text-xs font-medium text-[var(--primary)] hover:bg-[var(--surface-2)]"
            onClick={() => setOpen(true)}
            data-testid={`${testIdPrefix}-add`}
          >
            <Plus className="h-3 w-3" aria-hidden="true" />
            {addButtonLabel}
          </button>
        ) : null}
      </div>

      <SceListSelectorPanel
        open={open && !disabled && allowAdd}
        onOpenChange={setOpen}
        title={dialogTitle}
        description={dialogDescription}
        enabledTypes={sourceTypes}
        mode="multiple"
        committedKeys={committedKeys}
        fetchResults={fetchResults}
        onConfirm={handleConfirm}
        disabled={disabled}
        testIdPrefix={testIdPrefix}
        searchPlaceholder={searchPlaceholder ?? "Name oder E-Mail suchen …"}
        host={panelHost}
      />
    </div>
  );
}

export { sceSelectorPickKey };
