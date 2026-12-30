/**
 * SCE-HOTFIX-LOGIN-01 R6 — bounded, minimal-projection open tasks for dashboard PersonalAction.
 * Does not use TASK_AUTH_INCLUDE; assignee scope is enforced in the WHERE clause.
 */

import { Prisma, TaskStatus as TaskStatusEnum, type TaskStatus } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { sortPersonalTasks } from "./personal-ordering";
import type { LiveTaskDeadlineWindow } from "./live-task-deadline-window";
import { loadAuthorizedParentTaskRefs } from "./visibility";
import type { ListTasksFilter, PersonalTaskDto, TaskServiceContext } from "./types";

/** Max open assignee rows considered before personal ordering (dashboard hot path). */
export const DASHBOARD_OPEN_TASK_CANDIDATE_CAP = 250;

const OPEN_STATUSES = [TaskStatusEnum.OPEN, TaskStatusEnum.IN_PROGRESS] as const;

const PERSONAL_ACTION_TASK_ROW_SELECT = {
  id: true,
  title: true,
  status: true,
  priority: true,
  dueAt: true,
  createdAt: true,
  parentTaskId: true,
} as const;

type PersonalActionTaskRow = {
  id: string;
  title: string;
  status: TaskStatus;
  priority: string;
  dueAt: Date | null;
  createdAt: Date;
  parentTaskId: string | null;
};

export function myOpenAssigneeTaskWhere(ctx: TaskServiceContext) {
  return {
    tenantId: ctx.tenantId,
    assignees: { some: { userId: ctx.userId, tenantId: ctx.tenantId } },
    status: { in: [...OPEN_STATUSES] },
  };
}

function startOfToday(now: Date): Date {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  return d;
}

function endOfDueSoonWindow(now: Date): Date {
  const endOfToday = new Date(now);
  endOfToday.setHours(23, 59, 59, 999);
  const soonLimit = new Date(endOfToday);
  soonLimit.setDate(soonLimit.getDate() + 3);
  return soonLimit;
}

async function loadOpenAssigneeTaskRowsBounded(
  ctx: TaskServiceContext,
  cap: number,
  now: Date,
): Promise<PersonalActionTaskRow[]> {
  const where = myOpenAssigneeTaskWhere(ctx);
  const total = await prisma.task.count({ where });
  if (total <= cap) {
    return prisma.task.findMany({
      where,
      select: PERSONAL_ACTION_TASK_ROW_SELECT,
    });
  }

  const todayStart = startOfToday(now);
  const dueSoonEnd = endOfDueSoonWindow(now);

  const overdueTake = Math.min(cap, Math.max(Math.ceil(cap * 0.45), 40));
  const dueSoonTake = Math.min(cap, Math.max(Math.ceil(cap * 0.35), 30));
  const futureTake = Math.min(cap, Math.max(Math.ceil(cap * 0.1), 15));
  const undatedTake = Math.min(cap, Math.max(Math.ceil(cap * 0.1), 15));

  const [overdue, dueSoon, futureDated, undated] = await Promise.all([
    prisma.task.findMany({
      where: { ...where, dueAt: { lt: todayStart } },
      select: PERSONAL_ACTION_TASK_ROW_SELECT,
      orderBy: { dueAt: "asc" },
      take: overdueTake,
    }),
    prisma.task.findMany({
      where: {
        ...where,
        dueAt: { gte: todayStart, lte: dueSoonEnd },
      },
      select: PERSONAL_ACTION_TASK_ROW_SELECT,
      orderBy: { dueAt: "asc" },
      take: dueSoonTake,
    }),
    prisma.task.findMany({
      where: { ...where, dueAt: { gt: dueSoonEnd } },
      select: PERSONAL_ACTION_TASK_ROW_SELECT,
      orderBy: { dueAt: "asc" },
      take: futureTake,
    }),
    prisma.task.findMany({
      where: { ...where, dueAt: null },
      select: PERSONAL_ACTION_TASK_ROW_SELECT,
      orderBy: { createdAt: "desc" },
      take: undatedTake,
    }),
  ]);

  const byId = new Map<string, PersonalActionTaskRow>();
  for (const row of [...overdue, ...dueSoon, ...futureDated, ...undated]) {
    byId.set(row.id, row);
  }
  return [...byId.values()];
}

function mapRowToPersonalTaskDto(
  ctx: TaskServiceContext,
  row: PersonalActionTaskRow,
  parent: { id: string; title: string } | null,
): PersonalTaskDto {
  return {
    id: row.id,
    tenantId: ctx.tenantId,
    title: row.title,
    description: null,
    status: row.status,
    priority: row.priority as PersonalTaskDto["priority"],
    dueAt: row.dueAt?.toISOString() ?? null,
    reminder1At: null,
    reminder2At: null,
    reminder1PresetKey: null,
    reminder2PresetKey: null,
    completedAt: null,
    contextType: null,
    contextId: null,
    primaryInitiativeId: null,
    parentTaskId: row.parentTaskId,
    taskSeriesId: null,
    orgUnitId: null,
    visibilityScope: "ASSIGNEES_ONLY",
    createdByUserId: null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.createdAt.toISOString(),
    assignees: [],
    publicReference: null,
    parentTask: parent,
  };
}

/**
 * Dashboard / PersonalAction bounded list — minimal SELECT, capped candidate load, parent refs after slice.
 */
export async function listMyOpenTasksForPersonalActions(
  ctx: TaskServiceContext,
  filter: Pick<ListTasksFilter, "limit" | "now"> & { limit: number },
): Promise<PersonalTaskDto[]> {
  const now = filter.now ?? new Date();
  const limit = filter.limit;

  const candidateCap = Math.min(
    DASHBOARD_OPEN_TASK_CANDIDATE_CAP,
    Math.max(limit * 4, limit),
  );

  const rows = await loadOpenAssigneeTaskRowsBounded(ctx, candidateCap, now);

  const orderable = rows.map((row) => ({
    id: row.id,
    dueAt: row.dueAt?.toISOString() ?? null,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    priority: row.priority,
  }));

  const orderedIds = sortPersonalTasks(orderable, now)
    .slice(0, limit)
    .map((t) => t.id);

  const rowById = new Map(rows.map((r) => [r.id, r]));
  const sliced = orderedIds
    .map((id) => rowById.get(id))
    .filter((r): r is PersonalActionTaskRow => r != null);

  const parentIds = [
    ...new Set(
      sliced.map((r) => r.parentTaskId).filter((id): id is string => Boolean(id)),
    ),
  ];

  const parentById =
    parentIds.length > 0
      ? await loadAuthorizedParentTaskRefs(ctx, parentIds)
      : new Map<string, { id: string; title: string }>();

  return sliced.map((row) =>
    mapRowToPersonalTaskDto(
      ctx,
      row,
      row.parentTaskId ? parentById.get(row.parentTaskId) ?? null : null,
    ),
  );
}

/**
 * CR083: a live, bounded personal task snapshot. Count and ordered preview
 * share the same database snapshot and the same exact assignee predicate.
 * Callers must resolve the current tenant membership and tasks.view first.
 */
export async function loadMyOpenTaskSnapshot(
  ctx: TaskServiceContext,
  limit: number,
  deadlineWindow: Pick<LiveTaskDeadlineWindow, "todayStart" | "tomorrowStart">,
): Promise<{ count: number; overdueCount: number; dueTodayCount: number; tasks: (PersonalTaskDto & { assignedAt: string })[] }> {
  const where = myOpenAssigneeTaskWhere(ctx);
  const { todayStart, tomorrowStart } = deadlineWindow;
  const [count, overdueCount, dueTodayCount, rows] = await prisma.$transaction(async (tx) => {
    // One aggregate query, not three round trips. Match myOpenAssigneeTaskWhere:
    // tenant-qualified assignee, exact account, OPEN or IN_PROGRESS; never count
    // from the capped preview. The migrated-DB parity test covers malformed and
    // cross-tenant assignments, completed tasks and exact date boundaries.
    const [totals] = await tx.$queryRaw<{ count: number; overdueCount: number; dueTodayCount: number }[]>`
      SELECT COUNT(*)::int AS "count",
        COUNT(*) FILTER (WHERE t."dueAt" < ${todayStart})::int AS "overdueCount",
        COUNT(*) FILTER (WHERE t."dueAt" >= ${todayStart} AND t."dueAt" < ${tomorrowStart})::int AS "dueTodayCount"
      FROM "Task" t
      WHERE t."tenantId" = ${where.tenantId}
        AND t."status" IN (${OPEN_STATUSES[0]}::"TaskStatus", ${OPEN_STATUSES[1]}::"TaskStatus")
        AND EXISTS (
          SELECT 1 FROM "TaskAssignee" a WHERE a."taskId" = t."id"
            AND a."tenantId" = ${where.assignees.some.tenantId} AND a."userId" = ${where.assignees.some.userId}
        )
    `;
    if (!totals) throw new Error("Missing personal task aggregate");
    // Urgent deadlines stay first. A newly assigned older task must not be
    // buried behind distant deadlines or old undated work. The assignment
    // relation is unique per task/account; tenant qualification is mandatory.
    const rows = await tx.$queryRaw<(PersonalActionTaskRow & { assignedAt: Date })[]>`
      SELECT t."id", t."title", t."status", t."priority", t."dueAt", t."createdAt",
        t."parentTaskId", a."assignedAt"
      FROM "Task" t
      JOIN "TaskAssignee" a ON a."taskId" = t."id"
        AND a."tenantId" = ${where.tenantId} AND a."userId" = ${ctx.userId}
      WHERE t."tenantId" = ${where.tenantId}
        AND t."status" IN (${OPEN_STATUSES[0]}::"TaskStatus", ${OPEN_STATUSES[1]}::"TaskStatus")
      ORDER BY CASE WHEN t."dueAt" < ${tomorrowStart} THEN 0
        WHEN a."assignedAt" >= ${todayStart} AND a."assignedAt" < ${tomorrowStart} THEN 1
        ELSE 2 END,
        CASE WHEN t."dueAt" < ${tomorrowStart} THEN t."dueAt" END ASC NULLS LAST,
        CASE WHEN a."assignedAt" >= ${todayStart} AND a."assignedAt" < ${tomorrowStart} THEN a."assignedAt" END DESC NULLS LAST,
        t."dueAt" ASC NULLS LAST, a."assignedAt" DESC, t."id" ASC
      LIMIT ${Math.min(DASHBOARD_OPEN_TASK_CANDIDATE_CAP, Math.max(1, limit))}
    `;
    return [totals.count, totals.overdueCount, totals.dueTodayCount, rows] as const;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });

  const parentIds = [...new Set(rows.flatMap((row) =>
    row.parentTaskId ? [row.parentTaskId] : [],
  ))];
  // Never project a parent title merely because the child is assigned to us.
  const parentById = await loadAuthorizedParentTaskRefs(ctx, parentIds);
  return {
    count,
    overdueCount,
    dueTodayCount,
    tasks: rows.map((row) => ({
      ...mapRowToPersonalTaskDto(ctx, row, row.parentTaskId ? parentById.get(row.parentTaskId) ?? null : null),
      assignedAt: row.assignedAt.toISOString(),
    })),
  };
}
