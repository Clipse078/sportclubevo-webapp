"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useTransition } from "react";
import type { DevelopmentSprintStatus, TaskStatus } from "@prisma/client";
import type { SprintTaskAssigneeViewModel } from "@/lib/club-development/sprints/sprint-task-assignee";
import SprintTaskAssigneeDisplay from "./SprintTaskAssigneeDisplay";
import SprintTaskTitleLink from "./SprintTaskTitleLink";
import SprintBulkTaskPlanningPanel from "./SprintBulkTaskPlanningPanel";
import { flattenBoardCards, type BoardResponse } from "@/lib/club-development/sprints/board-columns-client";
import { clubDevelopmentFetchJson } from "@/lib/club-development/client-fetch";
import { vereinsentwicklungTaskStatusLabel } from "@/lib/club-development/vereinsentwicklung-task-status";
import SprintClosePanel from "./SprintClosePanel";
import SprintInlineTaskCreate from "./SprintInlineTaskCreate";
import { CD_SPRINT_WORKSPACE_COPY } from "@/lib/club-development/product-copy";
import SceClubDevelopmentSectionShell from "./SceClubDevelopmentSectionShell";
import { SCE_CD_EMPTY_STATE_CLASS, SCE_CD_RECORD_ROW_CLASS } from "./sce-club-development-surface-styles";
import { formatTaskPriorityLabel } from "@/lib/tasks/management-labels";
import type { TaskPriority } from "@prisma/client";

export type SprintMembershipRow = {
  membershipId: string;
  taskId: string;
  title: string;
  statusLabel: string;
  status: TaskStatus;
  assignees: SprintTaskAssigneeViewModel[];
  assigneeLabels: string[];
  initiativeTitle: string | null;
  priorityLabel: string | null;
  dueLabel: string | null;
  addedAfterSprintStart: boolean;
};

type Props = {
  sprintId: string;
  sprintSlug: string;
  status: DevelopmentSprintStatus;
  canManage: boolean;
  canCreateTasks: boolean;
  initialMemberships: SprintMembershipRow[];
};

export default function DevelopmentSprintDetailWorkspace({
  sprintId,
  sprintSlug,
  status,
  canManage,
  canCreateTasks,
  initialMemberships,
}: Props) {
  const router = useRouter();
  const [memberships, setMemberships] = useState(initialMemberships);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const reloadMemberships = useCallback(() => {
    startTransition(async () => {
      const [memRes, boardRes] = await Promise.all([
        clubDevelopmentFetchJson<{ memberships: { id: string; taskId: string; addedAfterSprintStart: boolean }[] }>(
          `/api/club-development/sprints/${sprintId}/tasks`,
        ),
        clubDevelopmentFetchJson<BoardResponse>(`/api/club-development/sprints/${sprintId}/board`),
      ]);
      const rows = memRes.ok ? memRes.data?.memberships : null;
      const allCards = boardRes.ok ? flattenBoardCards(boardRes.data) : null;
      if (!Array.isArray(rows) || !allCards) {
        setError("Die Aufgaben konnten nicht aktualisiert werden. Bitte neu laden.");
        return;
      }
      setError(null);
      const cardByTaskId = new Map(allCards.map((c) => [c.taskId, c] as const));
      setMemberships(
        rows.map((row) => {
          const card = cardByTaskId.get(row.taskId);
          const dueLabel = card?.dueAt
            ? new Intl.DateTimeFormat("de-CH", { weekday: "short", timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric" }).format(
                new Date(card.dueAt),
              )
            : null;
          return {
            membershipId: row.id,
            taskId: row.taskId,
            title: card?.title ?? "Aufgabe",
            statusLabel: card ? vereinsentwicklungTaskStatusLabel(card.status) : "—",
            status: card?.status ?? "OPEN",
            assignees: card?.assignees ?? [],
            assigneeLabels: card?.assignees.map((a) => a.displayName).filter(Boolean) ?? [],
            initiativeTitle: card?.initiativeLabel ?? null,
            priorityLabel: formatTaskPriorityLabel(card?.priority as TaskPriority | undefined),
            dueLabel,
            addedAfterSprintStart: row.addedAfterSprintStart,
          };
        }),
      );
    });
  }, [sprintId]);

  useEffect(() => {
    const refreshOnReturn = () => {
      if (document.visibilityState === "visible") {
        reloadMemberships();
      }
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) reloadMemberships();
    };
    document.addEventListener("visibilitychange", refreshOnReturn);
    window.addEventListener("pageshow", onPageShow);
    return () => {
      document.removeEventListener("visibilitychange", refreshOnReturn);
      window.removeEventListener("pageshow", onPageShow);
    };
  }, [reloadMemberships]);

  const removeTask = (taskId: string) => {
    setError(null);
    startTransition(async () => {
      const res = await clubDevelopmentFetchJson<{ ok: boolean }>(`/api/club-development/sprints/${sprintId}/tasks?taskId=${encodeURIComponent(taskId)}`, {
        method: "DELETE",
      });
      if (!res.ok || !res.data?.ok) {
        setError(res.ok ? "Entfernen nicht bestätigt." : res.message);
        return;
      }
      setMemberships((prev) => prev.filter((m) => m.taskId !== taskId));
      router.refresh();
    });
  };

  const planningEnabled = canManage && status !== "COMPLETED";

  return (
    <div className="space-y-6" data-testid="sprint-detail-workspace">
      <SceClubDevelopmentSectionShell
        title={CD_SPRINT_WORKSPACE_COPY.tasksInPhase}
        bodyClassName="p-5 space-y-4"
        testId="sprint-planning-tasks-section"
      >
        <p className="text-xs text-[var(--muted)]">
          Geplante Aufgaben mit Status, Verantwortlichen und übergeordneter Aufgabe.
        </p>

        {error ? (
          <p className="rounded-md border border-rose-300 bg-rose-50 px-3 py-2 text-sm text-rose-900" role="alert">
            {error}
          </p>
        ) : null}

        <ul className="space-y-2">
          {memberships.length === 0 ? (
            <li className={SCE_CD_EMPTY_STATE_CLASS}>Noch keine Aufgaben zugeordnet.</li>
          ) : (
            memberships.map((row) => (
              <li
                key={row.membershipId}
                className={`flex flex-wrap items-center justify-between gap-3 ${SCE_CD_RECORD_ROW_CLASS}`}
              >
                <SprintTaskMembershipLink row={row} />
                {planningEnabled ? (
                  <button
                    type="button"
                    onClick={() => removeTask(row.taskId)}
                    disabled={pending}
                    className="rounded-md border border-[var(--border)] px-2 py-1 text-xs font-medium text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-red-600"
                  >
                    {CD_SPRINT_WORKSPACE_COPY.removeFromPhase}
                  </button>
                ) : null}
              </li>
            ))
          )}
        </ul>

        {planningEnabled ? (
          <>
            <SprintBulkTaskPlanningPanel
              sprintId={sprintId}
              disabled={pending}
              onAdded={() => {
                void reloadMemberships();
                router.refresh();
              }}
            />
            {canCreateTasks ? (
              <SprintInlineTaskCreate
                sprintId={sprintId}
                disabled={pending}
                onCreated={() => {
                  void reloadMemberships();
                  router.refresh();
                }}
              />
            ) : null}
          </>
        ) : null}
      </SceClubDevelopmentSectionShell>

      {canManage && status === "ACTIVE" ? (
        <SprintClosePanel
          sprintId={sprintId}
          memberships={memberships.map((m) => ({
            taskId: m.taskId,
            title: m.title,
            status: m.status,
          }))}
        />
      ) : null}

      {status === "COMPLETED" ? (
        <p className="text-sm text-[var(--muted)]">
          Abgeschlossen — Details im{" "}
          <Link
            href={`/vereinsleitung/sprints/${sprintSlug}/rueckblick`}
            className="text-[var(--sce-primary)] hover:underline"
          >
            Rückblick
          </Link>
          .
        </p>
      ) : null}
    </div>
  );
}

function SprintTaskMembershipLink({ row }: { row: SprintMembershipRow }) {
  return (
    <div className="min-w-0 flex-1 space-y-1">
      <SprintTaskTitleLink taskId={row.taskId} title={row.title} className="font-medium text-[var(--sce-primary)] hover:underline" />
      <p className="text-xs text-[var(--muted)]">
        {row.statusLabel}
        {row.priorityLabel ? ` · ${row.priorityLabel}` : ""}
        {row.initiativeTitle ? ` · ${row.initiativeTitle}` : ""}
        {row.dueLabel ? ` · Fällig ${row.dueLabel}` : ""}
        {row.addedAfterSprintStart ? ` · ${CD_SPRINT_WORKSPACE_COPY.addedAfterStart}` : ""}
      </p>
      <SprintTaskAssigneeDisplay assignees={row.assignees} compact />
    </div>
  );
}
