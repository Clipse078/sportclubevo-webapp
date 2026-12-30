import { prisma } from "@/lib/db/prisma";
import { isOwnAccountMembershipActive, type OwnAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import {
  confirmedNativeTaskWhere, liveNativeTaskContext, nativeTaskConfirmation,
  NATIVE_ASSIGNED_TASK_CAP, ownTaskConfirmationSelect,
} from "@/lib/tasks/confirmed-assigned-task";

/** At most 30 assigned cards. Two bounded task queries; never fetch task description,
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
  // Permission or organisation membership can be revoked while the projection
  // query is in flight. Recheck live authority before exposing the result.
  const final = await liveNativeTaskContext(prisma, scope);
  if (!final || !(await isOwnAccountMembershipActive(prisma, scope))) return [];
  const currentUnits = new Set(final.auth.memberOrgUnitIds);
  return rows.flatMap(row => {
    if (row.orgUnitId !== null && !currentUnits.has(row.orgUnitId)) return [];
    const card = nativeTaskConfirmation(scope, row);
    return card ? [card] : [];
  });
}
