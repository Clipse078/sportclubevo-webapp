"use client";

import { NativeSwitch } from "@/components/ui/SwitchToggle";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useSceModalDialog } from "@/lib/ui/use-sce-modal-dialog";
import { AlertTriangle, MoreHorizontal, X } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/Button";
import { SceModalOverlay } from "@/components/ui/SceModalOverlay";
import { SCE_DIALOG_WORKSPACE_PANEL } from "@/lib/shell/responsive-layout";
import { CenterWorkspaceSearchInput } from "@/components/centers/CenterWorkspaceSearchInput";
import {
  aggregateInspectionRowStatus,
  aggregateInspectionStatusLabel,
  computeAggregateInspectionMetrics,
  computeAggregateTimeWindow,
  conflictPartnerDisplayTitle,
  filterAggregateInspectionItems,
  formatAggregateInspectionDayHeading,
  formatAggregateInspectionTimeRange,
  itemInspectionDressingLabel,
  itemInspectionPitchLabel,
  resolveAggregateSelectionId,
  type AggregateInspectionSortKey,
} from "@/lib/planning-hub/aggregate-inspection";
import { activityVisualStyle } from "@/lib/planning-hub/activity-visual-style";
import {
  weekplannerActivityTypeLabel,
  weekplannerPrimaryLabel,
  weekplannerTeamLine,
  weekplannerTimingDetail,
} from "@/lib/planning-hub/item-presenters";
import { schedulerDisplayIdentity } from "@/lib/planning-hub/scheduler-display-label";
import {
  weekplannerConflictDoubleBookingHeadline,
  weekplannerConflictPartnerTimeLabel,
} from "@/lib/planning-hub/conflict-inspection-presenters";
import { getPlanningHubItemHref } from "@/lib/planning-hub/planning-navigation";
import { canOpenPlanningHubItem } from "@/lib/planning-hub/planning-navigation-access";
import { canOpenPlannerCanonicalEditor } from "@/lib/planning-hub/planner-canonical-edit-access";
import type { ManipulationPermissionContext } from "@/lib/planning-hub/manipulation-capabilities";
import type { WeekplannerItem } from "@/lib/weekplanner/types";
import PlanningHubActivityActions from "./PlanningHubActivityActions";
import PlanningHubConflictResolutionActions from "./PlanningHubConflictResolutionActions";
import { usePlanningHubPlannerWeek } from "./PlanningHubPlannerWeekContext";
import { usePlanningHubManipulation } from "./PlanningHubManipulationContext";

export type AggregatedActivityInspectionDialogProps = {
  open: boolean;
  onClose: () => void;
  items: WeekplannerItem[];
  dayKey: string;
  locale: string;
  timezone: string;
  onOpenItem: (item: WeekplannerItem) => void;
  onEditItem?: (item: WeekplannerItem) => void;
  canEditItem?: (item: WeekplannerItem) => boolean;
  permissionContext?: Pick<
    ManipulationPermissionContext,
    | "canManageTrainings"
    | "canManageEvents"
    | "canManageAllocations"
    | "isStandardplan"
    | "alternativePlanId"
  > &
    Partial<Pick<ManipulationPermissionContext, "canViewTrainings" | "canViewEvents">>;
};

const SORT_OPTIONS: { value: AggregateInspectionSortKey; label: string }[] = [
  { value: "start-asc", label: "Startzeit (aufsteigend)" },
  { value: "start-desc", label: "Startzeit (absteigend)" },
  { value: "team", label: "Team / Aktivität" },
  { value: "facility", label: "Anlage" },
];

function SummaryMetric({
  value,
  label,
  warning,
}: {
  value: number;
  label: string;
  warning?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex min-w-[4.5rem] flex-col rounded-lg border px-3 py-2",
        warning
          ? "border-amber-500/30 bg-amber-500/[0.06]"
          : "border-[var(--border)]/80 bg-[var(--surface-2)]/50",
      )}
    >
      <span
        className={cn(
          "text-lg font-semibold tabular-nums leading-none",
          warning ? "text-amber-800/95" : "text-[var(--foreground)]",
        )}
      >
        {value}
      </span>
      <span className="mt-1 text-[11px] text-[var(--muted)]">{label}</span>
    </div>
  );
}

export default function AggregatedActivityInspectionDialog(props: AggregatedActivityInspectionDialogProps) {
  return props.open ? <ActivityComparison key={props.dayKey} {...props} /> : null;
}

function ActivityComparison({
  open,
  onClose,
  items,
  dayKey,
  locale,
  timezone,
  onOpenItem,
  onEditItem,
  canEditItem,
  permissionContext: permissionContextProp,
}: AggregatedActivityInspectionDialogProps) {
  const manipulation = usePlanningHubManipulation();
  const plannerWeek = usePlanningHubPlannerWeek();
  const permissionContext = permissionContextProp ?? manipulation?.permissionContext;
  const panelRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const titleId = "aggregated-activity-inspection-title";
  const descId = "aggregated-activity-inspection-desc";

  const [searchQuery, setSearchQuery] = useState("");
  const [filterConflicts, setConflictsOnly] = useState(false);
  const [sortKey, setSortKey] = useState<AggregateInspectionSortKey>("start-asc");
  const [chosenId, setSelectedId] = useState<string | null>(null);
  const [overflowOpen, setOverflowOpen] = useState(false);

  const metrics = useMemo(() => computeAggregateInspectionMetrics(items), [items]);
  const timeWindow = useMemo(() => computeAggregateTimeWindow(items), [items]);
  const itemsById = useMemo(
    () => new Map(items.map((item) => [item.id, item] as const)),
    [items],
  );

  const conflictsOnly = filterConflicts && metrics.conflictActivityCount > 0;
  const visibleItems = useMemo(
    () =>
      filterAggregateInspectionItems(items, {
        query: searchQuery,
        conflictsOnly,
        sortKey,
      }),
    [items, searchQuery, conflictsOnly, sortKey],
  );

  const selectedId = resolveAggregateSelectionId(visibleItems, chosenId);

  useEffect(() => {
    if (open && items.length === 0) {
      onClose();
    }
  }, [open, items.length, onClose]);

  useSceModalDialog({
    open,
    onClose,
    panelRef,
    initialFocusRef: titleRef,
  });

  if (!open) return null;

  const selectedItem = selectedId ? itemsById.get(selectedId) : undefined;
  const headerDate = formatAggregateInspectionDayHeading(dayKey, locale, timezone);
  const headerTime =
    timeWindow != null
      ? formatAggregateInspectionTimeRange(timeWindow, locale, timezone)
      : "—";
  const conflictsOnlyDisabled = metrics.conflictActivityCount === 0;

  function handlePanelKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === "Escape") e.stopPropagation();
  }

  // A retained callback is not authority. Re-evaluate live scope when the
  // selected activity or planner permissions change; alternative plans may
  // only edit supported operational activities.
  const showEdit =
    selectedItem &&
    onEditItem &&
    permissionContext &&
    (permissionContext.isStandardplan ||
      (permissionContext.alternativePlanId && selectedItem.type !== "VERANSTALTUNG")) &&
    canOpenPlannerCanonicalEditor(selectedItem, permissionContext) &&
    (canEditItem ? canEditItem(selectedItem) : true);

  const openHref = selectedItem ? getPlanningHubItemHref(selectedItem) : null;

  function canOpenItem(item: WeekplannerItem): boolean {
    if (!permissionContext) return false;
    return canOpenPlanningHubItem(item, {
      canViewTrainings: permissionContext.canViewTrainings ?? false,
      canManageTrainings: permissionContext.canManageTrainings,
      canViewEvents: permissionContext.canViewEvents ?? false,
      canManageEvents: permissionContext.canManageEvents,
    });
  }

  const selectedCanOpen = selectedItem ? canOpenItem(selectedItem) : false;

  return (
    <SceModalOverlay
      open={open}
      onBackdropClick={onClose}
      testId="aggregated-activity-inspection-dialog"
      initialFocusRef={titleRef}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        onKeyDown={handlePanelKeyDown}
        className={cn(SCE_DIALOG_WORKSPACE_PANEL, "w-full")}
      >
        <header className="shrink-0 border-b border-[var(--border)] px-5 py-4 sm:px-6">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <h2
                ref={titleRef}
                id={titleId}
                tabIndex={-1}
                className="text-base font-semibold text-[var(--foreground)] outline-none sm:text-lg"
                data-testid="aggregate-inspection-title"
              >
                {metrics.activityCount} gleichzeitige Aktivitäten
              </h2>
              <p id={descId} className="mt-1 text-sm text-[var(--text-2)]">
                {headerDate} · {headerTime}
              </p>
            </div>
            <button
              type="button"
              aria-label="Dialog schließen"
              onClick={onClose}
              className={cn(
                "shrink-0 rounded-lg p-1.5 text-[var(--text-2)]",
                "hover:bg-[var(--surface-2)] hover:text-[var(--foreground)]",
                "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sce-primary)]",
              )}
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          {plannerWeek?.plannerSyncWarning ? (
            <p
              className="mt-2 rounded-lg border border-amber-500/30 bg-amber-500/[0.06] px-3 py-2 text-xs text-amber-900/95"
              data-testid="aggregate-inspection-sync-warning"
            >
              {plannerWeek.plannerSyncWarning}
            </p>
          ) : null}

          <div
            className="mt-3 flex flex-wrap gap-2 [@media(max-height:640px)]:hidden max-md:[&>*:nth-child(n+4)]:hidden max-md:[&>*]:flex-1 max-md:[&>*]:px-2 max-md:[&>*]:py-1"
            data-testid="aggregate-inspection-metrics"
          >
            <SummaryMetric value={metrics.activityCount} label="Aktivitäten" />
            <SummaryMetric value={metrics.trainingCount} label="Trainings" />
            <SummaryMetric
              value={metrics.conflictActivityCount}
              label="Konflikte"
              warning={metrics.conflictActivityCount > 0}
            />
            <SummaryMetric value={metrics.uniqueFacilityCount} label="Anlagen" />
            <SummaryMetric value={metrics.uniqueDressingRoomCount} label="Garderoben" />
          </div>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-1 grid-rows-[minmax(0,1fr)_minmax(0,0.7fr)] lg:grid-cols-[minmax(0,1fr)_minmax(17.5rem,19rem)] lg:grid-rows-1">
          <section
            className="flex min-h-0 min-w-0 flex-col border-[var(--border)] lg:border-r"
            aria-label="Aktivitäten vergleichen"
          >
            <div className="shrink-0 space-y-2 border-b border-[var(--border)]/80 px-4 py-3 sm:px-5">
              <div className="flex flex-wrap items-center gap-2">
                <div className="min-w-[12rem] flex-1">
                  <CenterWorkspaceSearchInput
                    value={searchQuery}
                    onChange={setSearchQuery}
                    placeholder="Aktivitäten durchsuchen …"
                    ariaLabel="Aktivitäten durchsuchen"
                  />
                </div>
                <label
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-medium",
                    conflictsOnlyDisabled
                      ? "cursor-not-allowed border-[var(--border)]/60 text-[var(--muted)] opacity-60"
                      : "border-[var(--border)] text-[var(--text-2)] hover:bg-[var(--surface-2)]",
                  )}
                >
                  <NativeSwitch
                    checked={conflictsOnly}
                    disabled={conflictsOnlyDisabled}
                    onChange={(e) => setConflictsOnly(e.target.checked)}
                    data-testid="aggregate-inspection-conflicts-only"
                  />
                  Nur Konflikte
                </label>
                <label className="inline-flex items-center gap-1.5 text-xs text-[var(--text-2)]">
                  <span className="whitespace-nowrap">Sortieren nach</span>
                  <select
                    value={sortKey}
                    onChange={(e) => setSortKey(e.target.value as AggregateInspectionSortKey)}
                    className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs"
                    data-testid="aggregate-inspection-sort"
                  >
                    {SORT_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </div>

            <div
              className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain max-md:overflow-x-auto md:overflow-x-hidden"
              data-testid="aggregate-inspection-table-scroll"
            >
              <table
                className="w-full max-md:block md:min-w-[42rem] table-fixed border-collapse text-left text-xs"
                data-testid="aggregate-inspection-table"
              >
                <colgroup className="max-md:hidden">
                  <col className="w-[7.5rem]" />
                  <col className="w-[6.25rem]" />
                  <col />
                  <col className="hidden md:table-column md:w-[9rem]" />
                  <col className="hidden lg:table-column lg:w-[7rem]" />
                  <col className="w-[7rem]" />
                  <col className="w-[5.5rem]" />
                </colgroup>
                <thead className="max-md:sr-only sticky top-0 z-[1] bg-[var(--surface)] shadow-[0_1px_0_var(--border)]">
                  <tr className="text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                    <th className="px-2 py-2 font-semibold sm:px-3">Zeit</th>
                    <th className="px-1.5 py-2 font-semibold">Typ</th>
                    <th className="px-1.5 py-2 font-semibold">Team / Aktivität</th>
                    <th className="hidden px-1.5 py-2 font-semibold md:table-cell">Anlage</th>
                    <th className="hidden px-1.5 py-2 font-semibold lg:table-cell">Garderobe</th>
                    <th className="px-1.5 py-2 font-semibold">Status</th>
                    <th className="px-1.5 py-2 font-semibold">
                      <span className="sr-only">Aktionen</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="max-md:block" data-testid="aggregate-inspection-table-body">
                  {visibleItems.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-sm text-[var(--muted)]">
                        Keine Aktivitäten für die aktuelle Filterung.
                      </td>
                    </tr>
                  ) : (
                    visibleItems.map((item) => {
                      const selected = item.id === selectedId;
                      const allowedToOpen = canOpenItem(item);
                      const semantic = activityVisualStyle(item.type);
                      const status = aggregateInspectionRowStatus(item);
                      const statusLabel = aggregateInspectionStatusLabel(status);
                      return (
                        <tr
                          key={item.id}
                          data-testid={`aggregate-inspection-row-${item.id}`}
                          data-selected={selected ? "true" : "false"}
                          className={cn(
                            "cursor-pointer border-b border-[var(--border)]/40 transition-colors max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:items-center max-md:px-2 max-md:py-1 max-md:[&>td]:py-1",
                            selected
                              ? "bg-[var(--sce-primary)]/[0.08] ring-1 ring-inset ring-[var(--sce-primary)]/25"
                              : "hover:bg-[var(--surface-2)]/80",
                          )}
                          onClick={() => { setSelectedId(item.id); setOverflowOpen(false); }}
                          onDoubleClick={() => { if (allowedToOpen) onOpenItem(item); }}
                        >
                          <td
                            className="whitespace-nowrap px-2 py-1.5 tabular-nums text-[var(--text-2)] sm:px-3 max-md:row-start-2 max-md:col-start-1"
                            data-testid={`aggregate-inspection-zeit-${item.id}`}
                          >
                            {weekplannerTimingDetail(item, locale, timezone)}
                          </td>
                          <td className={cn("px-1.5 py-1.5", allowedToOpen ? "max-md:hidden" : "max-md:col-start-2 max-md:row-start-2 max-md:text-right")}>
                            <span className="inline-flex min-w-0 max-w-full items-center gap-1">
                              <span
                                className={cn("h-2 w-2 shrink-0 rounded-full", semantic.markerClass)}
                                aria-hidden
                              />
                              <span
                                className="whitespace-nowrap text-[var(--foreground)]"
                                data-testid={`aggregate-inspection-typ-${item.id}`}
                              >
                                {weekplannerActivityTypeLabel(item.type)}
                              </span>
                            </span>
                          </td>
                          <td className="min-w-0 px-1.5 py-1.5 max-md:col-start-1 max-md:row-start-1">
                            <button
                              type="button"
                              aria-pressed={selected}
                              className="block truncate font-medium w-full rounded text-left text-[var(--foreground)] focus-visible:outline-2 focus-visible:outline-[var(--sce-primary)]"
                            >
                              {schedulerDisplayIdentity(item)}
                            </button>
                          </td>
                          <td className="hidden truncate px-1.5 py-1.5 text-[var(--text-2)] md:table-cell">
                            {itemInspectionPitchLabel(item)}
                          </td>
                          <td className="hidden truncate px-1.5 py-1.5 text-[var(--text-2)] lg:table-cell">
                            {itemInspectionDressingLabel(item)}
                          </td>
                          <td className="px-1.5 py-1.5 max-md:col-start-2 max-md:row-start-1 max-md:text-right">
                            <span
                              className={cn(
                                "inline-flex whitespace-nowrap rounded-full border px-1.5 py-0.5 text-[10px] font-semibold",
                                status === "conflict"
                                  ? "border-amber-500/35 bg-amber-500/10 text-amber-900/90"
                                  : status === "end-time-action"
                                    ? "border-amber-500/25 bg-amber-500/[0.06] text-amber-800/90"
                                    : "border-[var(--border)] bg-[var(--surface-2)] text-[var(--text-2)]",
                              )}
                            >
                              {status === "conflict" && (
                                <AlertTriangle className="mr-0.5 h-3 w-3 shrink-0" aria-hidden />
                              )}
                              {statusLabel}
                            </span>
                          </td>
                          <td className={cn("px-1.5 py-1.5 max-md:text-right", !allowedToOpen && "max-md:hidden")}>
                            {allowedToOpen ? (
                              <button
                                type="button"
                                className="whitespace-nowrap rounded-md px-1.5 py-1 text-[10px] font-semibold text-[var(--sce-primary)] hover:bg-[var(--surface-2)]"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onOpenItem(item);
                                }}
                              >
                                Öffnen
                              </button>
                            ) : (
                              <span className="text-[10px] text-[var(--muted)]">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <aside
            className="flex min-h-0 w-full flex-col border-t border-[var(--border)] bg-[var(--surface)] lg:border-t-0"
            aria-label="Ausgewählte Aktivität"
            data-testid="aggregate-inspection-detail-pane"
          >
            {selectedItem ? (
              <>
                <div className="min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-5">
                  <p className="text-base font-semibold text-[var(--foreground)]">
                    {schedulerDisplayIdentity(selectedItem)}
                  </p>
                  <p className="mt-0.5 text-sm text-[var(--text-2)]">
                    {weekplannerActivityTypeLabel(selectedItem.type)} ·{" "}
                    {weekplannerTimingDetail(selectedItem, locale, timezone)}
                  </p>

                  <hr className="my-4 border-[var(--border)]/80" />

                  <dl className="space-y-3 text-sm">
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                        Team
                      </dt>
                      <dd className="mt-0.5 text-[var(--foreground)]">
                        {weekplannerTeamLine(selectedItem) ?? weekplannerPrimaryLabel(selectedItem)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                        Anlage
                      </dt>
                      <dd className="mt-0.5 text-[var(--foreground)]">
                        {itemInspectionPitchLabel(selectedItem)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                        Garderoben
                      </dt>
                      <dd className="mt-0.5 text-[var(--foreground)]">
                        {itemInspectionDressingLabel(selectedItem)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                        Status
                      </dt>
                      <dd className="mt-0.5">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 text-sm font-medium",
                            selectedItem.conflicts.length > 0
                              ? "text-amber-800/95"
                              : "text-[var(--foreground)]",
                          )}
                          data-testid="aggregate-inspection-detail-status"
                        >
                          {selectedItem.conflicts.length > 0 && (
                            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden />
                          )}
                          {aggregateInspectionStatusLabel(
                            aggregateInspectionRowStatus(selectedItem),
                          )}
                        </span>
                      </dd>
                    </div>
                  </dl>

                  {permissionContext && (
                    <PlanningHubActivityActions
                      item={selectedItem}
                      locale={locale}
                      timezone={timezone}
                      permissionContext={permissionContext}
                      testIdPrefix="aggregate-inspection"
                    />
                  )}

                  {selectedItem.conflicts.length > 0 && (
                    <div
                      className="mt-4 space-y-3"
                      data-testid="aggregate-inspection-conflict-explanations"
                    >
                      {selectedItem.conflicts.map((conflict, index) => {
                        const partnerTitle = conflictPartnerDisplayTitle(conflict, itemsById);
                        const partnerTime = weekplannerConflictPartnerTimeLabel(
                          conflict,
                          locale,
                          timezone,
                          itemsById,
                        );
                        return (
                          <div
                            key={`${conflict.occupiedResourceId ?? ""}-${conflict.facilityResourceId}-${conflict.partnerItemId ?? index}`}
                            className="rounded-lg border border-amber-500/25 bg-amber-500/[0.05] px-3 py-2.5"
                          >
                            <p className="flex items-start gap-1.5 text-sm font-semibold text-amber-900/95">
                              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                              {weekplannerConflictDoubleBookingHeadline(conflict)}
                            </p>
                            <p className="mt-2 text-xs font-medium text-[var(--text-2)]">
                              Zur gleichen Zeit durch:
                            </p>
                            <p className="mt-0.5 text-sm font-semibold text-[var(--foreground)]">
                              {partnerTitle}
                            </p>
                            {partnerTime && (
                              <p className="text-xs tabular-nums text-[var(--muted)]">{partnerTime}</p>
                            )}
                            {permissionContext && (
                              <PlanningHubConflictResolutionActions
                                item={selectedItem}
                                conflict={conflict}
                                itemsById={itemsById}
                                locale={locale}
                                timezone={timezone}
                                permissionContext={permissionContext}
                                onOpenItem={onOpenItem}
                                onEditItem={onEditItem}
                                canEditItem={canEditItem}
                                testIdPrefix="aggregate-inspection"
                              />
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2 border-t border-[var(--border)] px-4 py-3 sm:px-5">
                  {selectedCanOpen ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => onOpenItem(selectedItem)}
                      data-testid="aggregate-inspection-open"
                    >
                      Öffnen
                    </Button>
                  ) : null}
                  {showEdit && (
                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      onClick={() => onEditItem!(selectedItem)}
                      data-testid="aggregate-inspection-edit"
                    >
                      Bearbeiten
                    </Button>
                  )}
                  {selectedCanOpen && openHref && (
                    <div className="relative ml-auto">
                      <button
                        type="button"
                        aria-label="Weitere Aktionen"
                        className="rounded-lg border border-[var(--border)] p-1.5 text-[var(--text-2)] hover:bg-[var(--surface-2)]"
                        onClick={() => setOverflowOpen((v) => !v)}
                      >
                        <MoreHorizontal className="h-4 w-4" aria-hidden />
                      </button>
                      {overflowOpen && (
                        <div className="absolute bottom-full right-0 z-10 mb-1 min-w-[10rem] rounded-lg border border-[var(--border)] bg-[var(--surface)] py-1 shadow-lg">
                          <a
                            href={openHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block px-3 py-2 text-xs font-medium text-[var(--foreground)] hover:bg-[var(--surface-2)]"
                            onClick={() => setOverflowOpen(false)}
                          >
                            In neuem Tab öffnen
                          </a>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <p className="p-5 text-sm text-[var(--muted)]">Keine Aktivität ausgewählt.</p>
            )}
          </aside>
        </div>
      </div>
    </SceModalOverlay>
  );
}
