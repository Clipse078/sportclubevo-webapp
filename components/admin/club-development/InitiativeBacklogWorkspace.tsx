"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { InitiativeDisposition, InitiativeStatus } from "@prisma/client";
import { CD_INITIATIVE_COPY } from "@/lib/club-development/product-copy";
import CreateInitiativeWorkspaceCollapsibleCard from "@/components/admin/initiatives/CreateInitiativeWorkspaceCollapsibleCard";
import ClubDevelopmentFormError from "./ClubDevelopmentFormError";
import { clubDevelopmentFetchJson } from "@/lib/club-development/client-fetch";
import { mapBacklogRowToVorhabenCardSummary } from "@/lib/club-development/vorhaben-workspace-card-mappers";
import type { VorhabenWorkspaceCardNextMilestone } from "@/lib/club-development/vorhaben-workspace-card-types";
import BacklogOrder from "./BacklogOrder";
import VorhabenWorkspaceCardList from "./VorhabenWorkspaceCardList";
import VorhabenWorkspaceToolbar from "./VorhabenWorkspaceToolbar";
import VorhabenZielFilterChip, { buildVorhabenZielFilterRemoveHref } from "./VorhabenZielFilterChip";
import VorhabenWorkspaceLoadingState from "./VorhabenWorkspaceLoadingState";
import SceClubDevelopmentEmptyState from "./SceClubDevelopmentEmptyState";
import { SCE_CD_WORKSPACE_PANEL_CLASS } from "./sce-club-development-surface-styles";

export type InitiativeBacklogRow = {
  id: string;
  slug: string;
  title: string;
  summary: string | null;
  status: InitiativeStatus;
  owner: string | null;
  expectedOutcome: string | null;
  backlogPriority: number;
  disposition: InitiativeDisposition;
  dueDate: string | null;
  updatedAt: string;
  deliveryProgressPercent: number;
  nextMilestone: VorhabenWorkspaceCardNextMilestone | null;
};

type FilterTarget = {
  id: string;
  title: string;
};

type Props = {
  loadOnOpen?: boolean;
  initialInitiatives: InitiativeBacklogRow[];
  canManage: boolean;
  canView: boolean;
  initialTargetId?: string | null;
  filterTarget?: FilterTarget | null;
  showPrioritaetenActive?: boolean;
};

const DISPOSITION_LABELS: Record<Exclude<InitiativeDisposition, "NONE">, string> = {
  DEFERRED: "Zurückgestellt",
  REJECTED: "Abgelehnt",
  ARCHIVED: "Archiviert",
};

const STATUS_LABELS: Record<InitiativeStatus, string> = {
  PLANNED: "Geplant",
  IN_PROGRESS: "In Arbeit",
  ON_TRACK: "On Track",
  ON_HOLD: "Pausiert",
  COMPLETED: "Abgeschlossen",
  CANCELLED: "Abgesagt",
};

function serializeRows(
  rows: {
    id: string;
    slug: string;
    title: string;
    summary: string | null;
    status: InitiativeStatus;
    owner: string | null;
    expectedOutcome: string | null;
    backlogPriority: number;
    disposition: InitiativeDisposition;
    dueDate: Date | string | null;
    updatedAt: Date | string;
    deliveryProgressPercent?: number;
    progress?: number | null;
    nextMilestone?: VorhabenWorkspaceCardNextMilestone | null;
  }[],
): InitiativeBacklogRow[] {
  return rows.map((row) => ({
    id: row.id,
    slug: row.slug,
    title: row.title,
    summary: row.summary,
    status: row.status,
    owner: row.owner,
    expectedOutcome: row.expectedOutcome,
    backlogPriority: row.backlogPriority,
    disposition: row.disposition,
    dueDate: row.dueDate ? new Date(row.dueDate).toISOString() : null,
    updatedAt: new Date(row.updatedAt).toISOString(),
    deliveryProgressPercent: row.deliveryProgressPercent ?? 0,
    nextMilestone: row.nextMilestone ?? null,
  }));
}

type BacklogResponse = {
  initiatives: Parameters<typeof serializeRows>[0];
  error?: string;
};

export default function InitiativeBacklogWorkspace({
  loadOnOpen = false,
  initialInitiatives,
  canManage,
  canView,
  initialTargetId = null,
  filterTarget = null,
  showPrioritaetenActive = true,
}: Props) {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const clearTarget = new URLSearchParams(searchParams.toString());
  clearTarget.delete("targetId");
  clearTarget.set("ansicht", "vorhaben");
  const activeRead = useRef<AbortController | null>(null);
  const [initializing,setInitializing] = useState(loadOnOpen);
  const [rows, setRows] = useState<InitiativeBacklogRow[]>(initialInitiatives);
  const targetIdFilter = (initialTargetId ?? "").trim();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [ownerFilter, setOwnerFilter] = useState("");
  const [dispositionFilter, setDispositionFilter] = useState<string>("");
  const [secondaryFiltersOpen, setSecondaryFiltersOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [ranking, setRanking] = useState(false);
  const [pending, setPending] = useState(false);
  const skipInitialFetchRef = useRef(true);

  const fetchBacklog = useCallback(async () => {
    if (!canView) {
      setError("Du hast keine Berechtigung, Aufgaben zu laden.");
      return;
    }
    activeRead.current?.abort();
    const controller = new AbortController();
    activeRead.current = controller;
    setPending(true);
    setError(null);
    const params = new URLSearchParams();
    if (search.trim()) params.set("search", search.trim());
    if (statusFilter) params.set("status", statusFilter);
    if (dispositionFilter) params.set("disposition", dispositionFilter);
    if (targetIdFilter) params.set("targetId", targetIdFilter);
    const result = await clubDevelopmentFetchJson<BacklogResponse>(
      "/api/club-development/initiatives/backlog?" + params.toString(),
      { signal: controller.signal },
    );
    if (controller.signal.aborted) return;
    setInitializing(false);
    setPending(false);
    setLoadFailed(!result.ok);
    if (!result.ok) {
      setError(result.message);
      return;
    }
    setRows(serializeRows(result.data.initiatives ?? []));
  }, [canView, dispositionFilter, search, statusFilter, targetIdFilter]);

  useEffect(() => {
    const first = skipInitialFetchRef.current;
    skipInitialFetchRef.current = false;
    if (!canView) return;
    const handle = first && !loadOnOpen ? null : window.setTimeout(fetchBacklog, first ? 0 : 300);
    let cancelled = false;
    if (handle !== null) {
      queueMicrotask(() => {
        if (cancelled) return;
        setPending(true);
        setError(null);
      });
    }
    return () => {
      cancelled = true;
      if (handle !== null) window.clearTimeout(handle);
      activeRead.current?.abort();
    };
  }, [canView, fetchBacklog, loadOnOpen]);

  const filteredRows = useMemo(() => {
    const ownerQ = ownerFilter.trim().toLowerCase();
    if (!ownerQ) return rows;
    return rows.filter((row) => (row.owner ?? "").toLowerCase().includes(ownerQ));
  }, [ownerFilter, rows]);

  const hasFilters = Boolean(search.trim() || statusFilter || dispositionFilter || ownerFilter.trim());
  function resetFilters() {
    setSearch("");
    setStatusFilter("");
    setDispositionFilter("");
    setOwnerFilter("");
  }

  const listEmpty = filteredRows.length === 0;

  const [windowState, setWindowState] = useState({ source: filteredRows, page: 0 });
  const page = windowState.source === filteredRows ? windowState.page : 0;
  const start = page * 50;
  const cardSummaries = useMemo(
    () =>
      filteredRows.slice(start, start + 50).map((row) =>
        mapBacklogRowToVorhabenCardSummary({
          ...row,
          deliveryProgressPercent: row.deliveryProgressPercent,
          nextMilestone: row.nextMilestone,
        }),
      ),
    [filteredRows, start],
  );

  const rankButton = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);
  const [saved, setSaved] = useState(false);
  const canRank = canView && canManage && loadOnOpen && !hasFilters && !targetIdFilter && !filterTarget && !pending && !initializing && !loadFailed && rows.length > 1;
  useEffect(() => {
    if (!ranking && !pending && restoreFocus.current) {
      restoreFocus.current = false;
      rankButton.current?.focus();
    }
  }, [ranking, pending]);
  if (!canView) return null;
  return <>
    {canRank && ranking && <BacklogOrder rows={rows} onClose={result => {
      restoreFocus.current = true;
      setRanking(false);
      setSaved(result === "saved");
      if (result !== "cancel") void fetchBacklog();
    }} />}
    <div hidden={canRank && ranking} className="space-y-4" data-testid="initiative-backlog-workspace">
      {filterTarget ? (
        <VorhabenZielFilterChip
          targetTitle={filterTarget.title}
          removeHref={loadOnOpen ? pathname + "?" + clearTarget.toString() : buildVorhabenZielFilterRemoveHref("vorhaben", searchParams)}
        />
      ) : null}

      {/* data-sce-contextual-create-flow="inline-collapsible" — CreateInitiativeWorkspaceCollapsibleCard */}
      <CreateInitiativeWorkspaceCollapsibleCard
        canCreate={canManage}
        filterTarget={filterTarget}
        variant="prioritaeten"
        onCreated={() => {
          fetchBacklog();
        }}
      />

      <div className={SCE_CD_WORKSPACE_PANEL_CLASS}>
        <VorhabenWorkspaceToolbar
          search={search}
          onSearchChange={setSearch}
          secondaryFiltersOpen={secondaryFiltersOpen}
          onSecondaryFiltersToggle={() => setSecondaryFiltersOpen((open) => !open)}
          showPrioritaetenControl={!loadOnOpen}
          prioritaetenActive={showPrioritaetenActive}
          searchPlaceholder="Aufgaben suchen …"
        />

        {saved && canRank && <p role="status" className="mb-2 text-sm font-semibold">Reihenfolge gespeichert.</p>}
        {canRank && <button ref={rankButton} type="button" onClick={() => { setSaved(false); setRanking(true); }}
          className="mb-3 min-h-11 rounded-xl border border-[var(--border)] px-3 text-sm font-semibold text-[var(--sce-primary)]">
          Reihenfolge bearbeiten
        </button>}
        {secondaryFiltersOpen ? (
          <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--muted)]">Aufgabenstatus</span>
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm"
              >
                <option value="">Alle</option>
                {Object.entries(STATUS_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block">
              <span className="mb-1 block text-xs text-[var(--muted)]">{CD_INITIATIVE_COPY.dispositionFilter}</span>
              <select
                value={dispositionFilter}
                onChange={(e) => setDispositionFilter(e.target.value)}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm"
              >
                <option value="">Alle</option>
                {Object.entries(DISPOSITION_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block sm:col-span-2 lg:col-span-3">
              <span className="mb-1 block text-xs text-[var(--muted)]">{CD_INITIATIVE_COPY.ownerTextFilterLabel}</span>
              <input
                value={ownerFilter}
                onChange={(e) => setOwnerFilter(e.target.value)}
                className="w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-sm"
              />
            </label>
          </div>
        ) : null}

        {hasFilters && (
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-sm">
            <span role="status">{!pending && !loadFailed ? filteredRows.length + " Treffer" : ""}</span>
            <button type="button" className="min-h-11 px-2 font-medium text-[var(--sce-primary)]" onClick={resetFilters}>
              Filter zurücksetzen
            </button>
          </div>
        )}
        {error ? (
          <ClubDevelopmentFormError message={error} className="mb-3" />
        ) : null}
        {error && loadFailed ? (
          <button
            type="button"
            onClick={() => fetchBacklog()}
            className="mb-3 rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm text-[var(--foreground)]"
            data-testid="vorhaben-backlog-retry"
          >
            Erneut laden
          </button>
        ) : null}

        {pending || initializing ? <VorhabenWorkspaceLoadingState label="Aufgaben werden geladen …" /> : null}

        {initializing || pending || loadFailed ? null : listEmpty ? (
          <SceClubDevelopmentEmptyState
            message={
              hasFilters
                ? "Keine Aufgaben für diese Suche oder Filter."
                : canManage
                  ? CD_INITIATIVE_COPY.emptyBacklogManage
                  : CD_INITIATIVE_COPY.emptyBacklogView
            }
          />
        ) : (
          <>
          {filteredRows.length > 50 && (
            <label className="mb-3 flex items-center gap-3 text-sm">
              Aufgaben
              <select className="min-h-11 rounded-xl border border-[var(--border)] bg-white px-3"
                value={page} onChange={e => setWindowState({ source: filteredRows, page: Number(e.target.value) })}>
                {Array.from({ length: Math.ceil(filteredRows.length / 50) }, (_, n) =>
                  <option key={n} value={n}>{n * 50 + 1}–{Math.min(filteredRows.length, n * 50 + 50)} von {filteredRows.length}</option>
                )}
              </select>
            </label>
          )}
          <VorhabenWorkspaceCardList
            items={cardSummaries}
            showBacklogMeta
            testId="initiative-backlog-cards"
          />
          </>
        )}
      </div>
    </div>
  </>;
}
