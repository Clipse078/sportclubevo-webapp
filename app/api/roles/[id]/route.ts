import { NextRequest, NextResponse } from "next/server";
import { requirePlatformApiPermission } from "@/lib/permissions/require-platform-api-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { parsePlatformRoleDetails, parsePlatformRoleRevision, updatePlatformRole } from "@/lib/roles/platform-role-metadata";
import { toRoleApiErrorResponse } from "@/lib/roles/errors";
import { auditRejectedPrivilegedAction } from "@/lib/audit/security-events";

type RouteContext = { params: Promise<{ id: string }> };

export async function PATCH(request: NextRequest, context: RouteContext) {
  const access = await requirePlatformApiPermission(PERMISSIONS.USERS_MANAGE);
  if (!access.ok) return NextResponse.json({ error: access.error }, { status: access.status });

  const { id } = await context.params;
  try {
    const body = await request.json().catch(() => null);
    const role = await updatePlatformRole({
      roleId: id, actorUserId: access.actorUserId,
      expectedUpdatedAt: parsePlatformRoleRevision(body?.expectedUpdatedAt),
      details: parsePlatformRoleDetails(body, false),
    });
    return NextResponse.json({ role });
  } catch (error) {
    const { status, body } = toRoleApiErrorResponse(error);
    if (status >= 400 && status < 500) await auditRejectedPrivilegedAction({
      actorUserId: access.actorUserId, tenantId: null, action: "PLATFORM_ROLE_UPDATE_REJECTED",
      entityType: "Role", entityId: id, reasonCode: "code" in body && typeof body.code === "string" ? body.code : "REJECTED",
    });
    return NextResponse.json(body, { status });
  }
}
