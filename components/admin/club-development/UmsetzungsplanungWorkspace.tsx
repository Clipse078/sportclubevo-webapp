"use client";

import WorkspaceRanking from "./WorkspaceRanking";
import { useWorkspaceReady } from "./useWorkspaceReady";

import { Search } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState, useTransition } from "react";
import ClubDevelopmentFormError from "./ClubDevelopmentFormError";
import dynamic from "next/dynamic";
import {
  CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY,
} from "@/lib/club-development/product-copy";
import {
  applyUmsetzungsplanungSectionDeepLink,
  countUmsetzungsplanungBuckets,
  openPhaseAssignmentOptions,
  parseUmsetzungsplanungSectionFocus,
  partitionSprintsForUmsetzungsplanung,
  resolveUmsetzungsplanungSectionOpenDefaults,
  type UmsetzungsplanungSectionKey,
} from "@/lib/club-development/sprints/umsetzungsplanung-workspace";
import { CD_UMSETZUNGSPLANUNG_SECTION_QUERY } from "@/lib/club-development/vereinsentwicklung-workspace-routing";
import type { UmsetzungsplanungPhaseCardItem } from "./UmsetzungsplanungPhaseCard";
import { UmsetzungsplanungPhaseList } from "./UmsetzungsplanungPhaseCard";
import UmsetzungsplanungCollapsibleSection from "./UmsetzungsplanungCollapsibleSection";
import { UMSETZUNGSPLANUNG_SECTION_ACCENTS } from "@/lib/club-development/umsetzungsplanung-section-accent";
import UmsetzungsplanungInlineEmpty from "./UmsetzungsplanungInlineEmpty";
import UmsetzungsplanungUnplannedPanel from "./UmsetzungsplanungUnplannedPanel";
import { UmsetzungsplanungDragProvider } from "./UmsetzungsplanungDragContext";
import { resolveScheduleDropSectionEligibility } from "@/lib/club-development/umsetzungsplanung-schedule-drop";

import VereinsentwicklungWorkspaceToolbar from "./VereinsentwicklungWorkspaceToolbar";
import { SCE_CD_WORKSPACE_PANEL_CLASS } from "./sce-club-development-surface-styles";
import { VEREINSENTWICKLUNG_WORKSPACE_PRIMARY_BUTTON_CLASS } from "./vereinsentwicklung-workspace-primary-button";

const loadCreateCard = () => import("./DevelopmentSprintCreateCard");
const DevelopmentSprintCreateCard = dynamic(loadCreateCard, {
  loading: () => <span role="status">Formular wird geladen …</span>,
});
function prepareCreateCard() {
  void loadCreateCard().catch(() => undefined);
}

type Props = {
  backlogFirst?: boolean;
  sprints: UmsetzungsplanungPhaseCardItem[];
  canManageSprints: boolean;
  orgEinheitFilterLabel?: string | null;
  plannedSprintRanks?: Record<string, number>;
};

function filterPhasesBySearch(items: UmsetzungsplanungPhaseCardItem[], query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items.filter((item) => [item.title, item.goal, item.owner].some(text => text?.toLowerCase().includes(q)));
}

export default function UmsetzungsplanungWorkspace({
  backlogFirst = false,
  sprints,
  canManageSprints,
  orgEinheitFilterLabel = null,
  plannedSprintRanks = {},
}: Props) {
  const ready = useWorkspaceReady();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [createOpen, setCreateOpen] = useState(false);
  const openForm = () => setCreateOpen(true);
  const [plannedLimit,setPlannedLimit] = useState(6);
  const [phaseFilter, setPhaseFilter] = useState<"all" | "ongoing" | "planned" | "completed">("all");
  const [search, setSearch] = useState("");
  const [reorderError, setReorderError] = useState<string | null>(null);
  const [pendingReorder, startReorder] = useTransition();

  const plannedRankMap = useMemo(() => new Map(Object.entries(plannedSprintRanks)), [plannedSprintRanks]);
  const phaseSearchActive = search.trim().length > 0;

  const filteredSprints = useMemo(
    () => filterPhasesBySearch(sprints, search),
    [search, sprints],
  );

  const allBuckets = useMemo(
    () => partitionSprintsForUmsetzungsplanung(sprints, plannedRankMap),
    [sprints, plannedRankMap],
  );
  const buckets = useMemo(
    () => phaseSearchActive ? partitionSprintsForUmsetzungsplanung(filteredSprints, plannedRankMap) : allBuckets,
    [filteredSprints, plannedRankMap, allBuckets, phaseSearchActive],
  );
  const allPlannedIds = useMemo(() => allBuckets.planned.map(p => p.id), [allBuckets]);
  const [order, setOrder] = useState<{ source: string[]; ids: string[] } | null>(null);
  const plannedOrderIds = order?.source === allPlannedIds ? order.ids : allPlannedIds;

  const plannedItems = useMemo(() => {
    const byId = new Map(buckets.planned.map((item) => [item.id, item] as const));
    if (phaseSearchActive) return buckets.planned;
    return plannedOrderIds.map((id) => byId.get(id)).filter((row): row is UmsetzungsplanungPhaseCardItem => Boolean(row));
  }, [buckets.planned, phaseSearchActive, plannedOrderIds]);

  const persistPlannedOrder = useCallback(
    async (orderedIds: string[]) => {
      if (phaseSearchActive) return { ok: false as const };
      setReorderError(null);
      setOrder({ source: allPlannedIds, ids: orderedIds });
      return new Promise<{ ok: boolean }>((resolve) => {
        startReorder(async () => {
          try {
            const res = await fetch("/api/club-development/umsetzungsplanung/planned-order", {
              method: "PUT",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ before: plannedOrderIds, orderedIds }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok || data?.ok !== true) {
              const message =
                typeof data?.error === "string"
                  ? data.error
                  : CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.plannedReorderFailed;
              setReorderError(message);
              setOrder(null);
              resolve({ ok: false });
              return;
            }
            router.refresh();
            resolve({ ok: true });
          } catch {
            setReorderError(CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.plannedReorderFailed);
            setOrder(null);
            resolve({ ok: false });
          }
        });
      });
    },
    [allPlannedIds, plannedOrderIds, phaseSearchActive, router],
  );
  const counts = countUmsetzungsplanungBuckets(buckets);
  const phaseOptions = useMemo(() => openPhaseAssignmentOptions(allBuckets), [allBuckets]);
  const sectionFocus = parseUmsetzungsplanungSectionFocus(searchParams.get(CD_UMSETZUNGSPLANUNG_SECTION_QUERY));
  const [sectionOpen, setSectionOpen] = useState(() =>
    applyUmsetzungsplanungSectionDeepLink(
      resolveUmsetzungsplanungSectionOpenDefaults(counts, canManageSprints),
      // Display order must not trigger a full task catalog fetch.
      sectionFocus,
    ),
  );
  const touchSection = (key: UmsetzungsplanungSectionKey, open: boolean) => {
    setSectionOpen((prev) => ({ ...prev, [key]: open }));
  };

  const unplannedPrimary = canManageSprints && (backlogFirst || phaseOptions.length === 0);
  const dropBuckets = allBuckets;
  const ongoingDrop = useMemo(
    () => resolveScheduleDropSectionEligibility("ongoing", dropBuckets),
    [dropBuckets],
  );
  const plannedDrop = useMemo(
    () => resolveScheduleDropSectionEligibility("planned", dropBuckets),
    [dropBuckets],
  );

  const unplannedPanel = canManageSprints && phaseFilter === "all" ? (
    <UmsetzungsplanungUnplannedPanel
      phaseOptions={phaseOptions}
      schedulingCapable
      open={sectionOpen.unplanned}
      onOpenChange={(open) => touchSection("unplanned", open)}
      onAssigned={() => router.refresh()}
      searchQuery={search}
    />
  ) : null;

  const primaryAction = canManageSprints ? (
    <button
      type="button"
      className={VEREINSENTWICKLUNG_WORKSPACE_PRIMARY_BUTTON_CLASS + " min-h-11"}
      onPointerEnter={prepareCreateCard}
      onFocus={prepareCreateCard}
      onTouchStart={prepareCreateCard}
      onClick={openForm}
      disabled={!ready}
      data-testid="umsetzungsplanung-toolbar-create"
    >
      + Phase erstellen
    </button>
  ) : null;

  const searchControl = (
    <label className="relative block min-w-[min(100%,16rem)] flex-1">
      <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--muted)]" />
      <input
        value={search}
        onChange={(e) => {
          setSearch(e.target.value);
          if (e.target.value.trim()) setSectionOpen(prev => ({ ...prev, planned: true, ongoing: true, completed: true }));
        }}
        type="search"
        aria-label="Phasen durchsuchen"
        placeholder="Phase, Ziel oder Person …"
        className="min-h-11 w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] py-2 pl-9 pr-3 text-sm"
        data-testid="umsetzungsplanung-search"
      />
    </label>
  );

  return (
    <div className="space-y-4 max-sm:[&>div:first-child>div:first-child]:basis-full max-sm:[&>div:first-child>div:last-child]:w-full max-sm:[&>div:first-child>div:last-child>button]:w-full" data-testid="umsetzungsplanung-workspace">
      <VereinsentwicklungWorkspaceToolbar
        orgEinheitFilterLabel={orgEinheitFilterLabel}
        filters={searchControl}
        primaryAction={primaryAction}
        testId="umsetzungsplanung-workspace-toolbar"
      />

      <UmsetzungsplanungDragProvider canManagePlanning={canManageSprints}>
      <div className={`${SCE_CD_WORKSPACE_PANEL_CLASS} space-y-3`}>
        <div role="group" aria-label="Phasen filtern" className="grid grid-cols-2 gap-1 rounded-2xl bg-[var(--surface-2)] p-1 sm:grid-cols-4">
          {([
            ["all", "Alle", filteredSprints.length],
            ["ongoing", "Laufend", counts.ongoing],
            ["planned", "Geplant", counts.planned],
            ["completed", "Beendet", counts.completed],
          ] as const).map(([key, label, count]) => (
            <button key={key} type="button" disabled={!ready} aria-pressed={phaseFilter === key}
              className="flex min-h-11 items-center justify-center gap-2 rounded-xl px-1 text-sm font-medium aria-pressed:bg-white aria-pressed:text-[var(--sce-primary)] aria-pressed:shadow-sm"
              onClick={() => {
                setPhaseFilter(key);
                if (key !== "all") touchSection(key, true);
              }}>
              {label}<span className="text-xs tabular-nums">{count}</span>
            </button>
          ))}
        </div>
        {phaseSearchActive && (phaseFilter === "all" ? !filteredSprints.length : !counts[phaseFilter]) && (
          <div role="status" className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
            Keine passende Phase
            <button type="button" onClick={() => setSearch("")} className="min-h-11 text-[var(--sce-primary)]">Suche löschen</button>
          </div>
        )}
        {canManageSprints && createOpen ? (
          <DevelopmentSprintCreateCard
            canCreate
            expanded={createOpen}
            onExpandedChange={setCreateOpen}
            hideHeader
          />
        ) : null}

        {unplannedPrimary ? unplannedPanel : null}

        {(phaseFilter === "all" || phaseFilter === "ongoing") && (!phaseSearchActive || counts.ongoing > 0) && (
        <UmsetzungsplanungCollapsibleSection
          title={CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.ongoingSection}
          count={counts.ongoing}
          open={sectionOpen.ongoing}
          onOpenChange={(open) => touchSection("ongoing", open)}
          scheduleDropHeader={
            canManageSprints
              ? {
                  acceptsDrop: ongoingDrop.acceptsDrop,
                  hasEligiblePhases: ongoingDrop.hasEligiblePhases,
                  onRequestOpen: () => touchSection("ongoing", true),
                }
              : undefined
          }
          testId="umsetzungsplanung-ongoing-section"
          headerAccentClass={UMSETZUNGSPLANUNG_SECTION_ACCENTS.ongoing.headerClass}
          sectionBadge={
            <span className={UMSETZUNGSPLANUNG_SECTION_ACCENTS.ongoing.badgeClass} data-testid="umsetzungsplanung-ongoing-badge">
              Laufend
            </span>
          }
        >
          {counts.ongoing > 0 ? (
            <UmsetzungsplanungPhaseList
              items={buckets.active}
              canManageSprints={canManageSprints}
              phaseOptions={phaseOptions}
            />
          ) : (
            <UmsetzungsplanungInlineEmpty
              message={CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.noActivePhase}
              testId="umsetzungsplanung-ongoing-empty"
            />
          )}
        </UmsetzungsplanungCollapsibleSection>
        )}

        {(phaseFilter === "all" || phaseFilter === "planned") && (!phaseSearchActive || counts.planned > 0) && (
        <UmsetzungsplanungCollapsibleSection
          title={CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.futureSection}
          count={counts.planned}
          open={sectionOpen.planned}
          onOpenChange={(open) => touchSection("planned", open)}
          scheduleDropHeader={
            canManageSprints
              ? {
                  acceptsDrop: plannedDrop.acceptsDrop,
                  hasEligiblePhases: plannedDrop.hasEligiblePhases,
                  onRequestOpen: () => touchSection("planned", true),
                }
              : undefined
          }
          testId="umsetzungsplanung-future-section"
          headerAccentClass={UMSETZUNGSPLANUNG_SECTION_ACCENTS.planned.headerClass}
          sectionBadge={
            <span className={UMSETZUNGSPLANUNG_SECTION_ACCENTS.planned.badgeClass} data-testid="umsetzungsplanung-planned-badge">
              Geplant
            </span>
          }
        >
          {phaseSearchActive && canManageSprints ? (
            <p className="px-1 pb-2 text-xs text-[var(--muted)]">
              {CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.plannedReorderFilteredHint}
            </p>
          ) : null}
          {reorderError ? (
            <div className="px-1 pb-2" data-testid="umsetzungsplanung-planned-reorder-error">
              <ClubDevelopmentFormError message={reorderError} />
            </div>
          ) : null}
          {counts.planned > 0 ? (
            <WorkspaceRanking kind="planned" items={plannedItems} enabled={canManageSprints && !phaseSearchActive && !pendingReorder}>
            <UmsetzungsplanungPhaseList
              items={plannedItems.slice(0, plannedLimit)}
              canManageSprints={canManageSprints}
              phaseOptions={phaseOptions}
              plannedReorder={
                canManageSprints
                  ? {
                      enabled: !phaseSearchActive,
                      pending: pendingReorder,
                      orderedIds: plannedOrderIds,
                      onPersistOrder: persistPlannedOrder,
                    }
                  : undefined
              }
            />
            {plannedItems.length > plannedLimit && <button type="button" className="min-h-11 rounded-xl border px-4 text-sm" onClick={()=>setPlannedLimit(n=>n+50)}>Weitere Phasen anzeigen · {plannedLimit} von {plannedItems.length}</button>}
            </WorkspaceRanking>
          ) : (
            <UmsetzungsplanungInlineEmpty
              message={CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.noFuturePhases}
              testId="umsetzungsplanung-future-empty"
              action={ready && canManageSprints && counts.ongoing > 0 ? (
                <button type="button" className="min-h-11 text-sm font-medium text-[var(--sce-primary)]"
                  onPointerEnter={prepareCreateCard}
                  onFocus={prepareCreateCard}
                  onTouchStart={prepareCreateCard}
                  onClick={openForm}>
                  {CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.createPhaseAction}
                </button>
              ) : undefined}
            />
          )}
        </UmsetzungsplanungCollapsibleSection>
        )}

        {!unplannedPrimary ? unplannedPanel : null}

        {(phaseFilter === "all" || phaseFilter === "completed") && (!phaseSearchActive || counts.completed > 0) && (
        <UmsetzungsplanungCollapsibleSection
          title={CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.completedSection}
          count={counts.completed}
          open={sectionOpen.completed}
          onOpenChange={(open) => touchSection("completed", open)}
          testId="umsetzungsplanung-completed-section"
          headerAccentClass={UMSETZUNGSPLANUNG_SECTION_ACCENTS.completed.headerClass}
          sectionBadge={
            <span
              className={UMSETZUNGSPLANUNG_SECTION_ACCENTS.completed.badgeClass}
              data-testid="umsetzungsplanung-completed-badge"
            >
              Abgeschlossen
            </span>
          }
        >
          {counts.completed > 0 ? (
            <UmsetzungsplanungPhaseList
              items={buckets.completed}
              canManageSprints={canManageSprints}
              phaseOptions={phaseOptions}
              readOnlyTasks
            />
          ) : (
            <UmsetzungsplanungInlineEmpty
              message={CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.noCompletedPhases}
              testId="umsetzungsplanung-completed-empty"
            />
          )}
        </UmsetzungsplanungCollapsibleSection>
        )}
      </div>
      </UmsetzungsplanungDragProvider>
    </div>
  );
}