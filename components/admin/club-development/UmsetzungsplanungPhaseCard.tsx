"use client";

import { PersonAvatar } from "@/components/shared/PersonAvatar";
import Link from "@/components/sce/navigation/IntentLink";
import { useRouter } from "next/navigation";
import { useCallback, useState, useTransition } from "react";
import { Calendar, ChevronRight, ClipboardCheck, ExternalLink, GripVertical } from "lucide-react";
import {
  serializeUmsetzungsplanungPhaseDragPayload,
  UMSETZUNGSPLANUNG_PHASE_DND_MIME,
} from "@/lib/club-development/umsetzungsplanung-dnd";
import type { DevelopmentSprintStatus } from "@prisma/client";
import {
  CD_SPRINT_WORKSPACE_COPY,
  CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY,
} from "@/lib/club-development/product-copy";
import type { UmsetzungsplanungPhaseOption } from "@/lib/club-development/sprints/umsetzungsplanung-workspace";
import DevelopmentSprintPhaseEditMenu from "./DevelopmentSprintPhaseEditMenu";
import UmsetzungsplanungPhaseAssignedTasksPanel from "./UmsetzungsplanungPhaseAssignedTasksPanel";
import UmsetzungsplanungPhaseScheduleDropZone from "./UmsetzungsplanungPhaseScheduleDropZone";

export type UmsetzungsplanungPhaseCardItem = {
  id: string;
  slug: string;
  title: string;
  goal: string | null;
  status: DevelopmentSprintStatus;
  owner: string | null;
  ownerImage?: string | null;
  startsAt: string | null;
  endsAt: string | null;
};

function formatDate(value: string | null) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("de-CH", { weekday: "short", day: "2-digit", month: "short", year: "numeric", timeZone: "Europe/Zurich" }).format(
    new Date(value),
  );
}

export type UmsetzungsplanungPhaseReorderConfig = {
  enabled: boolean;
  pending?: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMoveUp: () => void;
  onMoveDown: () => void;
  onPhaseDragStart?: () => void;
  onPhaseDragEnd?: () => void;
};

type PhaseCardProps = {
  sprint: UmsetzungsplanungPhaseCardItem;
  canManageSprints: boolean;
  phaseOptions: UmsetzungsplanungPhaseOption[];
  readOnlyTasks?: boolean;
  phaseReorder?: UmsetzungsplanungPhaseReorderConfig;
};

export default function UmsetzungsplanungPhaseCard({
  sprint,
  canManageSprints,
  phaseOptions,
  readOnlyTasks = false,
  phaseReorder,
}: PhaseCardProps) {
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");
  const [, startTransition] = useTransition();
  const [assignedTasksExpandSignal, setAssignedTasksExpandSignal] = useState(0);
  const planningLabel =
    sprint.status === "ACTIVE"
      ? CD_SPRINT_WORKSPACE_COPY.tabPlanning
      : CD_UMSETZUNGSPLANUNG_WORKSPACE_COPY.planningDetailLink;
  const allowTaskMoves = canManageSprints && !readOnlyTasks && sprint.status !== "COMPLETED";
  const moveTargets = phaseOptions.filter((p) => p.id !== sprint.id);

  const assignDraggedTask = useCallback(
    async (taskId: string) => {
      if (!allowTaskMoves) return;
      const res = await fetch(`/api/club-development/sprints/${sprint.id}/tasks/bulk`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ taskIds: [taskId] }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.addedTaskIds?.includes(taskId)) {
        throw new Error(typeof data?.error === "string" ? data.error : "Einplanen fehlgeschlagen.");
      }
      window.dispatchEvent(new CustomEvent("sce:phase-tasks",{detail:sprint.id}));
      startTransition(() => router.refresh());
    },
    [allowTaskMoves, router, sprint.id],
  );

  return (
    <article
      className="@container min-w-0 space-y-2 border-b border-[var(--border)]/60 pb-3 last:border-b-0 last:pb-0"
      data-testid={`umsetzungsplanung-phase-${sprint.slug}`}
    >
      <UmsetzungsplanungPhaseScheduleDropZone
        phaseId={sprint.id}
        phaseTitle={sprint.title}
        acceptDrop={allowTaskMoves}
        onAssignTask={assignDraggedTask}
        onExpandPhase={() => setAssignedTasksExpandSignal((value) => value + 1)}
      >
      <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-y-3 rounded-2xl @3xl:grid-cols-[minmax(0,1fr)_auto_auto] border border-[var(--border)]/60 bg-[var(--surface)] px-3 py-2.5">
        <div className="col-start-1 row-start-1 flex min-w-0 items-start gap-2 [overflow-wrap:anywhere]">
          {phaseReorder?.enabled ? (
            <div
              role="button"
              tabIndex={phaseReorder.pending ? -1 : 0}
              aria-label={`${sprint.title} als Phase verschieben`}
              aria-disabled={phaseReorder.pending || undefined}
              aria-keyshortcuts="ArrowUp ArrowDown"
              onKeyDown={(event) => {
                if (phaseReorder.pending) return;
                if (event.key === "ArrowUp" || event.key === "ArrowDown") {
                  event.preventDefault();
                  if (event.key === "ArrowUp" && phaseReorder.canMoveUp) phaseReorder.onMoveUp();
                  if (event.key === "ArrowDown" && phaseReorder.canMoveDown) phaseReorder.onMoveDown();
                }
              }}
              draggable={!phaseReorder.pending}
              onDragStart={(event) => {
                const payload = serializeUmsetzungsplanungPhaseDragPayload({ sprintId: sprint.id });
                event.dataTransfer.setData(UMSETZUNGSPLANUNG_PHASE_DND_MIME, payload);
                event.dataTransfer.setData("text/plain", payload);
                event.dataTransfer.effectAllowed = "move";
                phaseReorder.onPhaseDragStart?.();
              }}
              onDragEnd={() => phaseReorder.onPhaseDragEnd?.()}
              className="flex h-11 w-7 shrink-0 cursor-grab items-center justify-center rounded-lg text-[var(--muted)] hover:bg-[var(--surface-2)] active:cursor-grabbing aria-disabled:opacity-50"
              data-testid={`umsetzungsplanung-phase-drag-${sprint.slug}`}
            >
              <GripVertical className="h-4 w-4" aria-hidden />
            </div>
          ) : null}
          <div className="min-w-0 flex-1">
          <Link
            href={`/vereinsleitung/sprints/${sprint.slug}`}
            className="text-sm font-semibold text-[var(--foreground)] hover:text-[var(--sce-primary)]"
          >
            {sprint.title}
          </Link>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--muted)]">
            <Calendar className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>
              {sprint.startsAt || sprint.endsAt ? formatDate(sprint.startsAt) + " – " + formatDate(sprint.endsAt) : "Zeitraum offen"}
            </span>
            {sprint.owner ? (
              <>
                <span aria-hidden>·</span>
                <span className="inline-flex min-w-0 items-center gap-1.5"><PersonAvatar name={sprint.owner} imageUrl={sprint.ownerImage} size={24} />{sprint.owner}</span>
              </>
            ) : null}
          </p>
          </div>
        </div>
        <div className="col-span-full row-start-2 flex min-w-0 flex-wrap items-center gap-2 @3xl:col-span-1 @3xl:col-start-2 @3xl:row-start-1 @3xl:ml-3">
          {allowTaskMoves && sprint.status==="PLANNED" && <button type="button" disabled={starting}
            className="min-h-11 @max-sm:flex-auto rounded-xl border border-[var(--border)] bg-white px-3 text-sm font-semibold text-[var(--sce-primary)]"
            onClick={async()=>{
              setStarting(true);setStartError("");
              try {
                const response=await fetch("/api/club-development/sprints/"+sprint.id,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({status:"ACTIVE"})});
                const data = await response.json();
                if (!response.ok || data?.sprint?.status !== "ACTIVE") throw new Error();
                router.refresh();
              } catch {setStarting(false);setStartError("Start nicht bestätigt. Bitte die Planung neu laden.");}
            }}>{starting?"Wird gestartet …":"Phase starten"}</button>}
          {startError && <p role="alert">{startError}</p>}
          <Link
            href={`/vereinsleitung/sprints/${sprint.slug}/board`}
            className="inline-flex min-h-11 items-center justify-center @max-sm:flex-auto gap-1.5 rounded-xl bg-[var(--sce-primary)] px-3 py-1.5 text-xs font-medium text-white hover:opacity-95"
          >
            Board öffnen
            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
          </Link>
          <Link
            href={`/vereinsleitung/sprints/${sprint.slug}`}
            className="inline-flex min-h-11 items-center justify-center @max-sm:flex-auto gap-1 rounded-xl border border-[var(--border)] px-2.5 py-1.5 text-xs font-medium text-[var(--sce-primary)]"
          >
            {planningLabel}
            <ChevronRight className="h-3.5 w-3.5" aria-hidden />
          </Link>
          {sprint.status === "COMPLETED" || sprint.status === "ACTIVE" ? (
            <Link
              href={`/vereinsleitung/sprints/${sprint.slug}/rueckblick`}
              className="inline-flex min-h-11 items-center justify-center @max-sm:flex-auto gap-1.5 rounded-xl border border-[var(--border)]/80 bg-[var(--surface-2)]/80 px-2.5 py-1.5 text-xs font-medium text-[var(--sce-primary)] hover:bg-[var(--surface)]"
            >
              <ClipboardCheck className="h-3.5 w-3.5" aria-hidden />
              {CD_SPRINT_WORKSPACE_COPY.reviewQuickLink}
            </Link>
          ) : null}
        </div>
          <DevelopmentSprintPhaseEditMenu
            sprint={{
              id: sprint.id,
              slug: sprint.slug,
              title: sprint.title,
              goal: sprint.goal,
              status: sprint.status,
              startsAt: sprint.startsAt,
              endsAt: sprint.endsAt,
            }}
            canManage={canManageSprints}
            canMoveUp={phaseReorder?.canMoveUp}
            canMoveDown={phaseReorder?.canMoveDown}
            onMoveUp={phaseReorder?.onMoveUp}
            onMoveDown={phaseReorder?.onMoveDown}
            reorderPending={phaseReorder?.pending}
          />
      </div>
      <UmsetzungsplanungPhaseAssignedTasksPanel
        sprintId={sprint.id}
        sprintSlug={sprint.slug}
        sprintStatus={sprint.status}
        canManageAssignments={allowTaskMoves}
        moveTargetPhases={moveTargets}
        schedulePhaseOptions={phaseOptions}
        expandSignal={assignedTasksExpandSignal}
      />
      </UmsetzungsplanungPhaseScheduleDropZone>
    </article>
  );
}

type PlannedPhaseListProps = {
  items: UmsetzungsplanungPhaseCardItem[];
  canManageSprints: boolean;
  phaseOptions: UmsetzungsplanungPhaseOption[];
  readOnlyTasks?: boolean;
  plannedReorder?: {
    enabled: boolean;
    pending?: boolean;
    orderedIds: string[];
    onPersistOrder: (orderedIds: string[]) => Promise<{ ok: boolean }>;
  };
};

export function UmsetzungsplanungPhaseList({
  items,
  canManageSprints,
  phaseOptions,
  readOnlyTasks,
  plannedReorder,
}: PlannedPhaseListProps) {
  return (
    <ul className="space-y-0" data-testid="umsetzungsplanung-phase-list">
      {items.map((sprint, index) => {
        const reorderEnabled = Boolean(plannedReorder?.enabled && sprint.status === "PLANNED");
        const reorderConfig: UmsetzungsplanungPhaseReorderConfig | undefined = reorderEnabled
          ? {
              enabled: true,
              pending: plannedReorder?.pending,
              canMoveUp: index > 0,
              canMoveDown: index < items.length - 1,
              onMoveUp: () => {
                if (!plannedReorder) return;
                const next = [...plannedReorder.orderedIds];
                const idx = next.indexOf(sprint.id);
                if (idx <= 0) return;
                next.splice(idx, 1);
                next.splice(idx - 1, 0, sprint.id);
                void plannedReorder.onPersistOrder(next);
              },
              onMoveDown: () => {
                if (!plannedReorder) return;
                const next = [...plannedReorder.orderedIds];
                const idx = next.indexOf(sprint.id);
                if (idx < 0 || idx >= next.length - 1) return;
                next.splice(idx, 1);
                next.splice(idx + 1, 0, sprint.id);
                void plannedReorder.onPersistOrder(next);
              },
            }
          : undefined;
        return (
          <li key={sprint.id}>
            <UmsetzungsplanungPhaseCard
              sprint={sprint}
              canManageSprints={canManageSprints}
              phaseOptions={phaseOptions}
              readOnlyTasks={readOnlyTasks}
              phaseReorder={reorderConfig}
            />
          </li>
        );
      })}
    </ul>
  );
}