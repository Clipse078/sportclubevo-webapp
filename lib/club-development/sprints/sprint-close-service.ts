import "server-only";

import {
  DevelopmentSprintGoalResult,
  DevelopmentSprintStatus,
  TaskStatus,
} from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { CD_SPRINT_API_COPY } from "@/lib/club-development/product-copy";
import { attachTransferredTasks, SprintServiceError } from "./sprint-service";
import type { SprintCloseInput, SprintCloseSnapshot, UnfinishedTaskDisposition } from "./sprint-close-types";

export type { UnfinishedTaskDisposition };
/** @deprecated Use UnfinishedTaskDisposition — kept for existing tests */
export type UnfinishedDisposition = "KEEP" | "REMOVE";

export type SprintCloseTaskSummary = {
  taskId: string;
  status: TaskStatus;
  finished: boolean;
};

export function classifySprintCloseTasks(
  tasks: { taskId: string; status: TaskStatus }[],
): { finished: SprintCloseTaskSummary[]; unfinished: SprintCloseTaskSummary[] } {
  const finished: SprintCloseTaskSummary[] = [];
  const unfinished: SprintCloseTaskSummary[] = [];
  for (const task of tasks) {
    const row: SprintCloseTaskSummary = {
      taskId: task.taskId,
      status: task.status,
      finished: task.status === TaskStatus.DONE,
    };
    if (row.finished) finished.push(row);
    else unfinished.push(row);
  }
  return { finished, unfinished };
}

/** @deprecated Legacy helper — REMOVE ≡ BACKLOG, KEEP ≡ RETAIN_HISTORICAL */
export function membershipIdsToSoftRemove(
  unfinishedTaskIds: string[],
  disposition: UnfinishedDisposition,
): string[] {
  if (disposition === "KEEP") return [];
  return [...unfinishedTaskIds];
}

export async function closeDevelopmentSprint(
  tenantId: string,
  sprintId: string,
  input: SprintCloseInput,
  closedAt: Date = new Date(),
  /** Idempotency token — repeat POST with same key returns stored snapshot without re-applying. */
  clientRequestId?: string | null,
) {
  return prisma.$transaction(async (tx) => {
    const sprint = await tx.developmentSprint.findFirst({
      where: { id: sprintId, tenantId },
      select: {
        id: true,
        status: true,
        closeSnapshot: true,
        goalResult: true,
      },
    });
    if (!sprint) throw new SprintServiceError(CD_SPRINT_API_COPY.phaseNotFound);

    if (sprint.status === DevelopmentSprintStatus.COMPLETED) {
      const existing = sprint.closeSnapshot as SprintCloseSnapshot | null;
      if (existing?.version === 1) {
        return {
          finishedCount: existing.finishedTasks.length,
          unfinishedCount: existing.unfinishedTasks.length,
          goalResult: existing.goalResult,
          idempotent: true,
          snapshot: existing,
        };
      }
      throw new SprintServiceError(CD_SPRINT_API_COPY.phaseAlreadyCompleted);
    }

    if (sprint.status !== DevelopmentSprintStatus.ACTIVE) {
      throw new SprintServiceError(CD_SPRINT_API_COPY.onlyActivePhaseCanClose);
    }

    if (!Object.values(DevelopmentSprintGoalResult).includes(input.goalResult)) {
      throw new SprintServiceError(CD_SPRINT_API_COPY.phaseGoalResultRequired);
    }

    const memberships = await tx.developmentSprintTaskMembership.findMany({
      where: { tenantId, sprintId, removedAt: null },
      select: {
        id: true,
        taskId: true,
        committedAtSprintStart: true,
        addedAfterSprintStart: true,
      },
    });

    const taskRows =
      memberships.length > 0
        ? await tx.task.findMany({
            where: { tenantId, id: { in: memberships.map((m) => m.taskId) } },
            select: { id: true, title: true, status: true },
          })
        : [];

    const titleById = new Map(taskRows.map((t) => [t.id, t.title]));
    const statusByTask = new Map(taskRows.map((t) => [t.id, t.status]));
    const classified = classifySprintCloseTasks(
      memberships.map((m) => ({
        taskId: m.taskId,
        status: statusByTask.get(m.taskId) ?? TaskStatus.OPEN,
      })),
    );

    const committedAtStartTaskIds = memberships
      .filter((m) => m.committedAtSprintStart)
      .map((m) => m.taskId);
    const addedAfterStartTaskIds = memberships
      .filter((m) => m.addedAfterSprintStart)
      .map((m) => m.taskId);

    const finishedTasks = classified.finished.map((t) => ({
      taskId: t.taskId,
      title: titleById.get(t.taskId) ?? "Aufgabe",
      statusAtClose: t.status,
      finished: true as const,
    }));

    const overrides = new Map<string, NonNullable<SprintCloseInput["taskDestinations"]>[number]>();
    for (const dest of input.taskDestinations ?? []) {
      if (!overrides.has(dest.taskId)) overrides.set(dest.taskId, dest);
    }
    const unfinishedTasks = classified.unfinished.map((t) => {
      // Cancelled tasks stay in the historical snapshot, never in the next phase.
      const dest = t.status === TaskStatus.CANCELLED
        ? { disposition: "RETAIN_HISTORICAL" as const, moveToSprintId: null }
        : overrides.get(t.taskId);
      return {
        taskId: t.taskId,
        title: titleById.get(t.taskId) ?? "Aufgabe",
        statusAtClose: t.status,
        finished: false as const,
        disposition: dest?.disposition ?? input.defaultUnfinishedDisposition,
        moveToSprintId: dest?.moveToSprintId ?? null,
      };
    });

    const destinations = new Map<string, string[]>();
    const leaving = new Set<string>();
    for (const row of unfinishedTasks) {
      if (row.disposition === "RETAIN_HISTORICAL") continue;
      leaving.add(row.taskId);
      if (row.disposition !== "FUTURE_SPRINT") continue;
      if (!row.moveToSprintId) {
        throw new SprintServiceError(CD_SPRINT_API_COPY.targetPhaseRequiredForTask(row.title));
      }
      if (row.moveToSprintId === sprintId) {
        throw new SprintServiceError(CD_SPRINT_API_COPY.cannotMoveToSamePhase);
      }
      if (!statusByTask.has(row.taskId)) throw new SprintServiceError("Aufgabe nicht gefunden.");
      const ids = destinations.get(row.moveToSprintId) ?? [];
      ids.push(row.taskId);
      destinations.set(row.moveToSprintId, ids);
    }

    const targets = destinations.size ? await tx.developmentSprint.findMany({
      where: { tenantId, id: { in: [...destinations.keys()] } },
      select: { id: true, status: true },
    }) : [];
    if (targets.length !== destinations.size) throw new SprintServiceError(CD_SPRINT_API_COPY.targetPhaseNotFound);
    if (targets.some((target) => target.status === DevelopmentSprintStatus.COMPLETED)) {
      throw new SprintServiceError(CD_SPRINT_API_COPY.completedPhaseNotAllowedAsTarget);
    }

    const snapshot: SprintCloseSnapshot = {
      version: 1,
      closedAt: closedAt.toISOString(),
      goalResult: input.goalResult,
      reviewNotes: input.reviewNotes?.trim() || null,
      finishedTasks,
      unfinishedTasks,
      committedAtStartTaskIds,
      addedAfterStartTaskIds,
      defaultUnfinishedDisposition: input.defaultUnfinishedDisposition,
    };

    if (leaving.size) {
      const removed = await tx.developmentSprintTaskMembership.updateMany({
        where: { tenantId, sprintId, removedAt: null, taskId: { in: [...leaving] } },
        data: { removedAt: closedAt },
      });
      if (removed.count !== leaving.size) throw new SprintServiceError("Die Zuordnung wurde geändert. Bitte neu laden.");
    }

    await tx.developmentSprint.update({
      where: { id: sprintId, tenantId },
      data: {
        status: DevelopmentSprintStatus.COMPLETED,
        completedAt: closedAt,
        goalResult: input.goalResult,
        reviewNotes: input.reviewNotes?.trim() || null,
        closeSnapshot: snapshot,
      },
    });

    for (const target of targets) {
      await attachTransferredTasks(tx, tenantId, target, destinations.get(target.id)!);
    }

    void clientRequestId;

    return {
      finishedCount: finishedTasks.length,
      unfinishedCount: unfinishedTasks.length,
      goalResult: input.goalResult,
      idempotent: false,
      snapshot,
    };
  }, { isolationLevel: "Serializable" }).catch((error: unknown) => {
    if ((error as { code?: string } | null)?.code === "P2034") {
      throw new SprintServiceError("Die Planung wurde gleichzeitig geändert. Bitte neu laden.");
    }
    throw error;
  });
}

/** Legacy close — maps KEEP/REMOVE to new dispositions */
export async function closeDevelopmentSprintLegacy(
  tenantId: string,
  sprintId: string,
  unfinishedDisposition: UnfinishedDisposition,
  closedAt: Date = new Date(),
) {
  return closeDevelopmentSprint(
    tenantId,
    sprintId,
    {
      goalResult: DevelopmentSprintGoalResult.PARTLY_ACHIEVED,
      defaultUnfinishedDisposition:
        unfinishedDisposition === "REMOVE" ? "BACKLOG" : "RETAIN_HISTORICAL",
    },
    closedAt,
  );
}