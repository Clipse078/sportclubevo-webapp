/**
 * Shared Vereinsentwicklung delivery progress rollup (task-leaf rules, deduped by Task ID).
 */

import "server-only";

import { TargetStatus, type TaskStatus, type Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import type { ActorContext } from "@/lib/visibility/actor-context";
import { applyVisibilityFilter } from "@/lib/visibility/visibility-filter";
import {
  collectEligibleProgressLeafUnits,
  computeInitiativeProgressFromUnits,
  isProgressEligibleStatus,
} from "@/lib/tasks/task-hierarchy-progress";
import { dedupeTasksById } from "./initiative-associated-tasks";
import { InitiativeMilestoneTenantError } from "./initiative-milestone-service";
import { buildTaskReadWhere } from "@/lib/tasks/visibility";
import { buildTaskServiceContextForActor } from "@/lib/tasks/server-context";
import type { TaskServiceContext } from "@/lib/tasks/types";

export type VereinsentwicklungProgressSnapshot = {
  completedCount: number;
  totalCount: number;
  percent: number;
  contributingTaskIds: string[];
};

const TASK_PROGRESS_SELECT = {
  id: true,
  status: true,
  parentTaskId: true,
} as const satisfies Prisma.TaskSelect;

function snapshotFromUnits(units: { id: string; status: TaskStatus }[]): VereinsentwicklungProgressSnapshot {
  const rollup = computeInitiativeProgressFromUnits(units);
  return {
    completedCount: rollup.completedCount,
    totalCount: rollup.totalCount,
    percent: rollup.percent,
    contributingTaskIds: units.filter((u) => isProgressEligibleStatus(u.status)).map((u) => u.id),
  };
}

/** One security context and a shared task read across visible goals. */
export async function readGoalWork(actor: ActorContext, ids: string[], links: Map<string, Set<string>>, db: Prisma.TransactionClient = prisma) {
  const ctx = actor.tenantId && ids.length
    ? await buildTaskServiceContextForActor(actor.userId, actor.tenantId, { includeReferenceCode: false })
    : null;
  return readGoalWorkWithTaskScope(ctx, ids, links, db);
}

async function readGoalWorkWithTaskScope(
  ctx: TaskServiceContext | null,
  ids: string[],
  links: Map<string, Set<string>>,
  db: Prisma.TransactionClient,
) {
  const tenantId = ctx?.tenantId;
  const groups = new Map(ids.map(id => [id, new Set<string>()]));
  const owners = new Map<string, Set<string>>();
  for (const id of ids) for (const initiative of links.get(id) ?? []) {
    if (!owners.has(initiative)) owners.set(initiative, new Set());
    owners.get(initiative)!.add(id);
  }
  const initiatives = [...owners.keys()];
  // Without links only direct target tasks can contribute. Keep the same read scope.
  type ProgressRow = Prisma.TaskGetPayload<{ select: typeof TASK_PROGRESS_SELECT }> & {
    contextId: string | null;
    contextType?: string | null;
    primaryInitiativeId?: string | null;
  };
  const rows: ProgressRow[] = !tenantId || !ctx ? [] : initiatives.length === 0
    ? await db.task.findMany({
        where: {
          tenantId, AND: [buildTaskReadWhere(ctx)],
          contextType: "TARGET", contextId: { in: ids },
        },
        select: { ...TASK_PROGRESS_SELECT, contextId: true },
      })
    : await db.task.findMany({
        where: { tenantId, AND: [buildTaskReadWhere(ctx)], OR: [
          { contextType: "TARGET", contextId: { in: ids } },
          { contextType: "INITIATIVE", contextId: { in: initiatives } },
          { primaryInitiativeId: { in: initiatives } },
        ] },
        select: { ...TASK_PROGRESS_SELECT, contextType: true, contextId: true, primaryInitiativeId: true },
      });
  const byId = new Map(rows.map(r => [r.id, r]));
  for (const row of rows) {
    if ((!initiatives.length || row.contextType === "TARGET") && row.contextId) groups.get(row.contextId)?.add(row.id);
    for (const key of [row.primaryInitiativeId, row.contextType === "INITIATIVE" && row.contextId]) {
      if (key) for (const id of owners.get(key) ?? []) groups.get(id)?.add(row.id);
    }
  }
  const units = new Map([...groups].map(([id, keys]) =>
    [id, collectEligibleProgressLeafUnits([...keys].map(key => byId.get(key)!))]));
  return (targets: readonly string[]) => snapshotFromUnits(dedupeTasksById(targets.flatMap(id => units.get(id) ?? [])));
}

/** Reuse the current task scope for a single goal already checked by the detail loader. */
export async function readTaskWorkspaceGoalCount(ctx: TaskServiceContext, targetId: string) {
  const links = await prisma.initiativeTargetLink.findMany({
    where: { tenantId: ctx.tenantId, targetId, initiative: { tenantId: ctx.tenantId } },
    select: { initiativeId: true },
  });
  const targets = [targetId];
  const groups = new Map([[targetId, new Set(links.map(({ initiativeId }) => initiativeId))]]);
  const progress = await readGoalWorkWithTaskScope(ctx, targets, groups, prisma);
  const { completedCount, totalCount } = progress(targets);
  return { completed: completedCount, total: totalCount };
}

/** Resolve links once for the entire set of goals already visible to this actor. */
export async function readTargetDelivery(actor: ActorContext, targetIds: readonly string[], db: Prisma.TransactionClient = prisma) {
  const tenantId = actor.tenantId;
  const ids = [...new Set(targetIds)];
  if (!tenantId || !ids.length) return () => snapshotFromUnits([]);
  const where = { tenantId, id: { in: ids } };
  const [targets, links] = await Promise.all([
    db.target.findMany({ where, select: { id: true } }),
    db.initiativeTargetLink.findMany({
      where: { tenantId, targetId: { in: ids }, initiative: { tenantId } },
      select: { targetId: true, initiativeId: true },
    }),
  ]);
  if (targets.length !== ids.length) throw new InitiativeMilestoneTenantError("Target not found.");
  const groups = new Map(ids.map(id => [id, new Set<string>()]));
  for (const link of links) groups.get(link.targetId)?.add(link.initiativeId);
  return readGoalWork(actor, ids, groups, db);
}

export async function computeTargetDeliveryProgress(actor: ActorContext, targetId: string) {
  return computeStrategyDeliveryProgress(actor, [targetId]);
}

export async function computeStrategyDeliveryProgress(actor: ActorContext, targetIds: readonly string[]) {
  const progress = await readTargetDelivery(actor, targetIds);
  return progress(targetIds);
}

export function formatProgressCountLabel(snapshot: VereinsentwicklungProgressSnapshot): string {
  if (snapshot.totalCount === 0) return "Noch keine Aufgaben";
  return `${snapshot.completedCount} von ${snapshot.totalCount} Aufgaben erledigt`;
}

export const TARGET_VISIBILITY_SELECT = {
  id: true,
  status: true,
  visibilityScope: true,
  createdByUserId: true,
  visibleRoleRefs: true,
  visibleUserRefs: true,
  visibleTeamRefs: true,
  visibleOrgUnitRefs: true,
  visiblePersonRefs: true,
  visibleTargetGroupRefs: true,
} as const satisfies Prisma.TargetSelect;

type TargetVisibilityRow = Prisma.TargetGetPayload<{ select: typeof TARGET_VISIBILITY_SELECT }>;

/**
 * Strategy Zielerreichung = share of visible, linked focus Ziele in canonical COMPLETED status.
 */
export async function computeStrategyGoalAchievementProgress(
  actor: ActorContext,
  targetIds: readonly string[],
): Promise<VereinsentwicklungProgressSnapshot> {
  if (!actor.tenantId || targetIds.length === 0) {
    return { completedCount: 0, totalCount: 0, percent: 0, contributingTaskIds: [] };
  }

  const rows = await prisma.target.findMany({
    where: { tenantId: actor.tenantId, id: { in: [...targetIds] } },
    select: TARGET_VISIBILITY_SELECT,
  });
  const visible = applyVisibilityFilter(rows, actor) as TargetVisibilityRow[];
  return goalCompletion(visible);
}

export function goalCompletion(visible: {status: TargetStatus}[]): VereinsentwicklungProgressSnapshot {
  const completedCount = visible.filter((t) => t.status === TargetStatus.COMPLETED).length;
  const totalCount = visible.length;
  const percent =
    totalCount === 0 ? 0 : completedCount >= totalCount ? 100 : Math.floor((completedCount / totalCount) * 100);
  return { completedCount, totalCount, percent, contributingTaskIds: [] };
}

export function formatGoalAchievementCountLabel(snapshot: VereinsentwicklungProgressSnapshot): string {
  if (snapshot.totalCount === 0) return "Noch keine Ziele";
  return `${snapshot.completedCount} von ${snapshot.totalCount} Zielen erreicht`;
}