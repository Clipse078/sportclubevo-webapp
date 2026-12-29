"use client";

import styles from "./DevelopmentSprintBoard.module.css";
import { GripVertical, Loader2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { TaskPriority, TaskStatus } from "@prisma/client";
import { taskPriorityVisual } from "@/lib/tasks/task-priority-visual";
import SprintTaskAssigneeDisplay from "./SprintTaskAssigneeDisplay";
import SprintTaskTitleLink from "./SprintTaskTitleLink";
import { clubDevelopmentFetchJson } from "@/lib/club-development/client-fetch";
import {
  EMPTY_BOARD_FILTERS,
  filterSprintBoardCards,
  groupBoardCardsByInitiative,
  isTaskOverdue,
  type SprintBoardFilterState,
} from "@/lib/club-development/sprints/sprint-board-filters";
import type { SprintBoardCard, SprintBoardColumnKey } from "@/lib/club-development/sprints/sprint-board";
import SprintInlineTaskCreate from "./SprintInlineTaskCreate";
import SprintBoardWorkspaceToolbar from "./SprintBoardWorkspaceToolbar";
import {
  SCE_CD_SECTION_BODY_CLASS,
  SCE_CD_SECTION_HEADER_CLASS,
  SCE_CD_SECTION_SHELL_CLASS,
} from "./sce-club-development-surface-styles";
import {
  VEREINSENTWICKLUNG_BOARD_COLUMNS,
  isVereinsentwicklungWorkflowBoardColumn,
  mapTaskStatusToVereinsentwicklungBoardColumn,
} from "@/lib/club-development/vereinsentwicklung-task-status";
import VereinsentwicklungTaskStatusControl from "./VereinsentwicklungTaskStatusControl";

type BoardState = Record<SprintBoardColumnKey, SprintBoardCard[]>;

function emptyBoardState(): BoardState {
  return { OPEN: [], IN_PROGRESS: [], WAITING: [], DONE: [], CANCELLED: [] };
}

function allBoardCards(board: BoardState): SprintBoardCard[] {
  return VEREINSENTWICKLUNG_BOARD_COLUMNS.flatMap((col) => board[col.key]);
}

function statusForBoardColumn(column: SprintBoardColumnKey): TaskStatus {
  switch (column) {
    case "DONE":
      return "DONE";
    case "IN_PROGRESS":
      return "IN_PROGRESS";
    case "WAITING":
      return "WAITING";
    case "CANCELLED":
      return "CANCELLED";
    default:
      return "OPEN";
  }
}

type Props = {
  sprintId: string;
  canManage: boolean;
  currentUserId: string | null;
  completed?: boolean;
  canCreateTasks: boolean;
};

function formatDue(iso: string | null) {
  if (!iso) return null;
  return new Intl.DateTimeFormat("de-CH", { day: "2-digit", month: "2-digit" }).format(new Date(iso));
}

export default function DevelopmentSprintBoard(props: Props) {
  // Do not retain another phase's cards, errors or creation draft across a
  // scope change. This also isolates callbacks from an abandoned phase.
  return <SprintBoardSession key={JSON.stringify([props.sprintId, props.currentUserId])} {...props} />;
}

function SprintBoardSession({ sprintId, canManage, currentUserId, canCreateTasks, completed = false }: Props) {
  const [board, setBoard] = useState<BoardState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [compact, setCompact] = useState(false);
  const [statusFilter, setStatusFilter] = useState("");
  const [rowOrder, setRowOrder] = useState<string[]>([]);
  useEffect(() => {
    if (!window.matchMedia) return;
    const narrow = window.matchMedia("(max-width: 1199px)");
    const update = () => setCompact(narrow.matches);
    update();
    narrow.addEventListener("change", update);
    return () => narrow.removeEventListener("change", update);
  }, []);
  const [filters, setFilters] = useState<SprintBoardFilterState>(EMPTY_BOARD_FILTERS);
  const [secondaryFiltersOpen, setSecondaryFiltersOpen] = useState(false);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  const createdTask = useRef<string | null>(null);
  useEffect(() => {
    if (!createdTask.current || !board || pending) return;
    const card = document.getElementById("phase-task-" + createdTask.current);
    createdTask.current = null;
    // Avoid taking focus back if the user has already moved to another control.
    if (!card || (document.activeElement !== document.body &&
        !document.activeElement?.closest('[data-testid="sprint-inline-task-create"]'))) return;
    card.querySelector("a")?.focus({ preventScroll: true });
    card.scrollIntoView?.({ block: "nearest" });
  }, [board, pending]);
  const pendingRead = useRef<AbortController | null>(null);
  const active = useRef(false);
  const loadBoard = useCallback((conflict?: string, focusTaskId?: string) => {
    if (!active.current) return;
    pendingRead.current?.abort();
    const controller = new AbortController();
    pendingRead.current = controller;
    startTransition(async () => {
      const result = await clubDevelopmentFetchJson<{ columns?: BoardState; error?: string }>(
        `/api/club-development/sprints/${sprintId}/board?view=cards`,
        { signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      if (!result.ok) {
        if (result.status === 401 || result.status === 403 || result.status === 404) setBoard(null);
        setError(result.message);
        return;
      }
      const columns = result.data?.columns;
      if (!columns) {
        setError("Board konnte nicht geladen werden. Bitte erneut versuchen.");
        return;
      }
      const loaded = {
        OPEN: columns?.OPEN ?? [],
        IN_PROGRESS: columns?.IN_PROGRESS ?? [],
        WAITING: columns?.WAITING ?? [],
        DONE: columns?.DONE ?? [],
        CANCELLED: columns?.CANCELLED ?? [],
      };
      createdTask.current = focusTaskId ?? null;
      setBoard(loaded);
      setError(conflict ?? null);
      // Preserve the reading order across status changes and conflicting writes.
      setRowOrder((previous) => {
        const remaining = new Set(allBoardCards(loaded).map((card) => card.taskId));
        const kept = previous.filter((id) => remaining.delete(id));
        return [...kept, ...remaining];
      });
    });
  }, [sprintId]);

  useEffect(() => {
    active.current = true;
    loadBoard();
    return () => {
      active.current = false;
      pendingRead.current?.abort();
    };
  }, [loadBoard]);

  useEffect(() => {
    const refreshOnReturn = () => {
      if (document.visibilityState === "visible") {
        loadBoard();
      }
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) loadBoard();
    };
    document.addEventListener("visibilitychange", refreshOnReturn);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", refreshOnReturn);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [loadBoard]);

  const allCards = useMemo(() => {
    if (!board) return [];
    return allBoardCards(board);
  }, [board]);

  const initiativeOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const card of allCards) {
      if (card.initiativeId && card.initiativeLabel) map.set(card.initiativeId, card.initiativeLabel);
    }
    return [...map.entries()].map(([id, label]) => ({ id, label }));
  }, [allCards]);

  const assigneeOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const card of allCards) {
      for (const a of card.assignees) map.set(a.userId, a.displayName);
    }
    return [...map.entries()].map(([id, label]) => ({ id, label }));
  }, [allCards]);

  const filteredByColumn = useMemo(() => {
    if (!board) return null;
    const next = emptyBoardState();
    for (const col of VEREINSENTWICKLUNG_BOARD_COLUMNS) {
      next[col.key] = filterSprintBoardCards(board[col.key], filters, currentUserId);
    }
    return next;
  }, [board, filters, currentUserId]);

  const rows = useMemo(() => {
    if (!compact || !filteredByColumn) return [];
    const byId = new Map(allBoardCards(filteredByColumn).map((card) => [card.taskId, card]));
    return rowOrder.map((id) => byId.get(id)).filter((card): card is SprintBoardCard =>
      Boolean(card && (!statusFilter || card.column === statusFilter)),
    );
  }, [compact, filteredByColumn, rowOrder, statusFilter]);

  const moveCard = (taskId: string, status: TaskStatus) => {
    if (!canManage || pending || !board) return;
    const card = allCards.find((item) => item.taskId === taskId);
    if (!card || card.status === status) return;
    pendingRead.current?.abort();
    setError(null);
    const moved = optimisticMove(board, taskId, status);
    setBoard(moved);
    startTransition(async () => {
      const result = await clubDevelopmentFetchJson<{ task: { id: string; status: TaskStatus } }>(
        `/api/club-development/sprints/${encodeURIComponent(sprintId)}/board/tasks/${encodeURIComponent(taskId)}/status`,
        {
          method: "PATCH",
          redirect: "error",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status, currentStatus: card.status }),
        },
      );
      if (!active.current) return;
      if (!result.ok || result.data?.task?.id !== taskId || result.data?.task?.status !== status) {
        setError(result.ok ? "Status konnte nicht bestätigt werden." : result.message);
        setBoard((current) => current === moved ? board : current);
        if (!result.ok && result.status === 409) loadBoard(result.message);
        return;
      }
      loadBoard();
    });
  };

  const onDropToColumn = (columnKey: SprintBoardColumnKey, taskId: string) => {
    if (!canManage) return;
    if (!isVereinsentwicklungWorkflowBoardColumn(columnKey)) return;
    const card = allCards.find((c) => c.taskId === taskId);
    if (!card) return;
    if (card.status === "CANCELLED") return;
    const targetStatus = statusForBoardColumn(columnKey);
    if (card.status !== targetStatus) moveCard(taskId, targetStatus);
  };

  if (!board && pending) {
    return (
      <BoardLoadingState>
        <Loader2 className="h-6 w-6 animate-spin text-[var(--muted)]" />
        <p className="text-sm text-[var(--muted)]">Aufgabenboard wird geladen …</p>
      </BoardLoadingState>
    );
  }

  if (error && !board) {
    return <BoardErrorState message={error} onRetry={() => loadBoard()} />;
  }

  if (!board || !filteredByColumn) return null;

  const totalCards = allCards.length;
  const filteredTotal = allBoardCards(filteredByColumn).length;

  return (
    <div className="space-y-4" data-testid="development-sprint-board">
      <p className="sr-only">
        Aufgaben nach Status — Karten lassen sich per Ziehen oder über das Status-Menü verschieben.
      </p>

      <SprintBoardWorkspaceToolbar
        filters={filters}
        onFiltersChange={setFilters}
        secondaryFiltersOpen={secondaryFiltersOpen}
        onSecondaryFiltersToggle={() => setSecondaryFiltersOpen((open) => !open)}
        assigneeOptions={assigneeOptions}
        initiativeOptions={initiativeOptions}
      />

      {canManage && canCreateTasks && !completed ? (
        <div className="max-w-lg">
          <SprintInlineTaskCreate sprintId={sprintId} disabled={pending} onCreated={(taskId) => {
            setStatusFilter("");
            setFilters(EMPTY_BOARD_FILTERS);
            loadBoard(undefined, taskId);
          }} />
        </div>
      ) : null}
      {compact && totalCards > 0 ? (
        <label className="flex items-center justify-between gap-2 text-sm font-medium">
          Status
          <select
            aria-label="Aufgaben nach Status"
            className="min-h-11 min-w-0 max-w-[75%] rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3"
            value={statusFilter}
            onChange={(event) => setStatusFilter(event.target.value)}
          >
            <option value="">Alle ({filteredTotal})</option>
            {VEREINSENTWICKLUNG_BOARD_COLUMNS.map(({ key, label }) => (
              <option key={key} value={key}>{label} ({filteredByColumn[key].length})</option>
            ))}
          </select>
        </label>
      ) : null}

      {error ? (
        <p role="alert" className="flex min-h-11 items-center rounded-xl bg-amber-50 px-3 py-1 text-sm text-amber-950">
          {error}
        </p>
      ) : (
        <div role="status" className="flex min-h-11 flex-wrap items-center gap-x-4 gap-y-1 text-sm text-[var(--muted)]">
          <span>{board.DONE.length} von {totalCards} erledigt</span>
          {totalCards > 0 ? (
            <progress aria-label="Fortschritt der Phase" className={styles.progress}
              value={board.DONE.length} max={totalCards} />
          ) : null}
        </div>
      )}

      {totalCards === 0 ? (
        <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface-2)] px-4 py-12 text-center text-sm text-[var(--muted)]">
          Keine Aufgaben in dieser Umsetzungsphase.

        </div>
      ) : filteredTotal === 0 || (compact && !rows.length) ? (
        <div className="rounded-xl border border-dashed border-[var(--border)] bg-[var(--surface-2)] px-4 py-12 text-center text-sm text-[var(--muted)]">
          Keine Aufgaben passen zu den aktuellen Filtern.
        </div>
      ) : compact ? (
        (filters.groupByInitiative ? groupBoardCardsByInitiative(rows) : [{ key: "all", label: "", cards: rows }]).map((group) => (
          <section key={group.key} aria-label={group.label || "Aufgaben"}>
            {group.label && <h2 className="mb-2 text-sm font-semibold">{group.label}</h2>}
            <CardStack
              cards={group.cards}
              compact
              pending={pending}
              canManage={canManage}
              sprintId={sprintId}
              onBoardRefresh={() => loadBoard()}
              onStatusError={(message, status) => { setError(message); if (status === 409) loadBoard(message); }}
              onDragStart={setDraggingId}
              onDragEnd={() => setDraggingId(null)}
            />
          </section>
        ))
      ) : (
        <BoardColumnsGrid
          board={filteredByColumn}
          fullBoard={board}
          pending={pending}
          filters={filters}
          draggingId={draggingId}
          canManage={canManage}
          sprintId={sprintId}
          onDragStart={setDraggingId}
          onDragEnd={() => setDraggingId(null)}
          onDropToColumn={onDropToColumn}
          onRefresh={() => loadBoard()}
          onStatusError={(message,status)=>{setError(message);if(status===409)loadBoard(message);}}
        />
      )}
    </div>
  );
}

function optimisticMove(board: BoardState, taskId: string, status: TaskStatus): BoardState {
  const card = allBoardCards(board).find((c) => c.taskId === taskId);
  if (!card) return board;
  const next = emptyBoardState();
  for (const col of VEREINSENTWICKLUNG_BOARD_COLUMNS) {
    next[col.key] = board[col.key].filter((c) => c.taskId !== taskId);
  }
  const column = mapTaskStatusToVereinsentwicklungBoardColumn(status);
  const updated = { ...card, status, column };
  next[column].push(updated);
  return next;
}

function BoardCardView({
  card,
  pending,
  canManage,
  sprintId,
  onBoardRefresh,
  onStatusError,
  draggable,
  onDragStart,
  onDragEnd,
}: {
  card: SprintBoardCard;
  pending: boolean;
  canManage: boolean;
  sprintId: string;
  onBoardRefresh: () => void;
  onStatusError: (message: string, status?: number) => void;
  draggable: boolean;
  onDragStart: (taskId: string) => void;
  onDragEnd: () => void;
}) {
  const priorityVisual = taskPriorityVisual(card.priority as TaskPriority);
  const due = formatDue(card.dueAt);
  const overdue = card.status !== "DONE" && card.status !== "CANCELLED" && isTaskOverdue(card.dueAt);
  const patchUrl = `/api/club-development/sprints/${encodeURIComponent(sprintId)}/board/tasks/${encodeURIComponent(card.taskId)}/status`;

  return (
    <article id={"phase-task-" + card.taskId} className="scroll-my-24 rounded-lg border border-[var(--border)] bg-[var(--surface)] p-3 shadow-sm">
      <div className="flex items-start gap-2">
        {draggable ? (
          <button
            type="button"
            aria-label={`${card.title} verschieben`}
            draggable
            onDragStart={(event) => {
              event.dataTransfer.setData("text/task-id", card.taskId);
              event.dataTransfer.effectAllowed = "move";
              onDragStart(card.taskId);
            }}
            onDragEnd={onDragEnd}
            className="mt-0.5 shrink-0 cursor-grab rounded p-0.5 text-[var(--muted)] active:cursor-grabbing hover:bg-[var(--surface-2)]"
            data-testid={`sprint-board-drag-handle-${card.taskId}`}
          >
            <GripVertical className="h-4 w-4" aria-hidden />
          </button>
        ) : null}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <SprintTaskTitleLink taskId={card.taskId} title={card.title} className="min-w-0 flex-1 basis-28 [overflow-wrap:anywhere]" />
            <span className="shrink-0 rounded-md bg-[var(--surface-2)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
              {priorityVisual.label}
            </span>
          </div>
          {due ? (
            <p className={`mt-1 text-xs ${overdue ? "font-medium text-red-600" : "text-[var(--muted)]"}`}>
              Fällig {due}
              {overdue ? " · überfällig" : ""}
            </p>
          ) : null}
          {card.initiativeLabel ? (
            <p className="mt-1 text-xs text-[var(--text-2)]">{card.initiativeLabel}</p>
          ) : null}
          <SprintTaskAssigneeDisplay assignees={card.assignees} className="mt-2" compact />
        </div>
      </div>
      <div className="mt-3">
        <VereinsentwicklungTaskStatusControl
          className="[&_select]:appearance-auto [&_select]:min-h-11 [&_select]:px-3"
          taskId={card.taskId}
          status={card.status}
          canEdit={canManage}
          disabled={pending}
          patchUrl={patchUrl}
          onUpdated={() => onBoardRefresh()}
          onError={onStatusError}
          fieldLabel={`Status für ${card.title}`}
        />
      </div>
    </article>
  );
}

function BoardColumnsGrid({
  board,
  fullBoard,
  pending,
  filters,
  draggingId,
  canManage,
  sprintId,
  onDragStart,
  onDragEnd,
  onDropToColumn,
  onRefresh,
  onStatusError,
}: {
  board: BoardState;
  fullBoard: BoardState;
  pending: boolean;
  filters: SprintBoardFilterState;
  draggingId: string | null;
  canManage: boolean;
  sprintId: string;
  onDragStart: (taskId: string) => void;
  onDragEnd: () => void;
  onDropToColumn: (column: SprintBoardColumnKey, taskId: string) => void;
  onRefresh: () => void;
  onStatusError: (message: string, status?: number) => void;
}) {
  return (
    <div className="grid gap-4 lg:grid-cols-5">
      {VEREINSENTWICKLUNG_BOARD_COLUMNS.map((col) => {
        const cards = board[col.key];
        const fullCount = fullBoard[col.key].length;
        const swimlanes = filters.groupByInitiative ? groupBoardCardsByInitiative(cards) : null;

        return (
          <section
            key={col.key}
            className={SCE_CD_SECTION_SHELL_CLASS}
            aria-label={col.label}
            onDragOver={(e) => {
              if (!col.workflow) return;
              e.preventDefault();
            }}
            onDrop={(e) => {
              if (!col.workflow) return;
              e.preventDefault();
              const taskId = draggingId ?? e.dataTransfer.getData("text/task-id");
              if (taskId) onDropToColumn(col.key, taskId);
            }}
          >
            <div className={SCE_CD_SECTION_HEADER_CLASS}>
              <h2 className="text-sm font-semibold text-[var(--foreground)]">{col.label}</h2>
              <span className="rounded-full bg-[var(--surface)] px-2 py-0.5 text-[10px] text-[var(--muted)]">
                {cards.length === fullCount ? fullCount : `${cards.length} / ${fullCount}`}
              </span>
            </div>
            <div className={SCE_CD_SECTION_BODY_CLASS}>
              {swimlanes ? (
                <div className="space-y-4">
                  {swimlanes.map((lane) => (
                    <div key={lane.key}>
                      <p className="mb-2 text-xs font-medium text-[var(--text-2)]">{lane.label}</p>
                      <CardStack
                        cards={lane.cards}
                        pending={pending}
                        canManage={canManage && col.workflow}
                        sprintId={sprintId}
                        onBoardRefresh={onRefresh}
                        onStatusError={onStatusError}
                        onDragStart={onDragStart}
                        onDragEnd={onDragEnd}
                        readOnly={!col.workflow}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                <CardStack
                  cards={cards}
                  pending={pending}
                  canManage={canManage && col.workflow}
                  sprintId={sprintId}
                  onBoardRefresh={onRefresh}
                  onStatusError={onStatusError}
                  onDragStart={onDragStart}
                  onDragEnd={onDragEnd}
                  readOnly={!col.workflow}
                />
              )}

            </div>
          </section>
        );
      })}
    </div>
  );
}

function CardStack({
  cards,
  pending,
  canManage,
  sprintId,
  onBoardRefresh,
  onStatusError,
  onDragStart,
  onDragEnd,
  compact = false,
  readOnly = false,
}: {
  cards: SprintBoardCard[];
  pending: boolean;
  canManage: boolean;
  sprintId: string;
  onBoardRefresh: () => void;
  onStatusError: (message: string, status?: number) => void;
  onDragStart: (taskId: string) => void;
  onDragEnd: () => void;
  compact?: boolean;
  readOnly?: boolean;
}) {
  const actionable = canManage && !readOnly;
  return (
    <div className="space-y-2">
      {cards.length === 0 ? (
        <p className="py-4 text-center text-xs text-[var(--muted)]">Leer</p>
      ) : (
        cards.map((card) => (
          <BoardCardView
            key={card.taskId}
            card={card}
            pending={pending}
            canManage={actionable && card.status !== "CANCELLED"}
            sprintId={sprintId}
            onBoardRefresh={onBoardRefresh}
            onStatusError={onStatusError}
            draggable={!compact && actionable && !pending && card.status !== "CANCELLED"}
            onDragStart={onDragStart}
            onDragEnd={onDragEnd}
          />
        ))
      )}
    </div>
  );
}

function BoardErrorState({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-8 text-center">
      <p className="text-sm text-rose-900">{message}</p>
      <button
        type="button"
        onClick={onRetry}
        className="mt-3 rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm text-[var(--foreground)]"
      >
        Erneut laden
      </button>
    </div>
  );
}

function BoardLoadingState({ children }: { children: React.ReactNode }) {
  return <div className="flex flex-col items-center gap-2 py-16">{children}</div>;
}