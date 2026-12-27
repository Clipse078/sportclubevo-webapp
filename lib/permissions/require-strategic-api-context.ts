import { NextResponse } from "next/server";
import { auth } from "@/auth";
import { requireApiTenantPermissionContext } from "@/lib/permissions/require-api-tenant-context";
import type { PermissionKey } from "@/lib/permissions/permissions";
import { getActorContext } from "@/lib/visibility/get-actor-context";
import type { ActorContext } from "@/lib/visibility/actor-context";
import { prisma } from "@/lib/db/prisma";
import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
import { userHasVereinsleitungWorkspaceAccess } from "@/lib/permissions/vereinsleitung-workspace-access";
import { isUsablePlatformSuperAdmin } from "@/lib/security/platform-superadmin";

export type StrategicApiContext = {
  tenantId: string;
  actorUserId: string;
  actor: ActorContext;
};

export type StrategicApiContextResult =
  | { ok: true; context: StrategicApiContext }
  | { ok: false; response: NextResponse };

/** A hydrated visibility actor can have been memoized earlier in the request.
 * Keep only authority present in both that actor and the fresh database gate;
 * never synthesize an additional grant or carry a foreign actor forward. */
function reconcileStrategicActor(
  actor: ActorContext,
  tenantId: string,
  actorUserId: string,
  roleKeys: readonly string[],
  permissionKeys: readonly string[],
): ActorContext | null {
  if (actor.userId !== actorUserId || actor.tenantId !== tenantId) return null;
  const permissions = new Set(permissionKeys);
  const roles = new Set(roleKeys);
  return {
    ...actor,
    permissionKeys: actor.permissionKeys.filter(key => permissions.has(key)),
    roleKeys: actor.roleKeys.filter(key => roles.has(key)),
  };
}

async function activeStrategicTenant(tenantId: string): Promise<boolean> {
  return Boolean(await prisma.tenant.findUnique({
    where: { id: tenantId, status: "ACTIVE" },
    select: { id: true },
  }));
}

export async function resolveLiveTenantActor(
  tenantId: string,
  actorUserId: string,
): Promise<ActorContext | null> {
  const [membership, isSuperAdmin, hasVereinsleitungAccess] = await Promise.all([
    prisma.tenantMembership.findFirst({
      where: {
        tenantId,
        userId: actorUserId,
        isActive: true,
        user: { isActive: true },
        tenant: { status: "ACTIVE" },
      },
      select: { id: true },
    }),
    isUsablePlatformSuperAdmin(prisma, actorUserId),
    userHasVereinsleitungWorkspaceAccess(actorUserId, tenantId),
  ]);

  if (!hasVereinsleitungAccess) return null;
  if (!membership && (!isSuperAdmin || !await activeStrategicTenant(tenantId))) return null;

  const [effective, assignments] = await Promise.all([
    createEffectivePermissionResolver(prisma).getEffectivePermissions({
      userId: actorUserId,
      tenantId,
    }),
    prisma.userRole.findMany({
      where: {
        userId: actorUserId,
        tenantId,
        orgUnitId: null,
        scopeMode: null,
        role: { scope: "TENANT", tenantId, isArchived: false, isTemplate: false },
      },
      select: { role: { select: { key: true } } },
    }),
  ]);

  const roleKeys = assignments.map((assignment) => assignment.role.key);
  const permissionKeys = [...effective.platform, ...effective.tenant];
  const actor = await getActorContext({ id: actorUserId, roleKeys, permissionKeys }, tenantId);
  return reconcileStrategicActor(actor, tenantId, actorUserId, roleKeys, permissionKeys);
}

async function resolveStrategicActorForSuperAdmin(
  tenantId: string,
  actorUserId: string,
): Promise<ActorContext | null> {
  const [effective, platformAssignments, tenantAssignments] = await Promise.all([
    createEffectivePermissionResolver(prisma).getEffectivePermissions({
      userId: actorUserId,
      tenantId,
    }),
    prisma.userRole.findMany({
      where: {
        userId: actorUserId,
        tenantId: null,
        orgUnitId: null,
        scopeMode: null,
        role: { scope: "PLATFORM", tenantId: null, isArchived: false, isTemplate: false },
      },
      select: { role: { select: { key: true } } },
    }),
    prisma.userRole.findMany({
      where: {
        userId: actorUserId,
        tenantId,
        orgUnitId: null,
        scopeMode: null,
        role: { scope: "TENANT", tenantId, isArchived: false, isTemplate: false },
      },
      select: { role: { select: { key: true } } },
    }),
  ]);

  const roleKeys = [
    ...platformAssignments.map((assignment) => assignment.role.key),
    ...tenantAssignments.map((assignment) => assignment.role.key),
  ];
  const permissionKeys = [...effective.platform, ...effective.tenant];
  const actor = await getActorContext({ id: actorUserId, roleKeys, permissionKeys }, tenantId);
  return reconcileStrategicActor(actor, tenantId, actorUserId, roleKeys, permissionKeys);
}

export async function requireStrategicApiContext(
  permissions: readonly PermissionKey[],
  mode?: "live-meeting-list",
): Promise<StrategicApiContextResult> {
  const session = await auth();
  if (!session?.user) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
    };
  }

  const tenantId = session.user.activeTenantId;
  const actorUserId = session.user.effectiveUserId ?? session.user.id;
  if (!tenantId || !actorUserId) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  }

  const hasVereinsleitungAccess = await userHasVereinsleitungWorkspaceAccess(
    actorUserId,
    tenantId,
  );
  if (!hasVereinsleitungAccess) {
    return {
      ok: false,
      response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
    };
  }

  const isSuperAdmin = await isUsablePlatformSuperAdmin(prisma, actorUserId);

  if (isSuperAdmin) {
    // The platform role opens the workspace, not every feature. Its actor must
    // still match the active tenant, retain a requested effective right, and
    // remain an active platform administrator at the final authority check.
    const actor = await resolveStrategicActorForSuperAdmin(tenantId, actorUserId);
    if (!actor || !permissions.some(key => actor.permissionKeys.includes(key)) ||
        !await isUsablePlatformSuperAdmin(prisma, actorUserId) ||
        !await activeStrategicTenant(tenantId)) {
      return {
        ok: false,
        response: NextResponse.json({ error: "Forbidden" }, { status: 403 }),
      };
    }
    return { ok: true, context: { tenantId, actorUserId, actor } };
  }

  // The list already needs this live actor for row visibility. It checks
  // active membership, tenant, account, roles and overrides. A missing
  // membership or failed lookup produces no permissions. Never seed from JWT.
  if (mode === "live-meeting-list") {
    const actor = await getActorContext(
      { id: actorUserId, roleKeys: [], permissionKeys: [] },
      tenantId,
    );
    if (actor.userId !== actorUserId || actor.tenantId !== tenantId ||
        !permissions.some(key => actor.permissionKeys.includes(key))) {
      return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
    }
    return { ok: true, context: { tenantId, actorUserId, actor } };
  }

  const access = await requireApiTenantPermissionContext(permissions);
  if (!access.ok) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: access.error },
        { status: access.status },
      ),
    };
  }

  if (access.context.tenantId !== tenantId || access.context.actorUserId !== actorUserId) {
    return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }
  const { roleKeys, permissionKeys } = access.context;

  const hydrated = await getActorContext(
    { id: actorUserId, roleKeys, permissionKeys },
    tenantId,
  );
  // A cache hit must not reintroduce a role or unrelated manage permission
  // which the fresh tenant gate has already seen revoked.
  const actor = reconcileStrategicActor(hydrated, tenantId, actorUserId, roleKeys, permissionKeys);
  if (!actor || !permissions.some(key => actor.permissionKeys.includes(key))) {
    return { ok: false, response: NextResponse.json({ error: "Forbidden" }, { status: 403 }) };
  }

  return { ok: true, context: { tenantId, actorUserId, actor } };
}
