/** CR083 — authoritative task-only dashboard read, independent of stale projections. */
import { prisma } from "@/lib/db/prisma";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { ownAccountMembershipScope, isOwnAccountMembershipActive } from "@/lib/auth/active-tenant-membership";
import { getActiveRenderMembership } from "@/lib/permissions/active-render-membership";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getMyOpenTaskSnapshot } from "@/lib/tasks/task-service";
import { taskWorkspaceHref } from "@/lib/tasks/task-navigation";
import { formatDueDateLabel, presentTaskDeadline } from "@/lib/tasks/management-deadline";
import { buildTaskPersonalActionId } from "@/lib/personal-actions/identity";
import type { TenantFormatConfig } from "@/lib/tenant-runtime/formatters";
import type { DashboardPersonalTasksSnapshot } from "./personal-attention/types";
import { DASHBOARD_PERSONAL_TASK_PREVIEW_LIMIT } from "./personal-attention/constants";

export async function loadLivePersonalTaskSnapshot(input: {
  tenantId: string;
  userId: string;
  fmtCfg: TenantFormatConfig;
  now?: Date;
}): Promise<DashboardPersonalTasksSnapshot> {
  const { tenantId, userId } = input;
  const unavailable = { authorized: false, count: null, preview: [] };
  // Do not infer task access from the broader participation inbox capability,
  // an actor's cached projection or another account's permission keys.
  const session = await getRequestAuthSession();
  const scope = session?.user ? ownAccountMembershipScope(session.user) : null;
  if (!scope || scope.userId !== userId || scope.tenantId !== tenantId) return unavailable;
  const membership = await getActiveRenderMembership(prisma, userId, tenantId);
  if (membership?.id !== scope.membershipId) return unavailable;
  const effective = await getRequestEffectivePermissions(userId, tenantId);
  const permissionKeys = [...effective.platform, ...effective.tenant];
  if (!permissionKeys.includes(PERMISSIONS.TASKS_VIEW)) return unavailable;

  const { count, tasks } = await getMyOpenTaskSnapshot(
    { tenantId, userId, permissionKeys }, DASHBOARD_PERSONAL_TASK_PREVIEW_LIMIT,
  );
  if (!(await isOwnAccountMembershipActive(prisma, scope))) return unavailable;
  const now = input.now ?? new Date();
  const locale = input.fmtCfg.locale ?? "de-CH";
  const timeZone = input.fmtCfg.timezone ?? "Europe/Zurich";

  return {
    authorized: true,
    count,
    preview: tasks.map((task) => {
      const deadline = presentTaskDeadline({
        dueAt: task.dueAt, status: task.status, now, locale, timeZone,
      });
      return {
        id: buildTaskPersonalActionId(task.id),
        title: task.title,
        subtitle: task.parentTask?.title ?? null,
        metaLine: null,
        href: taskWorkspaceHref(task.id),
        sourceLabel: "Aufgabe",
        workflowStatus: task.status === "IN_PROGRESS" ? "IN_PROGRESS" : "OPEN",
        deadline: {
          kind: deadline.kind,
          dateLabel: task.dueAt ? formatDueDateLabel(new Date(task.dueAt), locale, timeZone) : null,
        },
      };
    }),
  };
}
