"use client";
import rowStyles from "./PlanningTaskRows.module.css";
import { PersonAvatar } from "@/components/shared/PersonAvatar";


import Link from "@/components/sce/navigation/IntentLink";
import type { ReactNode } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import { GripVertical, MoreVertical } from "lucide-react";
import {
  VEREINSENTWICKLUNG_CONNECTED_TASK_TABLE_COLUMNS,
  type VereinsentwicklungConnectedTaskTableRowModel,
} from "@/lib/club-development/vereinsentwicklung-connected-task-table";
import {
  computeUnplannedListReorder,
  serializeUmsetzungsplanungDragPayload,
  UMSETZUNGSPLANUNG_DND_MIME,
} from "@/lib/club-development/umsetzungsplanung-dnd";
import VereinsentwicklungWorkspaceTaskStatusPill from "./VereinsentwicklungWorkspaceTaskStatusPill";
import VereinsentwicklungTaskStatusControl from "./VereinsentwicklungTaskStatusControl";
import VereinsentwicklungBacklogTruncatingTitle from "./VereinsentwicklungBacklogTruncatingTitle";
import VereinsentwicklungBacklogReferenceCell from "./VereinsentwicklungBacklogReferenceCell";
import VereinsentwicklungBacklogFortschrittHeader from "./VereinsentwicklungBacklogFortschrittHeader";
import VereinsentwicklungOverviewGridReservedSlot from "./VereinsentwicklungOverviewGridReservedSlot";
import SceCompletionProgressInline from "./SceCompletionProgressInline";
import UmsetzungsplanungInsertionLine from "./UmsetzungsplanungInsertionLine";
import {
  SCE_CD_BACKLOG_ROW_CLASS,
  SCE_CD_OVERVIEW_ROW_CLASS,
  SCE_CD_OVERVIEW_UNIFIED_GRID,
  SCE_CD_OVERVIEW_UNIFIED_GRID_WITH_GRIP,
} from "./sce-club-development-surface-styles";
import { CD_STRATEGY_PROGRESS_COPY } from "@/lib/club-development/strategy-progress-copy";
import { cn } from "@/lib/cn";
import { useUmsetzungsplanungTaskRowPointerDrag } from "./useUmsetzungsplanungTaskRowPointerDrag";

export type VereinsentwicklungConnectedTaskTableLayout = "backlog" | "full" | "overview";

function AssigneeCell({
  assignees,
  overviewCol,
}: {
  assignees: VereinsentwicklungConnectedTaskTableRowModel["assignees"];
  overviewCol?: boolean;
}) {
  if (assignees.length === 0) {
    return (
      <span className="text-xs text-[var(--muted)]" data-sce-overview-col={overviewCol ? "verantwortlich" : undefined}>
        —
      </span>
    );
  }

  return (
    <div
      className="flex min-w-0 w-full flex-wrap items-center gap-1.5"
      data-sce-overview-col={overviewCol ? "verantwortlich" : undefined}
    >
      {assignees.map(person => (
        <span key={person.userId} title={person.displayName} className="flex min-w-0 items-center gap-1">
          <PersonAvatar name={person.displayName} imageUrl={person.imageUrl} size={24} />
          <span className={assignees.length === 1 ? "truncate text-xs text-[var(--text-2)]" : "sr-only"}>{person.displayName}</span>
        </span>
      ))}
    </div>
  );
}

function LinkCell({
  label,
  href,
  columnLabel,
  overviewCol,
}: {
  label: string | null;
  href: string | null;
  columnLabel: typeof VEREINSENTWICKLUNG_CONNECTED_TASK_TABLE_COLUMNS.ziel | typeof VEREINSENTWICKLUNG_CONNECTED_TASK_TABLE_COLUMNS.strategie;
  overviewCol?: "kontext";
}) {
  if (!label?.trim()) {
    return (
      <span data-empty="" className="min-w-0 text-xs text-[var(--muted)]" data-sce-overview-col={overviewCol}>
        —
      </span>
    );
  }
  if (!href) {
    return (
      <span className="min-w-0 truncate text-xs text-[var(--text-2)]" data-sce-overview-col={overviewCol}>
        {label}
      </span>
    );
  }
  return (
    <Link
      href={href}
      className="min-w-0 truncate text-xs text-[var(--text-2)] hover:text-[var(--sce-primary)]"
      data-sce-overview-col={overviewCol}
    >
      <span className="sr-only">{columnLabel}: </span>
      {label}
    </Link>
  );
}

export type VereinsentwicklungTaskTableReorderConfig = {
  /** Allow drag handle for scheduling into phases. */
  dragEnabled: boolean;
  /** Allow in-list rank reorder (insertion line). */
  canReorder: boolean;
  disabledHint?: string | null;
  pending?: boolean;
  allOrderedTaskIds: string[];
  onPersistOrder: (orderedTaskIds: string[]) => Promise<{ ok: boolean; error?: string }>;
  onDragStart?: (taskId: string) => void;
  onDragEnd?: () => void;
};

export type VereinsentwicklungPhaseDragConfig = {
  enabled: boolean;
  phaseId: string;
  pending?: boolean;
  onDragStart?: (taskId: string) => void;
  onDragEnd?: () => void;
};

export type VereinsentwicklungConnectedTaskTableProps = {
  rows: VereinsentwicklungConnectedTaskTableRowModel[];
  layoutVariant?: VereinsentwicklungConnectedTaskTableLayout;
  showRowProgress?: boolean;
  showReorderHandle?: boolean;
  reorder?: VereinsentwicklungTaskTableReorderConfig;
  phaseDrag?: VereinsentwicklungPhaseDragConfig;
  canEditStatus?: boolean;
  onTaskStatusUpdated?: () => void;
  onTaskStatusError?: (message: string) => void;
  renderRowActions?: (row: VereinsentwicklungConnectedTaskTableRowModel) => ReactNode;
  footer?: ReactNode;
  testId?: string;
};

function TaskTableRow({
  row,
  gridCols,
  layoutVariant,
  showRowProgress,
  showReorderHandle,
  dragHandleEnabled,
  openRank,
  reorderPending,
  onDragStartRow,
  onDragEndRow,
  phaseDrag,
  canEditStatus,
  onTaskStatusUpdated,
  onTaskStatusError,
  renderRowActions,
  schedulingDragEnabled = false,
}: {
  row: VereinsentwicklungConnectedTaskTableRowModel;
  gridCols: string;
  layoutVariant: VereinsentwicklungConnectedTaskTableLayout;
  showRowProgress: boolean;
  showReorderHandle: boolean;
  dragHandleEnabled: boolean;
  openRank?: (trigger: HTMLElement) => void;
  reorderPending?: boolean;
  onDragStartRow?: (taskId: string) => void;
  onDragEndRow?: () => void;
  phaseDrag?: VereinsentwicklungPhaseDragConfig;
  canEditStatus?: boolean;
  onTaskStatusUpdated?: () => void;
  onTaskStatusError?: (message: string) => void;
  renderRowActions?: (row: VereinsentwicklungConnectedTaskTableRowModel) => ReactNode;
  schedulingDragEnabled?: boolean;
}) {
  const phaseHandle = Boolean(phaseDrag?.enabled) && row.status !== "DONE" && row.status !== "CANCELLED";
  function activateGrip(handle: HTMLElement) {
    if (reorderPending) return;
    if (openRank) openRank(handle);
    else handle.closest("li")?.querySelector<HTMLButtonElement>("[data-sce-schedule-trigger]")?.click();
  }
  const unifiedTaskLayout = layoutVariant === "overview" || layoutVariant === "backlog";
  const pointerDrag = useUmsetzungsplanungTaskRowPointerDrag();

  const startSchedulingPayload = (event: React.DragEvent) => {
    if (reorderPending) { event.preventDefault(); return; }
    const payload = serializeUmsetzungsplanungDragPayload(
      phaseHandle
        ? {
            taskId: row.taskId,
            source: "phase",
            sourcePhaseId: phaseDrag!.phaseId,
          }
        : {
            taskId: row.taskId,
            source: "unplanned",
          },
    );
    event.dataTransfer.setData(UMSETZUNGSPLANUNG_DND_MIME, payload);
    event.dataTransfer.effectAllowed = "move";
    if (phaseHandle) phaseDrag?.onDragStart?.(row.taskId);
    else onDragStartRow?.(row.taskId);
  };

  return (
    <>
      <div
        className={cn(
          unifiedTaskLayout ? SCE_CD_OVERVIEW_ROW_CLASS : SCE_CD_BACKLOG_ROW_CLASS,
          "sm:items-center",
          gridCols,
        )}
        data-testid={`vereinsentwicklung-task-row-${row.taskId}`}
        data-sce-backlog-row="task"
        data-sce-overview-unified-grid={unifiedTaskLayout ? "true" : undefined}
      >
        {showReorderHandle || phaseDrag?.enabled ? (
          dragHandleEnabled || phaseHandle ? (
            <div
              role="button"
              tabIndex={reorderPending ? -1 : 0}
              aria-label={`${row.title} verschieben`}
              aria-disabled={reorderPending || undefined}
              draggable={!reorderPending}
              onKeyDown={(event) => {
                if (reorderPending) return;
                if (event.key === "Enter" || event.key === " ") {
                  event.preventDefault();
                  activateGrip(event.currentTarget);
                }
              }}
              onClick={event => {
                if (!pointerDrag.consumeSuppressClick()) activateGrip(event.currentTarget);
              }}
              onPointerDown={pointerDrag.onPointerDown}
              onPointerMove={pointerDrag.onPointerMove}
              onPointerUp={pointerDrag.onPointerUp}
              onPointerCancel={pointerDrag.onPointerCancel}
              onDragStart={(event) => {
                if (!pointerDrag.shouldAllowDragStart(event)) {
                  event.preventDefault();
                  return;
                }
                pointerDrag.onDragStartAfterThreshold();
                startSchedulingPayload(event);
              }}
              onDragEnd={() => {
                pointerDrag.resetPointerGesture();
                if (phaseHandle) phaseDrag?.onDragEnd?.();
                else onDragEndRow?.();
              }}
              className="flex min-h-11 w-fit min-w-8 items-center justify-center text-[var(--muted)] cursor-grab rounded p-0.5 hover:bg-[var(--surface-2)] active:cursor-grabbing aria-disabled:opacity-50"
              data-testid={
                phaseHandle
                  ? `umsetzungsplanung-phase-drag-${row.taskId}`
                  : `umsetzungsplanung-unplanned-drag-${row.taskId}`
              }
            >
              <GripVertical className="h-4 w-4" aria-hidden />
            </div>
          ) : (
            <span className="flex items-center text-[var(--muted)]" aria-hidden>
              <GripVertical className="h-4 w-4" />
            </span>
          )
        ) : null}
        <VereinsentwicklungBacklogReferenceCell
          reference={row.publicReference}
          dataSceOverviewCol={unifiedTaskLayout ? "referenz" : undefined}
        />
        <div
          className={cn("min-w-0", rowStyles.taskTitle)}
          data-sce-overview-col={unifiedTaskLayout ? "titel" : undefined}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
        >
          <VereinsentwicklungBacklogTruncatingTitle
            title={row.title}
            href={row.taskHref}
            suppressNativeLinkDrag={Boolean(showReorderHandle || phaseHandle)}
            schedulingDrag={
              schedulingDragEnabled
                ? {
                    enabled: true,
                    pending: reorderPending,
                    onDragStart: startSchedulingPayload,
                    onDragEnd: () => {
                      if (phaseHandle) phaseDrag?.onDragEnd?.();
                      else onDragEndRow?.();
                    },
                  }
                : undefined
            }
          />
        </div>
        <LinkCell
          label={row.targetTitle}
          href={row.targetHref}
          columnLabel={VEREINSENTWICKLUNG_CONNECTED_TASK_TABLE_COLUMNS.ziel}
          overviewCol={unifiedTaskLayout ? "kontext" : undefined}
        />
        {layoutVariant === "full" ? (
          <>
            <LinkCell
              label={row.strategyTitle}
              href={row.strategyHref}
              columnLabel={VEREINSENTWICKLUNG_CONNECTED_TASK_TABLE_COLUMNS.strategie}
            />
            <span className="text-xs text-[var(--text-2)]">{row.orgUnitLabel?.trim() || "Gesamtverein"}</span>
          </>
        ) : null}
        <div className="min-w-0 w-full" data-sce-overview-col={unifiedTaskLayout ? "status" : undefined}>
          {canEditStatus && layoutVariant !== "overview" ? (
            <VereinsentwicklungTaskStatusControl
              taskId={row.taskId}
              status={row.status}
              canEdit
              onUpdated={() => onTaskStatusUpdated?.()}
              onError={onTaskStatusError}
            />
          ) : (
            <VereinsentwicklungWorkspaceTaskStatusPill status={row.status} label={row.statusLabel} />
          )}
        </div>
        {unifiedTaskLayout ? (
          <>
            <VereinsentwicklungOverviewGridReservedSlot
              column="progress"
              testId={`overview-task-progress-reserved-${row.taskId}`}
            />
            <AssigneeCell assignees={row.assignees} overviewCol />
          </>
        ) : (
          <>
            <AssigneeCell assignees={row.assignees} />
            {showRowProgress ? (
              row.progressHasChildRollup && (row.progressTotalCount ?? 0) > 0 ? (
                <SceCompletionProgressInline
                  metricLabel={CD_STRATEGY_PROGRESS_COPY.taskProgressLabel}
                  completedCount={row.progressCompletedCount ?? null}
                  totalCount={row.progressTotalCount ?? null}
                  countCaption={null}
                  emptyLabel="Noch keine Teilaufgaben"
                  countSuffix="erledigt"
                  unitShortLabel={CD_STRATEGY_PROGRESS_COPY.deliveryUnitShortLabel}
                  testId={`task-row-progress-${row.taskId}`}
                />
              ) : (
                <div className="min-w-0 text-xs text-[var(--muted)]" aria-hidden>
                  —
                </div>
              )
            ) : null}
          </>
        )}
        <div
          className="flex w-8 justify-end justify-self-end"
          data-sce-overview-col={unifiedTaskLayout ? "actions" : undefined}
        >
          {renderRowActions ? (
            renderRowActions(row)
          ) : (
            <span className="text-[var(--muted)]" aria-hidden>
              <MoreVertical className="h-4 w-4" />
            </span>
          )}
        </div>
      </div>
    </>
  );
}

export default function VereinsentwicklungConnectedTaskTable({
  rows,
  layoutVariant = "backlog",
  showRowProgress = false,
  showReorderHandle = false,
  reorder,
  phaseDrag,
  canEditStatus = false,
  onTaskStatusUpdated,
  onTaskStatusError,
  renderRowActions,
  footer,
  testId,
}: VereinsentwicklungConnectedTaskTableProps) {
  const showHandleColumn = showReorderHandle || Boolean(phaseDrag?.enabled);
  const unifiedTaskLayout = layoutVariant === "overview" || layoutVariant === "backlog";
  const showProgressColumn =
    layoutVariant === "full" &&
    (showRowProgress ||
      rows.some((row) => row.progressHasChildRollup && (row.progressTotalCount ?? 0) > 0));
  const gridCols =
    layoutVariant === "full"
      ? showHandleColumn
        ? "sm:grid-cols-[auto_minmax(0,1.35fr)_minmax(0,0.95fr)_minmax(0,0.95fr)_minmax(0,0.75fr)_minmax(0,0.8fr)_minmax(0,1fr)_auto]"
        : "sm:grid-cols-[minmax(0,1.35fr)_minmax(0,0.95fr)_minmax(0,0.95fr)_minmax(0,0.75fr)_minmax(0,0.8fr)_minmax(0,1fr)_auto]"
      : showHandleColumn
        ? SCE_CD_OVERVIEW_UNIFIED_GRID_WITH_GRIP
        : SCE_CD_OVERVIEW_UNIFIED_GRID;

  const reorderListActive = Boolean(showReorderHandle && reorder?.canReorder);
  const dragHandleEnabled = Boolean(
    showReorderHandle && (reorder?.canReorder || reorder?.dragEnabled),
  );
  const [displayRows, setDisplayRows] = useState(rows);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [positionFor, setPositionFor] = useState<string | null>(null);
  const gripRef = useRef<HTMLElement | null>(null);
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const [feedback, setFeedback] = useState("");

  function dismissRank() {
    setPositionFor(null);
    gripRef.current?.focus();
  }

  useEffect(() => {
    setDisplayRows(rows);
  }, [rows]);

  const applyReorder = useCallback(
    async (nextDisplay: VereinsentwicklungConnectedTaskTableRowModel[]) => {
      if (!reorder?.canReorder || reorder.pending || lock.current) return;
      const ids = nextDisplay.map(row => row.taskId);
      const visible = new Set(ids);
      let index = 0;
      const nextOrder = reorder.allOrderedTaskIds.map(id => visible.has(id) ? ids[index++]! : id);
      if (index !== ids.length) {
        setFeedback("Die Liste hat sich geändert. Bitte erneut laden.");
        return;
      }
      lock.current = true;
      setSaving(true);
      setFeedback("Reihenfolge wird gespeichert …");
      setDisplayRows(nextDisplay);
      try {
        const result = await reorder.onPersistOrder(nextOrder);
        if (!result.ok) throw new Error();
        setFeedback("Reihenfolge gespeichert.");
      } catch {
        setDisplayRows(displayRows);
        setFeedback("Reihenfolge konnte nicht gespeichert werden.");
      } finally {
        lock.current = false;
        setSaving(false);
      }
    },
    [displayRows, reorder],
  );

  const handleListDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      const currentDraggedId = draggedId;
      const currentDropIndex = dropIndex;
      setDraggedId(null);
      setDropIndex(null);
      reorder?.onDragEnd?.();
      if (!reorderListActive || currentDraggedId === null || currentDropIndex === null) return;

      const next = computeUnplannedListReorder(displayRows, currentDraggedId, currentDropIndex);
      if (next) void applyReorder(next);
    },
    [applyReorder, displayRows, draggedId, dropIndex, reorder, reorderListActive],
  );

  const draggedIdx = draggedId !== null ? displayRows.findIndex((r) => r.taskId === draggedId) : -1;

  const isActiveDropLine = (lineIdx: number) => {
    if (draggedId === null || dropIndex === null || dropIndex !== lineIdx) return false;
    if (draggedIdx >= 0 && (lineIdx === draggedIdx || lineIdx === draggedIdx + 1)) return false;
    return true;
  };

  const onDragStartRow = (taskId: string) => {
    setPositionFor(null);
    setDraggedId(taskId);
    reorder?.onDragStart?.(taskId);
  };

  const onDragEndRow = () => {
    setDraggedId(null);
    setDropIndex(null);
    reorder?.onDragEnd?.();
  };

  return (
    <div className={cn("space-y-0", showHandleColumn && unifiedTaskLayout && rowStyles.planning, !showHandleColumn && unifiedTaskLayout && rowStyles.tasks)} data-testid={testId}>
      <div
        className={cn(
          "hidden gap-3 border-b border-[var(--border)]/60 px-0 pb-2 text-[0.65rem] font-semibold uppercase tracking-wide text-[var(--muted)] sm:grid",
          gridCols,
        )}
        data-sce-record-header={unifiedTaskLayout && !showHandleColumn ? "" : undefined}
        data-testid="vereinsentwicklung-task-table-header"
      >
        {showHandleColumn ? <span className="w-5" /> : null}
        <span>{VEREINSENTWICKLUNG_CONNECTED_TASK_TABLE_COLUMNS.referenz}</span>
        <span>{VEREINSENTWICKLUNG_CONNECTED_TASK_TABLE_COLUMNS.aufgabe}</span>
        <span>{VEREINSENTWICKLUNG_CONNECTED_TASK_TABLE_COLUMNS.ziel}</span>
        {layoutVariant === "full" ? (
          <>
            <span>{VEREINSENTWICKLUNG_CONNECTED_TASK_TABLE_COLUMNS.strategie}</span>
            <span>{VEREINSENTWICKLUNG_CONNECTED_TASK_TABLE_COLUMNS.orgEinheit}</span>
          </>
        ) : null}
        <span>{VEREINSENTWICKLUNG_CONNECTED_TASK_TABLE_COLUMNS.status}</span>
        {unifiedTaskLayout ? (
          <>
            <span aria-hidden data-sce-overview-col="progress" />
            <span>{VEREINSENTWICKLUNG_CONNECTED_TASK_TABLE_COLUMNS.verantwortlich}</span>
          </>
        ) : (
          <>
            <span>{VEREINSENTWICKLUNG_CONNECTED_TASK_TABLE_COLUMNS.verantwortlich}</span>
            {showProgressColumn ? (
              <VereinsentwicklungBacklogFortschrittHeader unitShortLabel={CD_STRATEGY_PROGRESS_COPY.deliveryUnitShortLabel} />
            ) : null}
          </>
        )}
        <span className="w-8" aria-hidden />
      </div>

      <p role="status" className="sr-only">{feedback}</p>
      <div
        role="list"
        className="list-none divide-y divide-[var(--border)]/50"
        onDragOver={(e) => {
          if (reorderListActive) e.preventDefault();
        }}
        onDrop={reorderListActive ? handleListDrop : undefined}
        onDragLeave={reorderListActive ? () => setDropIndex(null) : undefined}
      >
        {reorderListActive ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDropIndex(0);
            }}
          >
            <UmsetzungsplanungInsertionLine active={isActiveDropLine(0)} />
          </div>
        ) : null}
        {displayRows.map((row, idx) => (
          <li
            key={row.taskId}
            role="listitem"
            className="list-none"
            onDragOver={
              reorderListActive
                ? (e) => {
                    e.preventDefault();
                    setDropIndex(idx + 1);
                  }
                : undefined
            }
          >
            <TaskTableRow
              row={row}
              gridCols={gridCols}
              layoutVariant={layoutVariant}
              showRowProgress={showProgressColumn}
              showReorderHandle={showReorderHandle}
              dragHandleEnabled={dragHandleEnabled}
              schedulingDragEnabled={dragHandleEnabled || (Boolean(phaseDrag?.enabled) && row.status !== "DONE" && row.status !== "CANCELLED")}
              reorderPending={saving || reorder?.pending || phaseDrag?.pending}
              openRank={reorderListActive && displayRows.length > 1 ? trigger => {
                gripRef.current = trigger;
                setPositionFor(row.taskId);
              } : undefined}
              onDragStartRow={onDragStartRow}
              onDragEndRow={onDragEndRow}
              phaseDrag={phaseDrag}
              canEditStatus={canEditStatus}
              onTaskStatusUpdated={onTaskStatusUpdated}
              onTaskStatusError={onTaskStatusError}
              renderRowActions={renderRowActions}
            />
            {reorderListActive && positionFor === row.taskId && (
              <form className="my-2 flex flex-wrap items-center justify-end gap-3 rounded-xl bg-[var(--surface-2)] p-3 text-sm"
                onKeyDown={event => {
                  if (event.key === "Escape") { event.preventDefault(); dismissRank(); }
                }}
                onSubmit={event => {
                  event.preventDefault();
                  const destination = Number(new FormData(event.currentTarget).get("position")) - 1;
                  dismissRank();
                  if (destination < 0 || destination >= displayRows.length || !Number.isInteger(destination)) return;
                  const next = computeUnplannedListReorder(displayRows, row.taskId, destination > idx ? destination + 1 : destination);
                  if (next) void applyReorder(next);
                }}>
                <label className="mr-auto flex w-full items-center justify-between gap-2 sm:w-auto">Position
                  <select name="position" autoFocus defaultValue={idx + 1} className="min-h-11 rounded-lg border border-[var(--border)] bg-white px-3 text-base">
                    {displayRows.map((item, i) => <option key={item.taskId} value={i + 1}>{i + 1}</option>)}
                  </select>
                </label>
                <button type="button" onClick={dismissRank} className="min-h-11">Abbrechen</button>
                <button type="submit" disabled={saving || reorder?.pending} className="min-h-11 rounded-xl bg-[var(--sce-primary)] px-3 font-semibold text-white">Verschieben</button>
              </form>
            )}
            {reorderListActive ? (
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDropIndex(idx + 1);
                }}
              >
                <UmsetzungsplanungInsertionLine active={isActiveDropLine(idx + 1)} />
              </div>
            ) : null}
          </li>
        ))}
      </div>
      {footer ? <div className="pt-3">{footer}</div> : null}
    </div>
  );
}