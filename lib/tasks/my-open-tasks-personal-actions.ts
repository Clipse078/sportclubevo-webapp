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
  inboxOffset?: number,
  revisionOnly = false,
): Promise<{ revisionKeys?: [string, string | null][]; count: number; overdueCount: number; dueTodayCount: number; assignedTodayCount: number; tasks: (PersonalTaskDto & { assignedAt: string })[] }> {
  const where = myOpenAssigneeTaskWhere(ctx);
  const { todayStart, tomorrowStart } = deadlineWindow;
  // A single statement provides a consistent exact aggregate and bounded
  // preview. Drive from the tenant/account assignment relation, not every club
  // task. Window aggregates are computed before LIMIT; an empty result is zero.
  // Both dashboard paths use the same ordered window and database encoding.
  // Only the interactive inbox needs complete rows without revision evidence.
  // The outer projection fingerprints at most the preview limit, never every task.
  const fingerprint = Prisma.sql`encode(sha256(convert_to(json_build_array(
    w."id", w."title", w."status", w."priority", w."dueAt", w."assignedAt"
  )::text, 'UTF8')), 'hex') AS "stamp"`;
  const projection = revisionOnly
    ? Prisma.sql`w."parentTaskId", w."count", w."overdueCount", w."dueTodayCount", w."assignedTodayCount", ${fingerprint}`
    : inboxOffset === undefined ? Prisma.sql`w.*, ${fingerprint}` : Prisma.sql`w.*`;
  type WindowRow = {
    parentTaskId: string | null;
    count: number;
    overdueCount: number;
    dueTodayCount: number;
    assignedTodayCount: number;
    stamp?: string;
  };
  type FullRow = WindowRow & PersonalActionTaskRow & { assignedAt: Date };
  const rows = await prisma.$queryRaw<(WindowRow | FullRow)[]>`
    SELECT ${projection} FROM (
    SELECT t."id", t."title", t."status", t."priority", t."dueAt", t."createdAt",
      t."parentTaskId", a."assignedAt",
      (COUNT(*) OVER ())::int AS "count",
      (COUNT(*) FILTER (WHERE t."dueAt" < ${todayStart}) OVER ())::int AS "overdueCount",
      (COUNT(*) FILTER (WHERE t."dueAt" >= ${todayStart} AND t."dueAt" < ${tomorrowStart}) OVER ())::int AS "dueTodayCount",
      (COUNT(*) FILTER (WHERE a."assignedAt" >= ${todayStart} AND a."assignedAt" < ${tomorrowStart}) OVER ())::int AS "assignedTodayCount"
    FROM "TaskAssignee" a
    JOIN "Task" t ON t."id" = a."taskId" AND t."tenantId" = a."tenantId"
    WHERE a."tenantId" = ${where.tenantId} AND a."userId" = ${ctx.userId}
      AND t."status" IN (${OPEN_STATUSES[0]}::"TaskStatus", ${OPEN_STATUSES[1]}::"TaskStatus")
    ORDER BY CASE WHEN t."dueAt" < ${todayStart} THEN 0
      WHEN t."dueAt" < ${tomorrowStart} THEN 1
      WHEN a."assignedAt" >= ${todayStart} AND a."assignedAt" < ${tomorrowStart} THEN 2
      WHEN t."dueAt" IS NOT NULL THEN 3 ELSE 4 END,
      CASE t."priority" WHEN 'URGENT' THEN 0 WHEN 'HIGH' THEN 1 WHEN 'NORMAL' THEN 2 ELSE 3 END,
      CASE WHEN t."dueAt" < ${tomorrowStart} THEN t."dueAt" END ASC NULLS LAST,
      CASE WHEN a."assignedAt" >= ${todayStart} AND a."assignedAt" < ${tomorrowStart} THEN a."assignedAt" END DESC NULLS LAST,
      t."dueAt" ASC NULLS LAST, a."assignedAt" DESC, t."id" ASC
    LIMIT ${inboxOffset === undefined ? Math.min(DASHBOARD_OPEN_TASK_CANDIDATE_CAP, Math.max(1, limit)) : Math.max(1,limit)}
    OFFSET ${inboxOffset ?? 0}
    ) w
  `;
  const {count, overdueCount, dueTodayCount, assignedTodayCount} = rows[0] ?? {count:0, overdueCount:0, dueTodayCount:0, assignedTodayCount:0};

  const parentIds = [...new Set(rows.flatMap((row) =>
    row.parentTaskId ? [row.parentTaskId] : [],
  ))];
  // Never project a parent title merely because the child is assigned to us.
  const parentById = await loadAuthorizedParentTaskRefs(ctx, parentIds);
  const totals = { count, overdueCount, dueTodayCount, assignedTodayCount };
  const revisionKeys: [string, string | null][] = [];
  const tasks: (PersonalTaskDto & { assignedAt: string })[] = [];
  for (const row of rows) {
    const parent = row.parentTaskId ? parentById.get(row.parentTaskId) ?? null : null;
    if (row.stamp) revisionKeys.push([row.stamp, parent?.title ?? null]);
    if (!revisionOnly && "id" in row) {
      tasks.push({ ...mapRowToPersonalTaskDto(ctx, row, parent), assignedAt: row.assignedAt.toISOString() });
    }
  }
  if (revisionOnly && revisionKeys.length !== rows.length) throw new Error("Incomplete task revision");
  return { ...totals, tasks, ...(revisionKeys.length ? { revisionKeys } : {}) };
}
