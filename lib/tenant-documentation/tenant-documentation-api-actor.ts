import type { Session } from "next-auth";
import { auth } from "@/auth";
import { prisma } from "@/lib/db/prisma";

import type { PermissionKey } from "@/lib/permissions/permissions";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { getRequestEffectivePermissions } from "@/lib/permissions/request-effective-permissions";
import { requireApiPermission } from "@/lib/permissions/require-api-permission";
import { readPermissionBatchSources } from "@/lib/permissions/services/effective-permission-resolver";
import { hasTenantDocumentationModuleView } from "@/lib/tenant-documentation/tenant-documentation-route-permissions";
import {
  resolveTenantDocumentationActor,
  type TenantDocumentationActorContext,
} from "@/lib/tenant-documentation/authorization";

export type TenantDocumentationApiActorResult =
  | {
      ok: true;
      session: Session;
      actor: TenantDocumentationActorContext;
      tenantId: string;
      actorUserId: string;
      permissionKeys: string[];
    }
  | {
      ok: false;
      status: number;
      error: string;
      session: Session | null;
    };

export async function requireTenantDocumentationApiActor(
  permissionKey: PermissionKey = PERMISSIONS.TENANT_DOCUMENTATION_VIEW,
): Promise<TenantDocumentationApiActorResult> {
  const access = await requireApiPermission(permissionKey);

  if (!access.ok) {
    return {
      ok: false,
      status: access.status,
      error: access.error,
      session: access.session,
    };
  }

  const tenantId = access.session.user?.activeTenantId;
  const actorUserId = access.session.user?.id;

  if (!tenantId || !actorUserId) {
    return {
      ok: false,
      status: 403,
      error: "Authenticated tenant and user are required.",
      session: access.session,
    };
  }

  const effectiveUserId =
    access.session.user?.effectiveUserId ?? actorUserId;
  const effective = await getRequestEffectivePermissions(
    effectiveUserId,
    tenantId,
  );
  const permissionKeys = [...effective.platform, ...effective.tenant];

  const actor = await resolveTenantDocumentationActor({
    tenantId,
    userId: effectiveUserId,
    permissionKeys,
  });

  return {
    ok: true,
    session: access.session,
    actor,
    tenantId,
    actorUserId: effectiveUserId,
    permissionKeys,
  };
}

/**
 * Read-only tree/search navigation, consistent with existing Documentation route
 * access. A higher module capability may navigate, but never override an explicit
 * VIEW denial. Resolve fresh active, exact-tenant authority once. This is NOT
 * the mutation actor: do not use it for collaboration, publishing or grants.
 */
export async function requireTenantDocumentationReadActor(): Promise<TenantDocumentationApiActorResult> {
  const session = await auth();
  if (!session?.user) {
    return { ok: false, status: 401, error: "Unauthorized", session: null };
  }
  const tenantId = session.user.activeTenantId;
  const actorUserId = session.user.effectiveUserId ?? session.user.id;
  if (!tenantId || !session.user.id || !actorUserId) {
    return { ok: false, status: 403, error: "Forbidden", session };
  }

  const sources = await readPermissionBatchSources(prisma, tenantId, [actorUserId]);
  const effective = sources.get(actorUserId);
  if (!effective?.active || effective.denied.has(PERMISSIONS.TENANT_DOCUMENTATION_VIEW)) {
    return { ok: false, status: 403, error: "Forbidden", session };
  }
  const permissionKeys = [...effective.platform, ...effective.tenant];
  if (!hasTenantDocumentationModuleView(permissionKeys)) {
    return { ok: false, status: 403, error: "Forbidden", session };
  }
  const actor = await resolveTenantDocumentationActor({ tenantId, userId: actorUserId, permissionKeys });
  return { ok: true, session, actor, tenantId, actorUserId, permissionKeys };
}
