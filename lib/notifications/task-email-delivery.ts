import type { Notification, NotificationType, Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { buildTaskServiceContextForActor } from "@/lib/tasks/server-context";
import { buildTaskReadWhere } from "@/lib/tasks/task-authorization";
import { getEffectiveNotificationPreference } from "./preference-service";
import { TASK_NOTICE_TYPES } from "./task-notice-access";
import {
  buildTaskAssignedDedupKey, buildSubtaskAssignedDedupKey, buildTaskDueSoonDedupKey,
  buildTaskOverdueDedupKey, buildTaskReminderDedupKey, buildTaskDeadlineChangedDedupKey,
} from "./deduplication";

type TaskNotice = Pick<Notification, "id" | "tenantId" | "recipientUserId" | "type" | "entityType">;
type BlockReason = "TASK_ACCESS_REVOKED" | "TASK_EVENT_OBSOLETE" | "TASK_EMAIL_DISABLED" | "TASK_ALREADY_READ";
export function isTaskDeliveryNotice(notice: { type: NotificationType; entityType: string | null }): boolean {
  return notice.entityType === "TASK" || TASK_NOTICE_TYPES.includes(notice.type as typeof TASK_NOTICE_TYPES[number]);
}

/** Just-before-send task validation. Throws on database errors so the existing
 * worker retries; permanently revoked/obsolete deliveries are skipped. */
export async function taskEmailDeliveryBlockReason(notice: TaskNotice, now = new Date(), expectedEmail?: string): Promise<BlockReason | null> {
  if (!isTaskDeliveryNotice(notice)) return null;
  const { tenantId, recipientUserId: userId } = notice;
  if (notice.entityType !== "TASK") return "TASK_ACCESS_REVOKED";
  const membership = await prisma.tenantMembership.findFirst({
    where: { tenantId, userId, isActive: true, user: { isActive: true, ...(expectedEmail ? { email: expectedEmail } : {}) }, tenant: { status: "ACTIVE" } },
    select: { id: true },
  });
  if (!membership) return "TASK_ACCESS_REVOKED";
  const ctx = await buildTaskServiceContextForActor(userId, tenantId, { includeReferenceCode: false });
  if (!ctx || ctx.tenantId !== tenantId || ctx.userId !== userId ||
      !ctx.permissionKeys.includes(PERMISSIONS.TASKS_VIEW)) return "TASK_ACCESS_REVOKED";
  const current = await prisma.notification.findFirst({
    where: {
      id: notice.id, tenantId, recipientUserId: userId, type: notice.type, entityType: "TASK",
      entityId: { equals: prisma.notification.fields.taskNoticeTaskId },
      taskNoticeTask: { is: buildTaskReadWhere(ctx) },
    },
    select: { readAt: true, deduplicationKey: true, taskNoticeTask: { select: {
      id: true, status: true, dueAt: true, reminder1At: true, reminder2At: true,
      assignees: { where: { tenantId, userId }, select: { assignedAt: true }, take: 1 },
      followers: { where: { tenantId, userId }, select: { id: true }, take: 1 },
    } } },
  });
  if (!current?.taskNoticeTask) return "TASK_ACCESS_REVOKED";
  if (current.readAt) return "TASK_ALREADY_READ";
  const preference = await getEffectiveNotificationPreference(tenantId, userId, notice.type);
  if (!preference.emailEnabled) return "TASK_EMAIL_DISABLED";
  const task = current.taskNoticeTask;
  const key = current.deduplicationKey;
  const event = { taskId: task.id, recipientUserId: userId };
  const active = task.status === "OPEN" || task.status === "IN_PROGRESS";
  const assigned = task.assignees[0];
  switch (notice.type) {
    case "TASK_ASSIGNED":
    case "SUBTASK_ASSIGNED":
      if (!assigned || task.status === "DONE" || task.status === "CANCELLED" || key !== (notice.type === "TASK_ASSIGNED" ? buildTaskAssignedDedupKey : buildSubtaskAssignedDedupKey)({ ...event, assignedAtMs: assigned.assignedAt.getTime() })) return "TASK_EVENT_OBSOLETE";
      break;
    case "TASK_DUE_SOON":
    case "TASK_OVERDUE": {
      if (!assigned || !active || !task.dueAt) return "TASK_EVENT_OBSOLETE";
      const dueAtIso = task.dueAt.toISOString();
      if (notice.type === "TASK_DUE_SOON" ? task.dueAt <= now || key !== buildTaskDueSoonDedupKey({ ...event, dueAtIso }) : task.dueAt > now || key !== buildTaskOverdueDedupKey({ ...event, dueAtIso })) return "TASK_EVENT_OBSOLETE";
      break;
    }
    case "TASK_DEADLINE_CHANGED": {
      if (!assigned) return "TASK_EVENT_OBSOLETE";
      const dueAtIso = task.dueAt?.toISOString() ?? "REMOVED";
      const prefix = buildTaskDeadlineChangedDedupKey({ ...event, dueAtIso, changedAtMs: 0 }).slice(0, -1);
      if (!key.startsWith(prefix) || !/^\d+$/.test(key.slice(prefix.length))) return "TASK_EVENT_OBSOLETE";
      break;
    }
    case "TASK_REMINDER": {
      if (!assigned || !active || !task.dueAt || task.dueAt <= now) return "TASK_EVENT_OBSOLETE";
      const valid = ([1, 2] as const).some(stage => {
        const at = stage === 1 ? task.reminder1At : task.reminder2At;
        return at && at <= now && key === buildTaskReminderDedupKey({ ...event, stage, reminderAtIso: at.toISOString() });
      });
      if (!valid) return "TASK_EVENT_OBSOLETE";
      break;
    }
    case "TASK_COMMENT":
    case "TASK_MENTION": {
      const prefix = notice.type + ":";
      const suffix = ":" + userId;
      if (!key.startsWith(prefix) || !key.endsWith(suffix)) return "TASK_EVENT_OBSOLETE";
      const commentId = key.slice(prefix.length, -suffix.length);
      if (!commentId || (notice.type === "TASK_COMMENT" && task.followers.length === 0)) return "TASK_EVENT_OBSOLETE";
      const where: Prisma.TaskCommentWhereInput = { id: commentId, tenantId, taskId: task.id, deletedAt: null };
      if (notice.type === "TASK_MENTION") where.mentions = { some: { tenantId, userId } };
      if (!await prisma.taskComment.findFirst({ where, select: { id: true } })) return "TASK_EVENT_OBSOLETE";
      break;
    }
    default: return "TASK_EVENT_OBSOLETE";
  }
  return null;
}

/** External task previews never contain the task title, actor or comment excerpt.
 * Authorised recipients open the existing authenticated destination for details. */
export function taskEmailPreview(type: NotificationType): { title: string; body: string } {
  const title = type === "TASK_ASSIGNED" || type === "SUBTASK_ASSIGNED" ? "Neue Aufgabe"
    : type === "TASK_MENTION" ? "Du wurdest in einer Aufgabe erwähnt"
    : type === "TASK_COMMENT" ? "Neuer Aufgabenkommentar"
    : type === "TASK_DEADLINE_CHANGED" ? "Aufgabenfrist aktualisiert"
    : "Aufgabenerinnerung";
  return { title, body: "Öffne SportClubEvo, um die Benachrichtigung sicher anzusehen." };
}
