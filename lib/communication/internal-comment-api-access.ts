/**
 * COMM sponsor slice — target-scoped API access for internal comment threads.
 */

import type { CommunicationTargetType } from "@prisma/client";
import { canUserAccessPersonInternalComments, requirePersonInternalCommentTarget } from "@/lib/communication/person-internal-comment-access";
import { CommunicationServiceError } from "@/lib/communication/errors";
import { auth } from "@/auth";
import { PERMISSIONS, type PermissionKey } from "@/lib/permissions/permissions";
import { requireApiAnyPermission } from "@/lib/permissions/require-api-any-permission";
import { resolveSponsorAudienceAuthorization } from "@/lib/sponsoring/sponsor-authorization";

export type InternalCommentAccessMode = "view" | "write";

const REGISTRATION_VIEW_PERMISSIONS: PermissionKey[] = [
  PERMISSIONS.REGISTRATIONS_VIEW,
  PERMISSIONS.REGISTRATIONS_EDIT,
];

const REGISTRATION_WRITE_PERMISSIONS: PermissionKey[] = [PERMISSIONS.REGISTRATIONS_EDIT];

function registrationPermissions(mode: InternalCommentAccessMode): PermissionKey[] {
  return mode === "view" ? REGISTRATION_VIEW_PERMISSIONS : REGISTRATION_WRITE_PERMISSIONS;
}

export async function requireInternalCommentAccessForTarget(
  input: {
    tenantId: string;
    tenantKey: string;
    targetType: CommunicationTargetType;
    targetId?: string;
    mode: InternalCommentAccessMode;
  },
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (input.targetType === "PERSON") {
    const session = await auth();
    const userId = session?.user?.effectiveUserId ?? session?.user?.id;
    if (!userId) return { ok: false, status: 401, error: "Nicht authentifiziert." };
    if (!input.targetId || !(await canUserAccessPersonInternalComments(input.tenantId, userId))) {
      return { ok: false, status: 403, error: "Forbidden" };
    }
    try { await requirePersonInternalCommentTarget(input.tenantId, input.targetId); }
    catch (error) {
      if (error instanceof CommunicationServiceError && error.code === "TARGET_NOT_FOUND") return { ok: false, status: 404, error: error.message };
      throw error;
    }
    return { ok: true };
  }
  if (input.targetType === "SPONSOR_ORGANISATION") {
    const session = await auth();
    const userId = session?.user?.effectiveUserId ?? session?.user?.id;
    if (!userId) {
      return { ok: false, status: 401, error: "Nicht authentifiziert." };
    }

    const authorization = await resolveSponsorAudienceAuthorization({
      tenantId: input.tenantId,
      tenantKey: input.tenantKey,
      userId,
    });

    if (input.mode === "view" && !authorization.canViewSponsorData) {
      return { ok: false, status: 403, error: "Forbidden" };
    }
    if (input.mode === "write" && !authorization.canManageSponsorData) {
      return { ok: false, status: 403, error: "Forbidden" };
    }

    return { ok: true };
  }

  const access = await requireApiAnyPermission(
    registrationPermissions(input.mode),
    input.tenantId,
  );
  if (!access.ok) {
    return { ok: false, status: access.status, error: access.error };
  }
  return { ok: true };
}

export async function requireInternalCommentAccessForThread(
  input: {
    tenantId: string;
    tenantKey: string;
    targetType: CommunicationTargetType;
    targetId?: string;
    mode: InternalCommentAccessMode;
  },
): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  return requireInternalCommentAccessForTarget(input);
}