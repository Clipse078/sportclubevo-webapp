"use client";

import { ChevronDown, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { DevelopmentSprintStatus } from "@prisma/client";
import { CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY } from "@/lib/club-development/product-copy";
import { clubDevelopmentFetchJson } from "@/lib/club-development/client-fetch";
import PhaseTaskControls from "./PhaseTaskControls";
import SprintClosePanel from "./SprintClosePanel";
import type { SprintBoardCard } from "@/lib/club-development/sprints/sprint-board";
import { mapSprintBoardCardToTableModel } from "@/lib/club-development/vereinsentwicklung-connected-task-table-mappers";
import VereinsentwicklungConnectedTaskTable, { preparePhaseTasks } from "./PhaseTaskTable";
import SceCompletionProgressInline from "./SceCompletionProgressInline";
import { CD_STRATEGY_PROGRESS_COPY } from "@/lib/club-development/strategy-progress-copy";
import { useUmsetzungsplanungDragOptional } from "./UmsetzungsplanungDragContext";
import UmsetzungsplanungTaskScheduleMenu from "./UmsetzungsplanungTaskScheduleMenu";
import type { UmsetzungsplanungPhaseOption } from "@/lib/club-development/sprints/umsetzungsplanung-workspace";
import UmsetzungsplanungInlineEmpty from "./UmsetzungsplanungInlineEmpty";
import ClubDevelopmentFormError from "./ClubDevelopmentFormError";
import { SceCheckbox } from "@/components/sce/forms/SceCheckbox";

import { flattenBoardCards, retainPhaseSelection, type BoardResponse } from "@/lib/club-development/sprints/board-columns-client";

type Props = {
  sprintId: string;
  sprintSlug: string;
  sprintStatus: DevelopmentSprintStatus;
  canManageAssignments: boolean;
  schedulePhaseOptions: UmsetzungsplanungPhaseOption[];
  defaultExpanded?: boolean;
  /** Increment to expand assigned tasks (e.g. schedule drag hover). */
  expandSignal?: number;
};

export default function UmsetzungsplanungPhaseAssignedTasksPanel({
  sprintId,
  sprintSlug,
  sprintStatus,
  canManageAssignments,
  schedulePhaseOptions,
  defaultExpanded = false,
  expandSignal = 0,
}: Props) {
  const router = useRouter();
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [cards, setCards] = useState<SprintBoardCard[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [chosenTarget, setMoveTargetId] = useState("");
  const choosingTarget = expanded && canManageAssignments && selectedIds.size > 0;
  const moveTargetPhases = useMemo(
    () => choosingTarget ? schedulePhaseOptions.filter((phase) => phase.id !== sprintId) : [],
    [choosingTarget, schedulePhaseOptions, sprintId],
  );
  const moveTargetId = chosenTarget
    ? moveTargetPhases.find((phase) => phase.id === chosenTarget)?.id ?? ""
    : moveTargetPhases[0]?.id ?? "";
  const [info, setInfo] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const submittingRef = useRef(false);
  const dragCtx = useUmsetzungsplanungDragOptional();

  useEffect(() => {
    if (expandSignal > 0) setExpanded(true);
  }, [expandSignal]);

  const request = useRef(0);
  const loadAssignedTasks = useCallback(async () => {
    const seq = ++request.current;
    setLoading(true);
    setError(null);
    preparePhaseTasks();
    const result = await clubDevelopmentFetchJson<BoardResponse>(
      `/api/club-development/sprints/${sprintId}/board`,
    );
    if (request.current !== seq) return;
    setLoading(false);
    if (!result.ok) {
      setError(result.message);
      setCards(null);
      return;
    }
    const rows = flattenBoardCards(result.data);
    if (!rows) {
      setCards(null);
      setError("Aufgaben konnten nicht geladen werden.");
      return;
    }
    setCards(rows);
    setSelectedIds((previous) => retainPhaseSelection(previous, rows));
  }, [sprintId]);

  useEffect(() => {
    if (!expanded) return;
    void loadAssignedTasks();
  }, [expanded, loadAssignedTasks]);

  useEffect(() => {
    const reload = (event:Event) => {
      if (expanded && (event as CustomEvent).detail === sprintId) void loadAssignedTasks();
    };
    window.addEventListener("sce:phase-tasks",reload);
    return ()=>window.removeEventListener("sce:phase-tasks",reload);
  },[expanded,sprintId,loadAssignedTasks]);

  const selectedTask = selectedIds.size===1 ? cards?.find(t=>selectedIds.has(t.taskId)) : null;
  const taskCount = cards?.length;
  const completedCount = cards?.filter((c) => c.status === "DONE").length ?? 0;
  const tableRows = useMemo(
    () => (cards ? cards.map(mapSprintBoardCardToTableModel) : []),
    [cards],
  );

  const runBulkMutation = (action: () => Promise<void>) => {
    if (submittingRef.current || pending) return;
    submittingRef.current = true;
    setError(null);
    setInfo(null);
    startTransition(async () => {
      try {
        await action();
        setSelectedIds(new Set());
        await loadAssignedTasks();
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : "Aktion fehlgeschlagen.");
      } finally {
        submittingRef.current = false;
      }
    });
  };

  const transfer = (ids:string[], destinationId:string|null) => {
    if(!ids.length || destinationId===sprintId) return;
    runBulkMutation(async()=>{
      const res=await fetch("/api/club-development/sprints/"+sprintId+"/tasks/bulk",{
        method:"POST",headers:{"Content-Type":"application/json"},
        body:JSON.stringify({taskIds:ids,destinationId}),
      });
      const data=await res.json().catch(()=>null);
      if(!res.ok || data?.movedCount!==ids.length) throw new Error(data?.error ?? "Zuordnung nicht gespeichert.");
      window.dispatchEvent(new CustomEvent("sce:phase-tasks",{detail:destinationId}));
      setInfo(ids.length+" "+(ids.length===1?"Aufgabe":"Aufgaben")+(destinationId?" verschoben.":" zurückgestellt."));
    });
  };
  const removeSelected = ()=>transfer([...selectedIds],null);
  const moveSelected = ()=>transfer([...selectedIds],moveTargetId);
  const moveTaskToPhase = (id:string,target:string)=>transfer([id],target);
  const returnTaskToUnplanned = (id:string)=>transfer([id],null);

  const canRemoveAssignments = canManageAssignments && selectedIds.size > 0 && !pending;
  const canMoveAssignments =
    canRemoveAssignments && moveTargetPhases.length > 0 && Boolean(moveTargetId);

  return (
    <div className="px-1" data-testid={`umsetzungsplanung-phase-tasks-${sprintSlug}`}>
      <button
        type="button"
        className="flex min-h-11 w-full flex-wrap items-center justify-between gap-2 rounded-md py-1.5 text-left text-sm text-[var(--foreground)] hover:bg-[var(--surface-2)]/60"
        aria-expanded={expanded}
        onClick={() => setExpanded((v) => !v)}
        data-testid={`umsetzungsplanung-phase-tasks-toggle-${sprintSlug}`}
      >
        <span className="font-medium">{CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.assignedTasksSection}</span>
        <span className="flex min-w-0 items-center gap-2">
          {typeof taskCount === "number" && taskCount > 0 ? (
            <SceCompletionProgressInline
              metricLabel={CD_STRATEGY_PROGRESS_COPY.deliveryLabel}
              completedCount={completedCount}
              totalCount={taskCount}
              countCaption={null}
              emptyLabel="Noch keine Aufgaben"
              countSuffix="Aufgaben erledigt"
              unitShortLabel={CD_STRATEGY_PROGRESS_COPY.deliveryUnitShortLabel}
              testId={`umsetzungsplanung-phase-header-progress-${sprintSlug}`}
              className="hidden sm:flex"
            />
          ) : loading ? (
            <span className="text-xs text-[var(--muted)]">…</span>
          ) : null}
          <ChevronDown
            className={`h-4 w-4 shrink-0 transition-transform ${expanded ? "rotate-180" : ""}`}
            aria-hidden
          />
        </span>
      </button>
      {expanded ? (
        <div className="mt-1 space-y-3 pb-1">
          {loading ? (
            <p className="flex items-center gap-2 text-xs text-[var(--muted)]" role="status">
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              {CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.assignedTasksLoading}
            </p>
          ) : null}
          {error ? (
            <div className="space-y-2">
              <ClubDevelopmentFormError message={error} />
              <button
                type="button"
                className="text-xs font-medium text-[var(--sce-primary)] hover:underline"
                onClick={() => void loadAssignedTasks()}
              >
                Erneut laden
              </button>
            </div>
          ) : null}
          {!loading && !error && cards && cards.length === 0 ? (
            <UmsetzungsplanungInlineEmpty
              message={CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.noAssignedTasks}
              testId={`umsetzungsplanung-phase-tasks-empty-${sprintSlug}`}
            />
          ) : null}
          {canManageAssignments && cards?.some((card) => !["DONE", "CANCELLED"].includes(card.status)) && !selectedIds.size &&
            <p className="text-xs text-[var(--text-2)]">Aufgabe auswählen, um Priorität, Verantwortliche oder Phase zu ändern.</p>}
          {canManageAssignments && selectedTask && <PhaseTaskControls key={selectedTask.taskId} task={selectedTask} pending={pending} run={runBulkMutation} />}
          {canManageAssignments && selectedIds.size > 0 ? (
            <div className="flex flex-wrap items-end gap-2 rounded-md bg-[var(--surface-2)]/50 px-2 py-2">
              {moveTargetPhases.length > 0 ? (
                <label className="min-w-[10rem] flex-1 text-xs">
                  <span className="mb-1 block text-[var(--muted)]">
                    {CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.chooseMoveTargetPhase}
                  </span>
                  <select
                    className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5 text-sm"
                    value={moveTargetId}
                    onChange={(e) => setMoveTargetId(e.target.value)}
                    disabled={pending}
                  >
                    {!moveTargetId && <option value="" disabled>Phase wählen</option>}
                    {moveTargetPhases.map((phase) => (
                      <option key={phase.id} value={phase.id}>
                        {phase.title}
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
              <button
                type="button"
                className="min-h-11 rounded-xl bg-[var(--sce-primary)] px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50"
                disabled={!canMoveAssignments}
                onClick={moveSelected}
              >
                {CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.moveSelectedTasksAction}
                {selectedIds.size > 0 ? ` (${selectedIds.size})` : ""}
              </button>
              <button
                type="button"
                className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs font-medium text-[var(--foreground)] disabled:opacity-50"
                disabled={!canRemoveAssignments}
                onClick={removeSelected}
              >
                {CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.removeAssignmentAction}
              </button>
            </div>
          ) : null}
          {info ? <p role="status" className="text-xs text-[var(--sce-primary)]">{info}</p> : null}
          {!loading && cards && cards.length > 0 ? (
            <VereinsentwicklungConnectedTaskTable
              rows={tableRows}
              canEditStatus={canManageAssignments}
              onTaskStatusUpdated={() => void loadAssignedTasks()}
              onTaskStatusError={(message) => setError(message)}
              testId={`umsetzungsplanung-phase-task-table-${sprintSlug}`}
              phaseDrag={
                canManageAssignments
                  ? {
                      enabled: true,
                      phaseId: sprintId,
                      pending,
                      onDragStart: (taskId) => {
                        dragCtx?.beginDrag({ taskId, source: "phase", sourcePhaseId: sprintId });
                      },
                      onDragEnd: () => dragCtx?.endDrag(),
                    }
                  : undefined
              }
              renderRowActions={(row) =>
                canManageAssignments && row.status !== "DONE" && row.status !== "CANCELLED" ? (
                  <div className="flex items-center justify-end gap-1">
                    <UmsetzungsplanungTaskScheduleMenu
                      taskId={row.taskId}
                      taskTitle={row.title}
                      phaseOptions={schedulePhaseOptions}
                      sourcePhaseId={sprintId}
                      canSchedule={canManageAssignments}
                      canReturnToUnplanned
                      pending={pending}
                      onMoveToPhase={moveTaskToPhase}
                      onReturnToUnplanned={returnTaskToUnplanned}
                      testId={`umsetzungsplanung-schedule-menu-${row.taskId}`}
                    />
                    <SceCheckbox
                      checked={selectedIds.has(row.taskId)}
                      disabled={pending}
                      onChange={(event) => {
                        const checked = event.target.checked;
                        setSelectedIds((prev) => {
                          const next = new Set(prev);
                          if (checked) next.add(row.taskId);
                          else next.delete(row.taskId);
                          return next;
                        });
                      }}
                      aria-label={`Aufgabe ${row.title} auswählen`}
                    />
                  </div>
                ) : null
              }
            />
          ) : null}
          {sprintStatus==="ACTIVE" && canManageAssignments && cards && !loading && <SprintClosePanel inline sprintId={sprintId} memberships={cards} />}
        </div>
      ) : null}
    </div>
  );
}
