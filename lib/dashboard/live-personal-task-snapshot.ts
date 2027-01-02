/** CR083 — authoritative task-only dashboard read, independent of stale projections. */
import { createHash } from "node:crypto";
import { prisma } from "@/lib/db/prisma";
import { getRequestAuthSession } from "@/lib/auth/get-request-auth-session";
import { ownAccountMembershipScope, isOwnAccountMembershipActive } from "@/lib/auth/active-tenant-membership";
import { capacityPreview } from "@/lib/db/preview-capacity";
import { getRenderPermissionSnapshot } from "@/lib/permissions/services/render-permission-snapshot";
import { getActiveRenderMembership } from "@/lib/permissions/active-render-membership";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getMyOpenTaskSnapshot } from "@/lib/tasks/task-service";
import { taskWorkspaceHref } from "@/lib/tasks/task-navigation";
import { formatDueDateLabel } from "@/lib/tasks/management-deadline";
import { classifyLiveTaskDeadline, resolveLiveTaskDeadlineWindow } from "@/lib/tasks/live-task-deadline-window";
import { buildTaskPersonalActionId } from "@/lib/personal-actions/identity";
import type { TenantFormatConfig } from "@/lib/tenant-runtime/formatters";
import type { DashboardPersonalTasksSnapshot } from "./personal-attention/types";
import { DASHBOARD_PERSONAL_TASK_PREVIEW_LIMIT } from "./personal-attention/constants";

/** Kept separate from stored legacy dashboard projections. Null is not a zero count. */
export type LiveDashboardPersonalTaskSnapshot = DashboardPersonalTasksSnapshot & {
  revision?: string;
  urgency: { overdueCount: number; dueTodayCount: number; assignedTodayCount?: number } | null;
};

type SnapshotInput = {
  tenantId: string;
  userId: string;
  fmtCfg: TenantFormatConfig;
  now?: Date;
};
async function facts(input:SnapshotInput, revisionOnly = false) {
  const { tenantId, userId } = input;
  const unavailable = null;
  // Do not infer task access from the broader participation inbox capability,
  // an actor's cached projection or another account's permission keys.
  const session = await getRequestAuthSession();
  const scope = session?.user ? ownAccountMembershipScope(session.user) : null;
  if (!scope || scope.userId !== userId || scope.tenantId !== tenantId) return unavailable;
  // The ordinary full dashboard render already resolves the exact live
  // membership together with its effective permissions. Reuse that same
  // request-local projection rather than issue a second membership query.
  // Revision polling and the isolated capacity path keep their own lookup;
  // all paths still recheck the exact receiving membership after reading.
  const membershipId = revisionOnly || capacityPreview()
    ? (await getActiveRenderMembership(prisma, userId, tenantId))?.id
    : (await getRenderPermissionSnapshot(prisma, userId, tenantId)).membershipId;
  if (membershipId !== scope.membershipId) return unavailable;
  const effective = await getRequestEffectivePermissions(userId, tenantId);
  const permissionKeys = [...effective.platform, ...effective.tenant];
  if (!permissionKeys.includes(PERMISSIONS.TASKS_VIEW)) return unavailable;

  const now = input.now ?? new Date();
  const locale = input.fmtCfg.locale ?? "de-CH";
  const timeZone = input.fmtCfg.timezone ?? "Europe/Zurich";
  const deadlineWindow = resolveLiveTaskDeadlineWindow(now, timeZone);
  const actor = { tenantId, userId, permissionKeys };
  const { count, overdueCount, dueTodayCount, assignedTodayCount, tasks, revisionKeys } = revisionOnly
    ? await getMyOpenTaskSnapshot(actor, DASHBOARD_PERSONAL_TASK_PREVIEW_LIMIT, deadlineWindow, true)
    : await getMyOpenTaskSnapshot(actor, DASHBOARD_PERSONAL_TASK_PREVIEW_LIMIT, deadlineWindow);
  if (!(await isOwnAccountMembershipActive(prisma, scope))) return unavailable;

  const revision = createHash("sha256").update(JSON.stringify([
    locale,timeZone,deadlineWindow.todayStart,count,overdueCount,dueTodayCount,assignedTodayCount,
    revisionKeys ?? tasks.map(t=>[t.id,t.title,t.status,t.priority,t.dueAt,t.assignedAt,t.parentTask?.title]),
  ])).digest("hex");
  return {revision,count,overdueCount,dueTodayCount,assignedTodayCount,tasks,deadlineWindow,locale,timeZone};
}

export async function liveTaskRevision(input:SnapshotInput) {
  return (await facts(input, true))?.revision ?? null;
}

export async function loadLivePersonalTaskSnapshot(input:SnapshotInput):Promise<LiveDashboardPersonalTaskSnapshot> {
  const current=await facts(input);
  if (!current) return { authorized:false, count:null, preview:[], urgency:null };
  const {revision,count,overdueCount,dueTodayCount,assignedTodayCount,tasks,deadlineWindow,locale,timeZone}=current;
  return {
    revision,
    authorized: true,
    count,
    urgency: { overdueCount, dueTodayCount, assignedTodayCount },
    preview: tasks.map((task) => {
      return {
        id: buildTaskPersonalActionId(task.id),
        title: task.title,
        subtitle: task.parentTask?.title ?? null,
        metaLine: null,
        href: taskWorkspaceHref(task.id),
        sourceLabel: "Aufgabe",
        assignedToday: !!task.assignedAt && new Date(task.assignedAt) >= deadlineWindow.todayStart &&
          new Date(task.assignedAt) < deadlineWindow.tomorrowStart,
        ...(task.priority === "HIGH" || task.priority === "URGENT" ? { priority: task.priority } : {}),
        workflowStatus: task.status === "IN_PROGRESS" ? "IN_PROGRESS" : "OPEN",
        deadline: {
          kind: classifyLiveTaskDeadline(task.dueAt, deadlineWindow),
          dateLabel: task.dueAt ? formatDueDateLabel(new Date(task.dueAt), locale, timeZone) : null,
        },
      };
    }),
  };
}
