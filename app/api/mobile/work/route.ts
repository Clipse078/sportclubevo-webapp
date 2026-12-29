import { auth } from "@/auth";
import { isOwnAccountMembershipActive, ownAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { readNativeMemberSchedule } from "@/lib/mobile/native-member-schedule";
import { readNativeAssignedTasks } from "@/lib/mobile/native-assigned-tasks";
import { completeConfirmedAssignedTask } from "@/lib/tasks/task-service";
import { TaskForbiddenError, TaskStatusConflictError } from "@/lib/tasks/errors";
import { prisma } from "@/lib/db/prisma";
import { nativeWorkReadEnabled, nativeOwnReplyEnabled, nativeAssignedTaskEnabled } from "@/lib/mobile/native-work-runtime";
import { mobileReadRequestError, mobileReadResponse } from "@/lib/mobile/native-read-response";

import { readNativeWorkCommand } from "@/lib/mobile/native-own-reply-command";
import { saveConfirmedOwnParticipation } from "@/lib/participation/participation-service";
import { OwnReplyConflictError } from "@/lib/participation/confirmed-own-response";
import { ParticipationUnauthorizedError, ParticipationValidationError, ParticipationTenantMismatchError } from "@/lib/participation/errors";
import { AttendanceEventNotFoundError, AttendanceTenantMismatchError, AttendanceValidationError } from "@/lib/attendance/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Gated native work foundation; no activation until full native acceptance. */
export async function GET(request: Request) {
  if (!nativeWorkReadEnabled()) return mobileReadResponse({ error: "NOT_AVAILABLE" }, 404);
  const invalid = mobileReadRequestError(request);
  if (invalid) return invalid;
  try {
    const user = (await auth())?.user;
    if (!user?.id) return mobileReadResponse({ error: "UNAUTHENTICATED" }, 401);
    const scope = ownAccountMembershipScope(user);
    if (!scope) return mobileReadResponse({ error: "FORBIDDEN" }, 403);
    if (!nativeAssignedTaskEnabled()) {
      const result = await readNativeMemberSchedule(scope);
      return result ? mobileReadResponse(result) : mobileReadResponse({ error: "FORBIDDEN" }, 403);
    }
    const [result, tasks] = await Promise.all([readNativeMemberSchedule(scope), readNativeAssignedTasks(scope)]);
    if (!result || !(await isOwnAccountMembershipActive(prisma, scope))) return mobileReadResponse({ error: "FORBIDDEN" }, 403);
    return mobileReadResponse({ ...result, items: [...result.items, ...tasks] });
  } catch {
    return mobileReadResponse({ error: "NOT_AVAILABLE" }, 503);
  }
}

/** Independently enabled own-player replies and own assigned task completion.
 * No proxy, coach, comment or move authority. */
export async function POST(request: Request) {
  if (!nativeOwnReplyEnabled() && !nativeAssignedTaskEnabled()) return mobileReadResponse({ error: "NOT_AVAILABLE" }, 404);
  try {
    const user = (await auth())?.user;
    if (!user?.id) return mobileReadResponse({ error: "UNAUTHENTICATED" }, 401);
    const scope = ownAccountMembershipScope(user);
    if (!scope) return mobileReadResponse({ error: "FORBIDDEN" }, 403);
    const command = await readNativeWorkCommand(request);
    if (command instanceof Response) return command;
    if (command.tenantId !== scope.tenantId || command.userId !== scope.userId ||
        command.membership !== scope.membershipId) return mobileReadResponse({ error: "FORBIDDEN" }, 403);
    if (command.kind === "task") {
      if (!nativeAssignedTaskEnabled()) return mobileReadResponse({ error: "NOT_AVAILABLE" }, 404);
      await completeConfirmedAssignedTask(scope, command.taskId, command.version);
    } else {
      if (!nativeOwnReplyEnabled()) return mobileReadResponse({ error: "NOT_AVAILABLE" }, 404);
      await saveConfirmedOwnParticipation(scope, command);
    }
    return mobileReadResponse({ ok: true, tenantId: scope.tenantId, userId: scope.userId, membership: scope.membershipId });
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? error.code : "";
    if (error instanceof OwnReplyConflictError || error instanceof TaskStatusConflictError || ["P2002", "P2025", "P2034"].includes(String(code))) {
      return mobileReadResponse({ error: "STALE_CONFIRMATION" }, 409);
    }
    if (error instanceof TaskForbiddenError || error instanceof ParticipationUnauthorizedError || error instanceof ParticipationValidationError ||
        error instanceof ParticipationTenantMismatchError || error instanceof AttendanceEventNotFoundError ||
        error instanceof AttendanceTenantMismatchError || error instanceof AttendanceValidationError) {
      return mobileReadResponse({ error: "FORBIDDEN" }, 403);
    }
    return mobileReadResponse({ error: "NOT_AVAILABLE" }, 503);
  }
}
