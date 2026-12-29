import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { isOwnAccountMembershipActive, type OwnAccountMembershipScope } from "@/lib/auth/active-tenant-membership";
import { readPermissionBatch } from "@/lib/permissions/services/effective-permission-resolver";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { activeRootedOrgUnitWhere } from "@/lib/org/active-unit-tree";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import { buildTaskReadWhere } from "./task-authorization";
import { ACTIONABLE_TASK_STATUSES } from "./subtask-rules";

export const NATIVE_ASSIGNED_TASK_CAP = 30;

/** The reviewed native prototype intentionally only covers individually assigned,
 * context-free root tasks. Never turn a broad management grant into a native feed.
 * Org membership here is deliberately narrower than general web visibility. */
export async function liveNativeTaskContext(db: Prisma.TransactionClient, scope: OwnAccountMembershipScope) {
  if (!(await isOwnAccountMembershipActive(db, scope))) return null;
  const { tenantId, userId } = scope;
  const permissionKeys = (await readPermissionBatch(db, tenantId, [userId])).get(userId)?.tenant ?? [];
  if (!permissionKeys.includes(PERMISSIONS.TASKS_VIEW)) return null;
  const now = new Date();
  const member = { tenantId, userId, isActive: true };
  const units = await db.orgUnitMembership.findMany({
    where: {
      tenantId, status: "ACTIVE", orgUnit: activeRootedOrgUnitWhere(tenantId),
      AND: [
        { OR: [{ userId, OR: [{ personId: null }, { person: member }] }, { userId: null, person: member }] },
        { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
        { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        { OR: [{ seasonId: null }, currentTeamSeasonWhere()] },
      ],
    }, select: { orgUnitId: true }, distinct: ["orgUnitId"], take: 101,
  });
  if (units.length > 100) throw new Error("Native task organisation scope exceeds limit");
  const memberOrgUnitIds = units.map(unit => unit.orgUnitId);
  return { tenantId, userId, permissionKeys, auth: {
    memberOrgUnitIds, permissionReadOrgUnitIds: [], permissionManageOrgUnitIds: [],
  } };
}

type Context = NonNullable<Awaited<ReturnType<typeof liveNativeTaskContext>>>;
export function confirmedNativeTaskWhere(ctx: Context, id?: string): Prisma.TaskWhereInput {
  return {
    tenantId: ctx.tenantId,
    ...(id ? { id } : {}),
    AND: [
      buildTaskReadWhere(ctx),
      {
        status: { in: [...ACTIONABLE_TASK_STATUSES] },
        assignees: { some: { tenantId: ctx.tenantId, userId: ctx.userId } },
        parentTaskId: null, primaryInitiativeId: null, contextType: null, contextId: null,
        // Pending children must be completed in the full web task workspace.
        subtasks: { none: { tenantId: ctx.tenantId, status: { in: [...ACTIONABLE_TASK_STATUSES] } } },
        OR: [
          { orgUnitId: null, visibilityScope: "ASSIGNEES_ONLY" },
          { orgUnitId: { in: ctx.auth.memberOrgUnitIds }, orgUnit: activeRootedOrgUnitWhere(ctx.tenantId) },
        ],
      },
    ],
  };
}

export const ownTaskConfirmationSelect = (scope: OwnAccountMembershipScope) => ({
  id: true, tenantId: true, title: true, status: true, dueAt: true, updatedAt: true,
  visibilityScope: true, orgUnitId: true,
  assignees: { where: { tenantId: scope.tenantId, userId: scope.userId }, select: { id: true, assignedAt: true } },
}) as const satisfies Prisma.TaskSelect;
type OwnTaskRow = Prisma.TaskGetPayload<{ select: ReturnType<typeof ownTaskConfirmationSelect> }>;

/** Assignment identity is in the version: remove-and-reassign is not the old
 * confirmation even when the task row was never updated by the assignment API. */
export function nativeTaskConfirmation(scope: OwnAccountMembershipScope, task: OwnTaskRow) {
  const own = task.assignees[0];
  if (!own || task.assignees.length !== 1 || task.tenantId !== scope.tenantId || !task.title.trim()) return null;
  const version = createHash("sha256").update(JSON.stringify([
    "own-task-v1", scope.tenantId, scope.userId, scope.membershipId, task.id,
    task.title, task.status, task.dueAt?.toISOString() ?? null, task.updatedAt.toISOString(),
    task.visibilityScope, task.orgUnitId, own.id, own.assignedAt.toISOString(),
  ])).digest("hex");
  return { id: "task:" + task.id, title: task.title, label: "Meine Aufgabe", due: task.dueAt?.toISOString(),
    version, actions: ["DONE"] };
}
