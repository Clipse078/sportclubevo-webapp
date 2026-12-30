import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { buildTaskServiceContextForActor } from "@/lib/tasks/server-context";
import { followTask, unfollowTask } from "@/lib/tasks/task-follow-service";
import { inAppVisibleNotificationWhere, NotificationAccessError } from "./read-service";

/** A notification is only a shortcut to the existing task subscription.
 * Never grant access or accept a task ID supplied by the client. */
export async function setNotificationTaskFollowing(
  tenantId: string, userId: string, notificationId: string, following: boolean,
): Promise<{ taskId: string; isFollowing: boolean }> {
  const notice = await prisma.notification.findFirst({
    where: {
      id: notificationId, tenantId, recipientUserId: userId,
      ...inAppVisibleNotificationWhere(), entityType: "TASK",
      entityId: { equals: prisma.notification.fields.taskNoticeTaskId },
      taskNoticeTask: { is: { tenantId } },
    },
    select: { taskNoticeTaskId: true },
  });
  if (!notice?.taskNoticeTaskId) throw new NotificationAccessError();
  const ctx = await buildTaskServiceContextForActor(userId, tenantId, { includeReferenceCode: false });
  if (!ctx || ctx.tenantId !== tenantId || ctx.userId !== userId ||
      !ctx.permissionKeys.includes(PERMISSIONS.TASKS_VIEW)) throw new NotificationAccessError();
  // Canonical task service rechecks visibility and active membership before the write.
  const state = await (following ? followTask : unfollowTask)(ctx, notice.taskNoticeTaskId);
  return { taskId: notice.taskNoticeTaskId, isFollowing: state.isFollowing };
}
