import type { NotificationType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { buildTaskServiceContextForActor } from "@/lib/tasks/server-context";
import { buildTaskReadWhere } from "@/lib/tasks/task-authorization";

/** Task notices have historically carried titles and comment excerpts. Being
 * their stored recipient is not, by itself, a continuing task entitlement. */
export const TASK_NOTICE_TYPES = [
  "TASK_ASSIGNED", "SUBTASK_ASSIGNED", "TASK_DUE_SOON", "TASK_OVERDUE",
  "TASK_DEADLINE_CHANGED", "TASK_REMINDER", "TASK_MENTION", "TASK_COMMENT",
] satisfies NotificationType[];

const taskNotice: Prisma.NotificationWhereInput = {
  OR: [{ type: { in: TASK_NOTICE_TYPES } }, { entityType: "TASK" }],
};
const nonTaskNotice: Prisma.NotificationWhereInput = {
  AND: [
    { type: { notIn: TASK_NOTICE_TYPES } },
    { OR: [{ entityType: null }, { entityType: { not: "TASK" } }] },
  ],
};

/** Filter in the DB BEFORE pagination/count and read/snooze mutation. A
 * missing/deleted/malformed task, foreign relation or revoked right is absent.
 * The existing task destination's TASKS_VIEW and task visibility are both
 * required. No role grants are derived from a notification. */
export async function readableTaskNoticeWhere(
  tenantId: string,
  userId: string,
  baseWhere: Prisma.NotificationWhereInput,
): Promise<Prisma.NotificationWhereInput> {
  const candidate = await prisma.notification.findFirst({
    where: { AND: [baseWhere, { tenantId, recipientUserId: userId }, taskNotice] },
    select: { id: true },
  });
  if (!candidate) return nonTaskNotice;
  const ctx = await buildTaskServiceContextForActor(userId, tenantId, { includeReferenceCode: false });
  if (!ctx || ctx.tenantId !== tenantId || ctx.userId !== userId ||
    !ctx.permissionKeys.includes(PERMISSIONS.TASKS_VIEW)) return nonTaskNotice;
  return {
    OR: [
      nonTaskNotice,
      { AND: [
        taskNotice,
        { entityType: "TASK", entityId: { equals: prisma.notification.fields.taskNoticeTaskId } },
        { taskNoticeTask: { is: buildTaskReadWhere(ctx) } },
      ] },
    ],
  };
}
