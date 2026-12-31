import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { resolveLiveTenantActor } from "@/lib/permissions/require-strategic-api-context";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import type { ActorContext } from "@/lib/visibility/actor-context";

export type AssignmentRecipient = { tenantId: string; personId: string; userId: string; actor: ActorContext };

/** Resolve authority before opening a mutation transaction. This avoids
 * requiring an extra connection from a small Postgres pool while a write
 * transaction holds a connection. The producer rechecks the stored person,
 * account, membership, owner and record scope inside that transaction. The
 * inbox checks current authority again before disclosing any notification. */
export async function prepareAssignmentRecipient(tenantId: string, personId: string | null, sender: string): Promise<AssignmentRecipient | null> {
  if (!personId) return null;
  const person = await prisma.person.findFirst({
    where: { tenantId, id: personId, isActive: true,
      user: { is: { isActive: true, tenantMemberships: { some: { tenantId, isActive: true, tenant: { status: "ACTIVE" } } } } },
    },
    select: { userId: true },
  });
  const userId = person?.userId;
  if (!userId || userId === sender) return null;
  const actor = await resolveAssignmentReader(tenantId, userId);
  return actor ? { tenantId, personId, userId, actor } : null;
}

/** The deep links for goals and strategies require the live board-workspace
 * gate and targets.view/manage, not only an assigned person or an old JWT. */
export async function resolveAssignmentReader(tenantId: string, userId: string): Promise<ActorContext | null> {
  const actor = await resolveLiveTenantActor(tenantId, userId);
  return actor?.tenantId === tenantId && actor.userId === userId &&
    actor.permissionKeys.some(key => key === P.TARGETS_VIEW || key === P.TARGETS_MANAGE)
    ? actor : null;
}

/** DB expression equivalent to canSeeTarget/canSeeEntity, including explicit
 * private user refs. Team and person refs are not independently authorised
 * under the current canonical guard. JSON arrays are bound by Prisma. */
export function assignmentTargetVisibilityWhere(actor: ActorContext): Prisma.TargetWhereInput {
  const restricted: Prisma.TargetWhereInput[] = [
    ...actor.roleKeys.map(key => ({ visibleRoleRefs: { array_contains: [key] } })),
    ...actor.orgUnitIds.map(id => ({ visibleOrgUnitRefs: { array_contains: [id] } })),
    ...actor.targetGroupIds.map(id => ({ visibleTargetGroupRefs: { array_contains: [id] } })),
  ];
  return {
    OR: [
      { visibilityScope: "ORGANISATION" },
      { createdByUserId: actor.userId },
      { visibilityScope: { in: ["PRIVATE", "RESTRICTED"] }, visibleUserRefs: { array_contains: [actor.userId] } },
      ...(restricted.length ? [{ visibilityScope: "RESTRICTED" as const, OR: restricted }] : []),
    ],
  };
}

/** Apply before count, pagination and read mutations. No historical notification
 * or cross-tenant relation grants authority. Rows are retained when visibility
 * is revoked or a record is deleted. Non-strategic notices remain unchanged.
 * The cheap indexed existence probe avoids the RBAC gate for recipients with
 * no matching strategic notifications (including unread-only badge requests). */
export async function readableAssignmentWhere(
  tenantId: string,
  userId: string,
  baseWhere: Prisma.NotificationWhereInput,
): Promise<Prisma.NotificationWhereInput> {
  const strategicTypes = ["TARGET_ASSIGNED", "STRATEGY_ASSIGNED"] as const;
  const other = { type: { notIn: [...strategicTypes] } };
  if (typeof baseWhere.type === "object" && baseWhere.type !== null && Array.isArray(baseWhere.type.in) && !baseWhere.type.in.some(type => type === "TARGET_ASSIGNED" || type === "STRATEGY_ASSIGNED")) return other;
  const candidate = await prisma.notification.findFirst({
    where: { AND: [baseWhere, { tenantId, recipientUserId: userId, type: { in: [...strategicTypes] } }] },
    select: { id: true },
  });
  if (!candidate) return other;
  const actor = await resolveAssignmentReader(tenantId, userId);
  if (!actor) return other;
  return {
    OR: [
      other,
      { type: "TARGET_ASSIGNED", entityType: "TARGET",
        assignmentTarget: { is: { tenantId, AND: [assignmentTargetVisibilityWhere(actor)] } } },
      { type: "STRATEGY_ASSIGNED", entityType: "STRATEGY", assignmentStrategy: { is: { tenantId } } },
    ],
  };
}
