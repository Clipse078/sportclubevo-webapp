import { prisma } from "@/lib/db/prisma";
import { isOwnAccountMembershipActive, type OwnAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import {
  confirmedNativeTaskWhere, liveNativeTaskContext, nativeTaskConfirmation,
  NATIVE_ASSIGNED_TASK_CAP, ownTaskConfirmationSelect,
} from "@/lib/tasks/confirmed-assigned-task";

/** At most 30 assigned cards. Two bounded queries; never fetch task description,
 * other assignees, comments, links or a separate management feed. */
export async function readNativeAssignedTasks(scope: OwnAccountMembershipScope) {
  const initial = await liveNativeTaskContext(prisma, scope);
  if (!initial) return [];
  const candidates = await prisma.task.findMany({
    where: confirmedNativeTaskWhere(initial),
    select: { id: true }, take: NATIVE_ASSIGNED_TASK_CAP,
    orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { id: "asc" }],
  });
  if (!candidates.length) return [];
  const current = await liveNativeTaskContext(prisma, scope);
  if (!current) return [];
  const rows = await prisma.task.findMany({
    where: { ...confirmedNativeTaskWhere(current), id: { in: candidates.map(row => row.id) } },
    select: ownTaskConfirmationSelect(scope), take: NATIVE_ASSIGNED_TASK_CAP,
    orderBy: [{ dueAt: { sort: "asc", nulls: "last" } }, { id: "asc" }],
  });
  if (!(await isOwnAccountMembershipActive(prisma, scope))) return [];
  return rows.flatMap(row => { const card = nativeTaskConfirmation(scope, row); return card ? [card] : []; });
}
