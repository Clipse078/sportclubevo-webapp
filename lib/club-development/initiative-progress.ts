import "server-only";

import { TaskContextType, TaskStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import {
  collectEligibleProgressLeafUnits,
  computeInitiativeProgressFromUnits,
} from "@/lib/tasks/task-hierarchy-progress";

export type InitiativeProgressSnapshot = {
  progress: number;
  completedCount: number;
  eligibleCount: number;
  taskIds: string[];
};

/**
 * Canonical initiative progress from linked Aufgaben (direct INITIATIVE context
 * and MEETING_DECISION contexts tied to this Vorhaben via Traktanden).
 *
 * SCE-TASK-01: parents with subtasks contribute their eligible children as leaf
 * units; parents are not double-counted.
 */
export async function computeInitiativeProgressSnapshot(
  tenantId: string,
  initiativeId: string,
): Promise<InitiativeProgressSnapshot> {
  const results = await computeInitiativeProgressSnapshots(tenantId, [initiativeId]);
  return results.get(initiativeId)!;
}

/** One shared read per relation for the visible set. A task can contribute
 * to several initiatives but must appear only once within each hierarchy. */
export async function computeInitiativeProgressSnapshots(
  tenantId: string,
  initiativeIds: readonly string[],
): Promise<Map<string, InitiativeProgressSnapshot>> {
  const ids = [...new Set(initiativeIds)];
  const results = new Map<string, InitiativeProgressSnapshot>();
  if (!ids.length) return results;
  const agenda = await prisma.meetingAgendaItem.findMany({
    where: { initiativeId: { in: ids }, meeting: { tenantId } },
    select: { id: true, initiativeId: true },
  });
  const owners = new Map(agenda.map(row => [row.id, row.initiativeId]));
  const decisions = agenda.length ? await prisma.meetingDecision.findMany({
    where: { sourceAgendaItemId: { in: [...owners.keys()] }, meeting: { tenantId } },
    select: { id: true, sourceAgendaItemId: true },
  }) : [];
  const byDecision = new Map(decisions.map(row => [row.id, owners.get(row.sourceAgendaItemId!)]));
  const tasks = await prisma.task.findMany({
    where: {
      tenantId,
      OR: [
        { contextType: TaskContextType.INITIATIVE, contextId: { in: ids } },
        { primaryInitiativeId: { in: ids } },
        ...(decisions.length ? [{
          contextType: TaskContextType.MEETING_DECISION, contextId: { in: [...byDecision.keys()] },
        }] : []),
      ],
      status: { not: TaskStatus.CANCELLED },
    },
    select: {
      id: true, status: true, parentTaskId: true, contextId: true,
      contextType: true, primaryInitiativeId: true,
    },
  });
  if (ids.length === 1) {
    results.set(ids[0], rollUp(tasks));
    return results;
  }
  const groups = new Map<string, typeof tasks>(ids.map(id => [id, []]));
  for (const task of tasks) {
    const primary = task.primaryInitiativeId;
    const context = task.contextType === TaskContextType.INITIATIVE
      ? task.contextId
      : task.contextType === TaskContextType.MEETING_DECISION && task.contextId
        ? byDecision.get(task.contextId) : null;
    if (primary) groups.get(primary)?.push(task);
    if (context && primary !== context) groups.get(context)?.push(task);
  }
  for (const [id, rows] of groups) results.set(id, rollUp(rows));
  return results;
}

function rollUp(tasks: Parameters<typeof collectEligibleProgressLeafUnits>[0]): InitiativeProgressSnapshot {
  const leafUnits = collectEligibleProgressLeafUnits(tasks);
  const rolled = computeInitiativeProgressFromUnits(leafUnits);
  const taskIds = leafUnits.map((u) => u.id);

  return {
    progress: rolled.percent,
    completedCount: rolled.completedCount,
    eligibleCount: rolled.totalCount,
    taskIds,
  };
}

export async function syncInitiativeStoredProgress(
  tenantId: string,
  initiativeId: string,
): Promise<InitiativeProgressSnapshot> {
  const snapshot = await computeInitiativeProgressSnapshot(tenantId, initiativeId);
  await prisma.initiative.updateMany({
    where: { id: initiativeId, tenantId },
    data: { progress: snapshot.progress },
  });
  return snapshot;
}
