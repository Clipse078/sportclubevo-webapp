"use client";

import dynamic from "next/dynamic";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { PlannerWeekChromeSlot } from "./PlannerWeekChromeBridge";
import {
  fetchPlanningHubFacilityGroupsClient,
  resetPlanningHubFacilityGroupsClientFetch,
  type PlanningHubFacilityGroups,
} from "@/lib/planning-hub/fetch-facility-groups-client";
import { useRouter } from "next/navigation";
import { EmptyState } from "@/components/ui/page/EmptyState";
import type { WeekplannerItem, WeekplannerWeek } from "@/lib/weekplanner/types";
import type { WeekplannerPlanDto } from "@/lib/weekplanner/plan-types";
// The daily board only mounts these views when switching to the weekly workspace.
function WeekViewLoading() {
  return <div role="status" aria-busy="true" className="min-h-64 rounded-2xl bg-white p-5">Wochenplan wird geladen…</div>;
}
const PlanningHubCalendarView = dynamic(
  () => import("@/components/admin/planning-hub/PlanningHubCalendarView"),
  { loading: WeekViewLoading },
);
const PlanningHubResourceDayView = dynamic(
  () => import("@/components/admin/planning-hub/PlanningHubResourceDayView"),
  { loading: WeekViewLoading },
);
const PlanningHubListeView = dynamic(
  () => import("@/components/admin/planning-hub/PlanningHubListeView"),
  { loading: WeekViewLoading },
);
const PlanningHubConflictWorkspaceDialog = dynamic(
  () => import("@/components/admin/planning-hub/PlanningHubConflictWorkspaceDialog"),
  {
    loading: () => (
      <div role="status" className="fixed inset-x-4 bottom-4 z-50 mx-auto w-fit rounded-xl bg-white px-4 py-3 shadow">
        Konflikte werden geladen …
      </div>
    ),
  },
);
const WeekplannerPlanningSheet = dynamic(
  () => import("./WeekplannerPlanningSheet").then((m) => m.WeekplannerPlanningSheet),
  { ssr: false },
);
const WeekplannerOperationalPlanningSheet = dynamic(
  () =>
    import("./WeekplannerOperationalPlanningSheet").then((m) => m.WeekplannerOperationalPlanningSheet),
  { ssr: false },
);
import {
  PlanningHubPlannerWeekProvider,
  usePlanningHubPlannerWeek,
} from "@/components/admin/planning-hub/PlanningHubPlannerWeekContext";

const PlanningHubManipulationProvider = dynamic(
  () => import("@/components/admin/planning-hub/PlanningHubManipulationContext").then(m => m.PlanningHubManipulationProvider),
  { loading: WeekViewLoading },
);
import { buildResourceSegmentsForDay } from "@/lib/planning-hub/scheduler/resource-segments";
import { TimelineSwap, type ResourceSwap, InitialResourcePicker } from "./InitialResourcePicker";
import DailyAllocationBoard, { type AllocationField } from "./DailyAllocationBoard";
import { applyListOperationalFilters, listOperationalMissingAllocationLabels } from "@/lib/planning-hub/list-operational";
import { applyPlanningHubFilters } from "@/lib/planning-hub/filters";
import { buildPlanningHubTeamOptions } from "@/lib/planning-hub/team-filter";
import {
  buildPlanningConflictIncidents,
  incidentForBooking,
  type PlanningConflictIncident,
} from "@/lib/planning-hub/conflict-attention";
import type { SchedulerDraftChange } from "@/lib/planning-hub/scheduler-draft";
import {
  isPlanningHubResourceTimelinePerspective,
  resolvePlanningHubResourceDay,
  type PlanningHubUrlState,
} from "@/lib/planning-hub/planner-url";
import { dayKeyInTimeZone } from "@/lib/planning-hub/scheduler/time-zone";
import { getPlanningHubItemHref } from "@/lib/planning-hub/planning-navigation";
import { canOpenPlanningHubItem } from "@/lib/planning-hub/planning-navigation-access";
import {
  canDomainManagePlannerItem,
  canOpenPlannerCanonicalEditor,
  type PlannerCanonicalEditAccess,
} from "@/lib/planning-hub/planner-canonical-edit-access";
import type { WeekplannerOverrideRow } from "./WeekplannerAllocationOverrideEditor";
import type { FacilityGroup } from "@/components/admin/training/FacilityResourceSelector";
import type { TenantDressingRoomOccupancyPresets } from "@/lib/dressing-room-occupancy/types";
import type { PlanningHubListeMenuAction } from "@/lib/planning-hub/liste-operational-menu";
import type { PlanningHubListeInlineSession } from "@/components/admin/planning-hub/PlanningHubListeInlineEditorHost";
import { ToastProvider } from "@/components/ui/ToastProvider";

type OverrideEditingContext = {
  planId: string;
  planName: string;
  overridesByKey: Record<string, WeekplannerOverrideRow[]>;
  facilityGroupsByAllocationGroup: { PITCH_HALL: FacilityGroup[]; DRESSING_ROOM: FacilityGroup[] };
};

type CanonicalEditingContext = {
  canManageTrainings: boolean;
  canManageEvents: boolean;
  canViewTrainings: boolean;
  canViewEvents: boolean;
  canManageAllocations: boolean;
  facilityGroupsByAllocationGroup?: { PITCH_HALL: FacilityGroup[]; DRESSING_ROOM: FacilityGroup[] };
};

export type WeekPlannerWorkspaceProps = {
  dayFirst?: boolean;
  week: WeekplannerWeek;
  locale?: string;
  timezone?: string;
  tenantClubName?: string | null;
  tenantLogoUrl?: string | null;
  plans?: WeekplannerPlanDto[];
  activePlanId?: string | null;
  overrideEditing?: OverrideEditingContext;
  canonicalEditing?: CanonicalEditingContext;
  urlState?: PlanningHubUrlState;
  dressingRoomOccupancyPresets?: TenantDressingRoomOccupancyPresets;
  resourceTimelineCatalog?: PlanningHubFacilityGroups;
  conflictWorkspaceOpen?: boolean;
  onOpenConflictWorkspace?: () => void;
  onCloseConflictWorkspace?: () => void;
};

function WeekPlannerWorkspaceBody({
  dayFirst = false,
  week,
  locale = "de-CH",
  timezone = "Europe/Zurich",
  tenantClubName = null,
  tenantLogoUrl = null,
  plans = [],
  activePlanId = null,
  overrideEditing,
  canonicalEditing,
  urlState: urlStateProp,
  dressingRoomOccupancyPresets,
  resourceTimelineCatalog,
  conflictWorkspaceOpen = false,
  onOpenConflictWorkspace,
  onCloseConflictWorkspace,
}: WeekPlannerWorkspaceProps) {
  const router = useRouter();
  const urlState = useMemo<PlanningHubUrlState>(() => urlStateProp ?? {
    week: week.param,
    perspective: "liste",
    activity: "alle",
    team: null,
    facility: null,
    search: "",
    conflictsOnly: false,
    resourceCategory: "pitch",
    resourceFilterIds: null,
  }, [urlStateProp, week.param]);

  const filteredWeek = useMemo(() => urlState.perspective === "liste" ? applyListOperationalFilters(week, urlState) : applyPlanningHubFilters(week, urlState), [week, urlState]);
  const weekTotalItems = week.days.reduce((sum, day) => sum + day.items.length, 0);
  const todayDayKey = dayKeyInTimeZone(new Date(), timezone);

  const isStandardplan = activePlanId === null;
  const [selection, setSelection] = useState<{ week: string; day: string | null }>();
  const [swap,setSwap] = useState<ResourceSwap | null>(null);
  const [picker, setPicker] = useState<string | null>(null);
  const choose = useCallback((day: string | null) => setSelection({week: week.param, day}), [week.param]);
  const defaultDay = filteredWeek.days.find(d => d.dayKey === urlState.day)?.dayKey
    ?? filteredWeek.days.find(d => d.dayKey >= todayDayKey && d.items.length)?.dayKey
    ?? filteredWeek.days.find(d => d.items.length)?.dayKey
    ?? filteredWeek.days.find(d => d.dayKey === todayDayKey)?.dayKey ?? filteredWeek.days[0]?.dayKey;
  const selectedDay = selection?.week === week.param ? selection.day : defaultDay;
  const daily = useMemo(() => dayFirst && isStandardplan && urlState.perspective === "liste" && defaultDay
    ? { filteredWeek, selectedDay: selectedDay ?? null, defaultDay, choose, today: todayDayKey } : undefined,
    [filteredWeek, dayFirst, isStandardplan, urlState.perspective, defaultDay, selectedDay, choose, todayDayKey]);
  const activeAlternativePlanName =
    activePlanId != null ? plans.find((plan) => plan.id === activePlanId)?.name ?? null : null;
  const gaps = useMemo(() => isStandardplan ? filteredWeek.days.flatMap(day =>
    day.items.flatMap(item => {
      const missing = listOperationalMissingAllocationLabels(item);
      return missing.length ? [{ item, missing }] : [];
    }),
  ) : [], [filteredWeek, isStandardplan]);
  const incompleteCount = gaps.length;
  const scheduleTime = useMemo(() => new Intl.DateTimeFormat(locale, {
    timeZone: timezone, weekday: "short", day: "2-digit", month: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }), [locale, timezone]);

  const teamOptions = useMemo(() => buildPlanningHubTeamOptions(week), [week]);

  const [conflictFocusActivityId, setConflictFocusActivityId] = useState<string | null>(null);
  const [conflictFocusIncidentId, setConflictFocusIncidentId] = useState<string | null>(null);
  const [internalConflictWorkspaceOpen, setInternalConflictWorkspaceOpen] = useState(false);
  const conflictWorkspaceVisible = onCloseConflictWorkspace
    ? conflictWorkspaceOpen
    : internalConflictWorkspaceOpen;
  const closeConflictWorkspace = onCloseConflictWorkspace ?? (() => setInternalConflictWorkspaceOpen(false));

  const handleReviewConflicts = useCallback(
    (_incidents: PlanningConflictIncident[], focusIncidentId?: string | null, activityId?: string) => {
      setConflictFocusActivityId(activityId ?? null);
      setConflictFocusIncidentId(focusIncidentId ?? null);
      if (onOpenConflictWorkspace) {
        onOpenConflictWorkspace();
      } else {
        setInternalConflictWorkspaceOpen(true);
      }
    },
    [onOpenConflictWorkspace],
  );

  const weekIncidents = useMemo(() => buildPlanningConflictIncidents(week), [week]);
  const handleReviewConflictForItem = useCallback(
    (item: WeekplannerItem, resourceId?: string) => {
      const incident = incidentForBooking(weekIncidents, item, resourceId);
      handleReviewConflicts(weekIncidents, incident?.id ?? null, item.id);
    },
    [weekIncidents, handleReviewConflicts],
  );

  const conflictResolutionPendingRef = useRef<{
    itemId: string;
    incidentId: string | null;
    conflictResourceId: string;
    beforeIncidentTotal: number;
    beforeItemConflictCount: number;
    successMessage: string | null;
  } | null>(null);

  const [editingItem, setEditingItem] = useState<WeekplannerItem | null>(null);
  const [operationalEditingItem, setOperationalEditingItem] = useState<WeekplannerItem | null>(null);
  const [listeInlineSession, setListeInlineSession] = useState<PlanningHubListeInlineSession>(null);
  const canEdit = !!canonicalEditing;

  const itemsById = useMemo(() => new Map(
    week.days.flatMap((day) => day.items.map((item) => [item.id, item] as const)),
  ), [week.days]);

  function plannerEditAccess(): PlannerCanonicalEditAccess | null {
    if (!canonicalEditing) return null;
    return {
      canManageTrainings: canonicalEditing.canManageTrainings,
      canManageEvents: canonicalEditing.canManageEvents,
      canManageAllocations: canonicalEditing.canManageAllocations,
    };
  }

  function handleEdit(item: WeekplannerItem, kind?: AllocationField, draft?: ResourceSwap) {
    const access = plannerEditAccess();
    if (!access || !canOpenPlannerCanonicalEditor(item, access)) return;
    const target = item.type === "TRAINING" ? kind === "pitch" ? "pitch" : "room"
      : item.type === "MATCH" ? kind === "pitch" ? "match-pitch" : kind === "away-room" ? "match-away-room" : "match-home-room"
      : item.type === "TOURNAMENT" && kind === "pitch" ? "tournament-pitch" : null;
    setSwap(draft ?? null);
    setPicker(!draft && kind && target ? "wochenplaner-canonical-" + target : null);
    setEditingItem(item);
  }

  function handleOperationalEdit(item: WeekplannerItem) {
    if (!overrideEditing) return;
    setOperationalEditingItem(item);
  }

  function handleItemOpen(item: WeekplannerItem) {
    const openAccess = {
      canViewTrainings: canonicalEditing?.canViewTrainings ?? false,
      canManageTrainings: canonicalEditing?.canManageTrainings ?? false,
      canViewEvents: canonicalEditing?.canViewEvents ?? false,
      canManageEvents: canonicalEditing?.canManageEvents ?? false,
    };
    if (!canOpenPlanningHubItem(item, openAccess)) {
      return;
    }
    const href = getPlanningHubItemHref(item);
    if (href) router.push(href);
  }

  function canEditPlannerItem(item: WeekplannerItem): boolean {
    if (activePlanId && overrideEditing && item.type !== "VERANSTALTUNG") return true;
    const access = plannerEditAccess();
    if (!access) return false;
    return canOpenPlannerCanonicalEditor(item, access);
  }

  function handleListeToggleExpand(item: WeekplannerItem) {
    setListeInlineSession((current) => {
      if (current?.itemId === item.id) return null;
      return { itemId: item.id, focus: null };
    });
  }

  function handleItemActivate(item: WeekplannerItem) {
    if (urlState.perspective === "liste") {
      handleListeToggleExpand(item);
      return;
    }
    if (item.type === "VERANSTALTUNG" && activePlanId && overrideEditing) {
      handleItemOpen(item);
      return;
    }
    if (activePlanId && overrideEditing) {
      handleOperationalEdit(item);
      return;
    }
    if (isStandardplan && canEdit) {
      handleEdit(item);
    }
  }

  function handleListeMenuAction(item: WeekplannerItem, action: PlanningHubListeMenuAction) {
    if (action === "conflict") {
      handleReviewConflictForItem(item);
      return;
    }
    setListeInlineSession({ itemId: item.id, focus: action });
  }

  function handleListeInlineSaved() {
    router.refresh();
  }

  const resolvedUrlState = useMemo(() => ({ ...urlState, week: week.param }), [urlState, week.param]);

  const needsTimelineCatalog =
    isPlanningHubResourceTimelinePerspective(urlState.perspective) ||
    !!canonicalEditing ||
    !!overrideEditing;

  const serverFacilityCatalog =
    resourceTimelineCatalog ??
    canonicalEditing?.facilityGroupsByAllocationGroup ??
    overrideEditing?.facilityGroupsByAllocationGroup ??
    null;

  // Tie lazy results to the current server snapshot and demand interval. Never
  // display a previous request's catalog while a replacement is loading.
  const catalogRequest = useMemo(
    () => ({ week, needed: needsTimelineCatalog && !serverFacilityCatalog }),
    [week, needsTimelineCatalog, serverFacilityCatalog],
  );
  const [lazyCatalog, setLazyCatalog] = useState<{
    request: typeof catalogRequest;
    groups: PlanningHubFacilityGroups;
  } | null>(null);

  useEffect(() => {
    if (!catalogRequest.needed) return;
    let cancelled = false;
    resetPlanningHubFacilityGroupsClientFetch();
    fetchPlanningHubFacilityGroupsClient()
      .then((groups) => {
        if (!cancelled) setLazyCatalog({ request: catalogRequest, groups });
      })
      .catch(() => {
        /* sheet/manipulation falls back to week item refs until retry */
      });
    return () => {
      cancelled = true;
    };
  }, [catalogRequest]);

  const manipulationFacilityGroups =
    serverFacilityCatalog ?? (lazyCatalog?.request === catalogRequest ? lazyCatalog.groups : null);

  const resourceRowsForManipulation = useMemo(() => {
    if (!isPlanningHubResourceTimelinePerspective(urlState.perspective) || !manipulationFacilityGroups) {
      return [];
    }
    const filtered = applyPlanningHubFilters(week, resolvedUrlState);
    const weekDayKeys = filtered.days.map((d) => d.dayKey);
    const selectedDay = resolvePlanningHubResourceDay(weekDayKeys, urlState.day, todayDayKey);
    const day = filtered.days.find((d) => d.dayKey === selectedDay) ?? filtered.days[0];
    if (!day) return [];
    const segments = buildResourceSegmentsForDay(day.items, urlState.resourceCategory);
    return segments.map((s) => ({
      resourceId: s.resource.facilityResourceId,
      ref: s.resource,
    }));
  }, [week, resolvedUrlState, urlState.perspective, urlState.day, urlState.resourceCategory, todayDayKey, manipulationFacilityGroups]);

  const handleManipulationApplied = useCallback(
    (draft: SchedulerDraftChange) => {
      const item = itemsById.get(draft.itemId);
      if (!item) return;
      const conflictResourceId =
        draft.originalResourceId ??
        draft.proposedResourceId ??
        (draft.timeTarget === "resourceOccupancy" ? draft.segmentId?.split(":")[1] : undefined) ??
        item.conflicts[0]?.facilityResourceId;
      if (!conflictResourceId) return;
      const incidentsBefore = weekIncidents;
      conflictResolutionPendingRef.current = {
        itemId: item.id,
        incidentId: conflictResourceId
          ? incidentsBefore.find(
              (incident) =>
                incident.facilityResourceId === conflictResourceId &&
                incident.itemIds.includes(item.id),
            )?.id ?? null
          : null,
        conflictResourceId,
        beforeIncidentTotal: incidentsBefore.length,
        beforeItemConflictCount: item.conflicts.length,
        successMessage:
          draft.proposedResourceId && draft.timeTarget === "resourceOccupancy"
            ? `Planung aktualisiert`
            : "Planung aktualisiert",
      };
    },
    [itemsById, weekIncidents],
  );

  const wrapManipulation = (node: ReactNode) => {
    if (!canonicalEditing && !overrideEditing) return node;
    return (
      <PlanningHubManipulationProvider
        week={week}
        urlState={resolvedUrlState}
        locale={locale}
        timezone={timezone}
        isStandardplan={isStandardplan}
        alternativePlanId={activePlanId}
        canManageTrainings={canonicalEditing?.canManageTrainings ?? false}
        canManageEvents={canonicalEditing?.canManageEvents ?? false}
        canViewTrainings={canonicalEditing?.canViewTrainings ?? false}
        canViewEvents={canonicalEditing?.canViewEvents ?? false}
        canManageAllocations={canonicalEditing?.canManageAllocations ?? false}
        facilityGroupsByAllocationGroup={manipulationFacilityGroups ?? undefined}
        overridesByKey={overrideEditing?.overridesByKey}
        resourceRows={resourceRowsForManipulation}
        onManipulationApplied={handleManipulationApplied}
        manipulationEditorPresentation={urlState.perspective === "liste" ? "inline" : "modal"}
      >
        {node}
      </PlanningHubManipulationProvider>
    );
  };

  const manipulationPermissionContext = {
    canManageTrainings: canonicalEditing?.canManageTrainings ?? false,
    canManageEvents: canonicalEditing?.canManageEvents ?? false,
    canViewTrainings: canonicalEditing?.canViewTrainings ?? false,
    canViewEvents: canonicalEditing?.canViewEvents ?? false,
    canManageAllocations: canonicalEditing?.canManageAllocations ?? false,
    isStandardplan,
    alternativePlanId: activePlanId,
  };

  const plannerPerspective =
    weekTotalItems === 0 ? (
      <EmptyState
        heading="Keine Planungseinträge"
        description="Für diese Kalenderwoche gibt es keine Aktivitäten."
      />
    ) : urlState.perspective === "kalender" ? (
      <PlanningHubCalendarView
        week={week}
        urlState={resolvedUrlState}
        locale={locale}
        timezone={timezone}
        todayDayKey={todayDayKey}
        onItemActivate={handleItemActivate}
        onItemOpen={handleItemOpen}
        onItemEdit={handleItemActivate}
        canEditItem={canEditPlannerItem}
      />
    ) : isPlanningHubResourceTimelinePerspective(urlState.perspective) ? (
      <PlanningHubResourceDayView
        week={week}
        urlState={resolvedUrlState}
        locale={locale}
        timezone={timezone}
        todayDayKey={todayDayKey}
        onItemActivate={handleItemActivate}
        resourceCatalogGroups={manipulationFacilityGroups ?? undefined}
      />
    ) : (
      <PlanningHubListeView
        week={week}
        urlState={resolvedUrlState}
        locale={locale}
        timezone={timezone}
        tenantClubName={tenantClubName}
        tenantLogoUrl={tenantLogoUrl}
        activeAlternativePlanName={activeAlternativePlanName}
        onToggleExpand={handleListeToggleExpand}
        expandedItemId={listeInlineSession?.itemId ?? null}
        onReviewConflictForItem={handleReviewConflictForItem}
        canEditItem={canEditPlannerItem}
        inlineSession={listeInlineSession}
        onMenuAction={handleListeMenuAction}
        onInlineSaved={handleListeInlineSaved}
        facilityGroupsByAllocationGroup={
          manipulationFacilityGroups ?? { PITCH_HALL: [], DRESSING_ROOM: [] }
        }
        tenantDressingRoomOccupancyPresets={dressingRoomOccupancyPresets}
        plannerEditAccess={plannerEditAccess()}
        alternativePlanActive={!isStandardplan}
        permissionContext={{
          canManageTrainings: canonicalEditing?.canManageTrainings ?? false,
          canManageEvents: canonicalEditing?.canManageEvents ?? false,
          canManageAllocations: canonicalEditing?.canManageAllocations ?? false,
          isStandardplan,
          alternativePlanId: activePlanId,
        }}
      />
    );

  const weeklyContent = <>
          {gaps.length > 0 && (
            <details className="mb-2 min-w-0 rounded-2xl border border-[var(--border)] bg-[var(--surface)]" data-testid="weekplanner-incomplete-summary">
              <summary className="min-h-11 cursor-pointer rounded-2xl bg-amber-50 px-4 py-3 text-sm font-semibold text-amber-950 focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]">
                {gaps.length === 1 ? "1 Aktivität mit offenen Zuteilungen" : gaps.length + " Aktivitäten mit offenen Zuteilungen"}
              </summary>
              <ul className="max-h-[45dvh] divide-y divide-[var(--border)] overflow-auto">
                {gaps.map(({item, missing}) => (
                  <li key={item.id} className="flex min-w-0 flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 text-sm">
                    <time className="text-xs tabular-nums text-[var(--text-2)]">{scheduleTime.format(new Date(item.startAt))}</time>
                    <div className="min-w-0 flex-[1_1_14rem] [overflow-wrap:anywhere]">
                      <strong>{item.title}</strong>
                      <p className="text-xs text-[var(--text-2)]">Fehlend · {missing.join(" · ")}</p>
                    </div>
                    {canEditPlannerItem(item) && (
                      <button type="button" className="min-h-11 rounded-xl border border-[var(--border)] px-3 text-sm font-semibold text-[var(--sce-primary)]"
                        aria-label={"Zuteilen · " + item.title} onClick={() => handleEdit(item)}>Zuteilen</button>
                    )}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {plannerPerspective}
  </>;

  // Day reservations use their own drag handlers. Only the week views and
  // conflict editor need the full calendar manipulation engine.
  const dayVisible = daily?.selectedDay != null && weekTotalItems > 0;
  const board = isStandardplan && urlState.perspective === "liste" && weekTotalItems > 0 ? (
            <DailyAllocationBoard catalog={manipulationFacilityGroups} key={week.param} week={filteredWeek} locale={locale} timezone={timezone}
              selectedDay={daily?.selectedDay} tenantClubName={tenantClubName} tenantLogoUrl={tenantLogoUrl}
              canMove={item => {
                const access = plannerEditAccess();
                return !!access && canDomainManagePlannerItem(item, access);
              }}
              canEdit={canEditPlannerItem} onEdit={handleEdit} onConflict={handleReviewConflictForItem}>
              {weeklyContent}
            </DailyAllocationBoard>
          ) : weeklyContent;
  const conflictDialog = conflictWorkspaceVisible ? <PlanningHubConflictWorkspaceDialog
              open={conflictWorkspaceVisible}
              onClose={closeConflictWorkspace}
              week={week}
              incidents={weekIncidents}
              focusIncidentId={conflictFocusIncidentId}
              focusActivityId={conflictFocusActivityId}
              locale={locale}
              timezone={timezone}
              permissionContext={manipulationPermissionContext}
              onOpenItem={handleItemOpen}
              onEditItem={canEdit ? handleEdit : undefined}
              canEditItem={canEditPlannerItem}
              pendingResolutionRef={conflictResolutionPendingRef}
            /> : null;

  return (
    <>
    <PlannerWeekChromeSlot
      daily={daily}
      incidents={weekIncidents}
      week={week}
      teamOptions={teamOptions}
      incompleteCount={incompleteCount}
      onReviewConflicts={handleReviewConflicts}
      resourceTimelineCatalog={manipulationFacilityGroups ?? undefined}
    />
    <div
      className="space-y-2"
      data-testid="planning-hub-planner-content"
    >
      {dayVisible ? <>
        {board}
        {conflictDialog && wrapManipulation(conflictDialog)}
      </> : wrapManipulation(<>{board}{conflictDialog}</>)}

      {canonicalEditing && editingItem && (
        <TimelineSwap.Provider value={swap}><InitialResourcePicker.Provider value={picker}>
        <WeekplannerPlanningSheet
          item={editingItem}
          facilityGroupsByAllocationGroup={
            manipulationFacilityGroups ?? { PITCH_HALL: [], DRESSING_ROOM: [] }
          }
          timezone={timezone}
          tenantDressingRoomOccupancyPresets={dressingRoomOccupancyPresets}
          domainEditAccess={{
            canManageTrainings: canonicalEditing.canManageTrainings,
            canManageEvents: canonicalEditing.canManageEvents,
          }}
          onClose={() => setEditingItem(null)}
          onSaved={() => {
            setEditingItem(null);
            router.refresh();
          }}
        />
        </InitialResourcePicker.Provider></TimelineSwap.Provider>
      )}

      {overrideEditing && (
        <WeekplannerOperationalPlanningSheet
          item={operationalEditingItem}
          planId={overrideEditing.planId}
          planName={overrideEditing.planName}
          overridesByKey={overrideEditing.overridesByKey}
          facilityGroupsByAllocationGroup={overrideEditing.facilityGroupsByAllocationGroup}
          timezone={timezone}
          onClose={() => setOperationalEditingItem(null)}
          onSaved={() => setOperationalEditingItem(null)}
        />
      )}

    </div>
    </>
  );
}

function WeekPlannerWorkspaceWithReconciledWeek(props: WeekPlannerWorkspaceProps) {
  const plannerWeek = usePlanningHubPlannerWeek();
  const week = plannerWeek?.week ?? props.week;
  return <WeekPlannerWorkspaceBody {...props} week={week} />;
}

export default function WeekPlannerWorkspace(props: WeekPlannerWorkspaceProps) {
  return (
    <ToastProvider>
      <PlanningHubPlannerWeekProvider serverWeek={props.week} timezone={props.timezone ?? "Europe/Zurich"}>
        <WeekPlannerWorkspaceWithReconciledWeek {...props} />
      </PlanningHubPlannerWeekProvider>
    </ToastProvider>
  );
}
