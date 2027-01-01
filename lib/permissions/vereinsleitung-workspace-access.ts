import type { Prisma } from "@prisma/client";
import { getActiveRenderMembership } from "@/lib/permissions/active-render-membership";
import { cache } from "react";
import { prisma } from "@/lib/db/prisma";
import { tenantAdminAssignment } from "@/lib/roles/tenant-admin-recovery";
import { isUsablePlatformSuperAdmin } from "@/lib/security/platform-superadmin";
import { hasRenderPlatformSuperAdminRole } from "@/lib/permissions/services/effective-permission-resolver";
import { capacityPreview } from "@/lib/db/preview-capacity";

/**
 * SCE-CD-01R2 — Vereinsleitung workspace access policy.
 *
 * Granted when the user is any of:
 *   1. SCE platform Superadmin (`super_admin` assignment) — any active tenant context.
 *   2. Materialized tenant Club Admin for `tenantId` — own club only.
 *   3. Holder of a role with `canAccessVereinsleitung` in that tenant — own club only.
 *
 * All other users are denied. Queries remain tenant-scoped via `tenantId`.
 */
export const userHasVereinsleitungWorkspaceAccess = cache(async function userHasVereinsleitungWorkspaceAccess(
  userId: string,
  tenantId: string,
): Promise<boolean> {
  if (!userId || !tenantId) return false;
  if (await isUsablePlatformSuperAdmin(prisma, userId)) return activeTenantForPlatform(tenantId);
  return membershipWorkspaceAccess(userId, tenantId);
});

const activeTenantForPlatform = cache(async (tenantId: string): Promise<boolean> => {
  const activeTenant = await prisma.tenant.findUnique({
    where: { id: tenantId, status: "ACTIVE" },
    select: { id: true },
  });
  return activeTenant !== null;
});

const membershipWorkspaceAccess = cache(async (userId: string, tenantId: string): Promise<boolean> => {
  const membership = await getActiveRenderMembership(prisma, userId, tenantId);
  if (!membership?.tenant?.key) return false;

  const tenantKey = membership.tenant.key;

  // Both alternatives are live, tenant-scoped assignment predicates. Use one
  // indexed existence read instead of a count followed by a second lookup.
  // The admin branch retains its exact materialized role and active
  // membership/tenant conditions; the VL branch retains the canonical flag.
  const assignmentAlternatives: Prisma.UserRoleWhereInput[] = [
    vereinsleitungAssignmentWhere(userId, tenantId),
  ];
  if (tenantKey.trim()) assignmentAlternatives.push({
    userId,
    ...tenantAdminAssignment(tenantId, tenantKey),
    tenant: { key: tenantKey, status: "ACTIVE" },
    user: { isActive: true, tenantMemberships: { some: { tenantId, isActive: true } } },
  });
  const assignment = await prisma.userRole.findFirst({
    where: { OR: assignmentAlternatives },
    select: { id: true },
  });
  return assignment !== null;
});

/** Only for the authenticated shell's navigation projection. The canonical
 * workspace route/API authority above and transaction predicate below retain
 * their existing live checks. The effective permission resolver already loads
 * the exact platform role, so it need not be queried again on this render.
 * Start the unchanged regular workspace check while that role read resolves.
 */
export const userHasVereinsleitungNavigationAccess = cache(async (
  userId: string, tenantId: string,
): Promise<boolean> => {
  if (!userId || !tenantId) return false;
  // The optional preview batch reader does not use the render role-row cache.
  if (capacityPreview()) return userHasVereinsleitungWorkspaceAccess(userId, tenantId);
  const [superAdmin, regular] = await Promise.all([
    hasRenderPlatformSuperAdminRole(prisma, userId, tenantId),
    membershipWorkspaceAccess(userId, tenantId),
  ]);
  return superAdmin ? activeTenantForPlatform(tenantId) : regular;
});

/** Keep the same role predicate for a combined read and mutation transaction. */
function vereinsleitungAssignmentWhere(userId: string, tenantId: string): Prisma.UserRoleWhereInput {
  return {
    userId,
    orgUnitId: null,
    scopeMode: null,
    user: { isActive: true },
    role: {
      isTemplate: false,
      isArchived: false,
      canAccessVereinsleitung: true,
    },
    OR: [
      {
        tenantId: null,
        role: {
          scope: "PLATFORM",
          tenantId: null,
        },
      },
      {
        tenantId,
        role: {
          scope: "TENANT",
          tenantId,
        },
      },
    ],
  };
}

/** Reuse the same role predicate for uncached checks in a mutation transaction.
 * Callers must separately verify the active account and tenant membership. */
export async function hasVereinsleitungAssignment(
  db: Pick<Prisma.TransactionClient, "userRole">,
  userId: string,
  tenantId: string,
): Promise<boolean> {
  const vlAssignment = await db.userRole.findFirst({
    where: vereinsleitungAssignmentWhere(userId, tenantId),
    select: { id: true },
  });
  return vlAssignment !== null;
}
