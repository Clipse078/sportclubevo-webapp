"use server";

import { auth } from "@/auth";
import { prisma } from "@/lib/db/prisma";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { requireStrategicApiContext } from "@/lib/permissions/require-strategic-api-context";
import { requireTargetAccess } from "@/lib/visibility/visibility-guards";
import { listClubStrategies } from "@/lib/club-development/club-strategy-service";
import { buildTaskServiceContextForActor } from "@/lib/tasks/server-context";
import { loadTaskWorkspace } from "@/lib/tasks/workspace-service";
import { z } from "zod";
import { loadOrgUnitIds, loadTargetGroupIds } from "@/lib/org/queries";
import { canManageArchivedTask } from "@/lib/tasks/task-authorization";
import { canSeeTarget } from "@/lib/visibility/can-see-target";
import type { ActorContext } from "@/lib/visibility/actor-context";
import type { Prisma } from "@prisma/client";
import { ownAccountActiveMembershipWhere } from "@/lib/auth/active-tenant-membership";
import { readFreshRecordSources, readPermissionBatch } from "@/lib/permissions/services/effective-permission-resolver";
import { hasVereinsleitungAssignment } from "@/lib/permissions/vereinsleitung-workspace-access";
import { isUsablePlatformSuperAdmin } from "@/lib/security/platform-superadmin";

// The earlier page and record guards may be cached. Resolve authority again
// in the serializable transaction which creates the lifecycle event.
async function stillAllowed(
  tx: Prisma.TransactionClient,
  tenantId: string,
  userId: string,
  membershipId: string | null,
  permission: string,
): Promise<boolean> {
  if (!membershipId) {
    // A platform-only administrator still needs the actual platform permission.
    if (!await isUsablePlatformSuperAdmin(tx, userId)) return false;
    if (!await tx.tenant.findFirst({ where: { id: tenantId, status: "ACTIVE" }, select: { id: true } })) return false;
    const rights = (await readPermissionBatch(tx, tenantId, [userId])).get(userId);
    return rights?.platform.includes(permission) === true;
  }
  const member = await tx.tenantMembership.findFirst({
    where: ownAccountActiveMembershipWhere({ tenantId, userId, membershipId }),
    select: { tenant: { select: { key: true } } },
  });
  if (!member) return false;
  const rights = await readFreshRecordSources(tx, { tenantId, userId, tenantKey: member.tenant.key });
  if (!rights || rights.denied.has(permission) ||
      !(rights.tenant.includes(permission) || rights.platform.includes(permission))) return false;
  return rights.legacyDomainAdmin || await hasVereinsleitungAssignment(tx, userId, tenantId);
}

async function stillVisibleGoal(tx: Prisma.TransactionClient, actor: ActorContext, tenantId: string, id: string) {
  const goal = await tx.target.findFirst({
    where: { id, tenantId, status: "COMPLETED" },
    select: {
      visibilityScope: true, createdByUserId: true, visibleUserRefs: true, visibleRoleRefs: true,
      visibleOrgUnitRefs: true, visibleTargetGroupRefs: true, visibleTeamRefs: true, visiblePersonRefs: true,
    },
  });
  if (!goal) return false;
  const { userId } = actor;
  const direct = { ...actor, roleKeys: [], orgUnitIds: [], targetGroupIds: [] };
  if (canSeeTarget(goal, direct)) return true;
  if (goal.visibilityScope !== "RESTRICTED") return false;

  // Re-resolve only the relevant scopes. A render-cached association must not
  // survive its removal between the initial visibility check and the write.
  const roles = Array.isArray(goal.visibleRoleRefs) ? await tx.userRole.findMany({
    where: {
      userId, tenantId, orgUnitId: null, scopeMode: null,
      role: { tenantId, scope: "TENANT", isArchived: false, isTemplate: false },
    },
    select: { role: { select: { key: true } } },
  }) : [];
  const orgUnitIds = Array.isArray(goal.visibleOrgUnitRefs)
    ? await loadOrgUnitIds(userId, tenantId, undefined, tx) : [];
  const targetGroupIds = Array.isArray(goal.visibleTargetGroupRefs)
    ? await loadTargetGroupIds(userId, tenantId, undefined, tx) : [];
  return canSeeTarget(goal, {
    ...actor,
    roleKeys: roles.map(r => r.role.key).filter(key => actor.roleKeys.includes(key)),
    orgUnitIds: orgUnitIds.filter(key => actor.orgUnitIds.includes(key)),
    targetGroupIds: targetGroupIds.filter(key => actor.targetGroupIds.includes(key)),
  });
}

export async function reopen(input: unknown): Promise<boolean> {
  const parsed = z.object({
    kind: z.enum(["ClubStrategy","Target","Task"]),
    id: z.string().min(1).max(128),
    reason: z.string().trim().min(1).max(500),
  }).strict().safeParse(input);
  if (!parsed.success) return false;
  const { kind, id, reason } = parsed.data;
  const session = await auth();
  const user = session?.user;
  if (!user?.id || user.isImpersonating || (user.actorUserId && user.actorUserId !== user.id) ||
      (user.effectiveUserId && user.effectiveUserId !== user.id)) return false;
  const { activeMembershipId, activeTenantId, id: accountId } = user;
  const permission = kind === "Task" ? P.TASKS_MANAGE : P.TARGETS_MANAGE;
  const access = await requireStrategicApiContext([permission]);
  if (!access.ok) return false;
  const { actor, tenantId, actorUserId } = access.context;
  if (!actor.permissionKeys.includes(permission) || actor.tenantId !== tenantId ||
      activeTenantId !== tenantId || actorUserId !== accountId || actor.userId !== actorUserId) return false;

  try {
    if (kind === "Target") {
      if (!(await requireTargetAccess({actor,id,access:"write"})).ok) return false;
    } else if (kind === "ClubStrategy") {
      if (!(await listClubStrategies(actor,{skipDelivery:true})).some(s=>s.id===id)) return false;
    } else {
      const ctx = await buildTaskServiceContextForActor(actorUserId, tenantId);
      if (!ctx || !(await loadTaskWorkspace(ctx,id,"de-CH","Europe/Zurich")).mayReopen) return false;
    }

    return await prisma.$transaction(async tx => {
      if (!await stillAllowed(tx, tenantId, actorUserId, activeMembershipId, permission)) return false;
      if (kind === "Target" && !await stillVisibleGoal(tx, actor, tenantId, id)) return false;
      if (kind === "Task" && !await canManageArchivedTask(tx, {
        tenantId, userId: actorUserId, permissionKeys: [permission],
      }, id)) return false;
      await tx.$queryRaw`SELECT set_config('sce.actor',${actorUserId},true) AS actor,
        set_config('sce.reopen',${kind+":"+id},true) AS item, set_config('sce.reason',${reason},true) AS reason`;
      const result = kind === "Task"
        ? await tx.task.updateMany({where:{tenantId,id,contextType:"TARGET",status:"DONE"},data:{status:"OPEN",completedAt:null}})
        : kind === "Target"
        ? await tx.target.updateMany({where:{tenantId,id,status:"COMPLETED"},data:{status:"ACTIVE"}})
        : await tx.clubStrategy.updateMany({where:{tenantId,id,lifecycle:"Abgeschlossen"},data:{lifecycle:"Aktiv"}});
      if (result.count !== 1) return false;
      await tx.$executeRaw`SET CONSTRAINTS sce_dev_journal IMMEDIATE`;
      const events = await tx.$queryRaw<{id:string}[]>`SELECT id FROM "AuditLog" WHERE "tenantId"=${tenantId}
        AND "entityId"=${id} AND "entityType"=${kind} AND "actorUserId"=${actorUserId}
        AND "moduleKey"='development.lifecycle' AND action='REOPENED' AND xmin=pg_current_xact_id()::xid`;
      if (events.length !== 1) throw new Error("Verlauf fehlt");
      return true;
    }, {isolationLevel:"Serializable"});
  } catch { return false; }
}
