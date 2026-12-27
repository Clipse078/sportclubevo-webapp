import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/db/prisma";
import { requirePlatformApiPermission } from "@/lib/permissions/require-platform-api-permission";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { createPlatformRole, parseNewPlatformRoleKey, parsePlatformRoleDetails } from "@/lib/roles/platform-role-metadata";
import { toRoleApiErrorResponse } from "@/lib/roles/errors";
import { auditRejectedPrivilegedAction } from "@/lib/audit/security-events";

export async function GET() {
  const access = await requirePlatformApiPermission(PERMISSIONS.USERS_MANAGE);

  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  // RPERM-05: PLATFORM-scope guard — tenant roles are managed exclusively
  // through /api/tenant/roles.
  const roles = await prisma.role.findMany({
    where: { scope: "PLATFORM", tenantId: null },
    orderBy: { name: "asc" },
    select: {
      id: true,
      key: true,
      name: true,
      description: true,
      canAccessVereinsleitung: true,
      canAttendVereinsleitungMeetings: true,
      updatedAt: true,
      _count: {
        select: {
          userRoles: { where: { tenantId: null, orgUnitId: null, scopeMode: null } },
          rolePermissions: true,
        },
      },
    },
  });

  return NextResponse.json({
    roles: roles.map((role) => ({
      id: role.id,
      key: role.key,
      name: role.name,
      description: role.description,
      canAccessVereinsleitung: role.canAccessVereinsleitung,
      canAttendVereinsleitungMeetings: role.canAttendVereinsleitungMeetings,
      updatedAt: role.updatedAt,
      userCount: role._count.userRoles,
      permissionCount: role._count.rolePermissions,
    })),
  }, { headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest) {
  const access = await requirePlatformApiPermission(PERMISSIONS.USERS_MANAGE);

  if (!access.ok) {
    return NextResponse.json({ error: access.error }, { status: access.status });
  }

  try {
    const body = await request.json().catch(() => null);
    const role = await createPlatformRole({
      actorUserId: access.actorUserId,
      key: parseNewPlatformRoleKey(body?.key),
      details: parsePlatformRoleDetails(body, true),
    });
    return NextResponse.json({ role }, { status: 201 });
  } catch (error) {
    const { status, body } = toRoleApiErrorResponse(error);
    if (status >= 400 && status < 500) await auditRejectedPrivilegedAction({
      actorUserId: access.actorUserId, tenantId: null, action: "PLATFORM_ROLE_CREATE_REJECTED",
      entityType: "Role", entityId: "new", reasonCode: "code" in body && typeof body.code === "string" ? body.code : "REJECTED",
    });
    return NextResponse.json(body, { status });
  }
}
