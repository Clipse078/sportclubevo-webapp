import type { Prisma } from "@prisma/client";
import { getActiveRenderMembership } from "@/lib/permissions/active-render-membership";
import { cache } from "react";
import { prisma } from "@/lib/db/prisma";
import { isTenantClubAdmin } from "@/lib/roles/is-tenant-club-admin";
import { isUsablePlatformSuperAdmin } from "@/lib/security/platform-superadmin";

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
  if (await isUsablePlatformSuperAdmin(prisma, userId)) {
    const activeTenant = await prisma.tenant.findUnique({
      where: { id: tenantId, status: "ACTIVE" },
      select: { id: true },
    });
    return activeTenant !== null;
  }

  const membership = await getActiveRenderMembership(prisma, userId, tenantId);
  if (!membership?.tenant?.key) return false;

  const tenantKey = membership.tenant.key;

  if (await isTenantClubAdmin(userId, tenantId, tenantKey)) {
    return true;
  }

  return hasVereinsleitungAssignment(prisma, userId, tenantId);
});

/** Reuse the same role predicate for uncached checks in a mutation transaction.
 * Callers must separately verify the active account and tenant membership. */
export async function hasVereinsleitungAssignment(
  db: Pick<Prisma.TransactionClient, "userRole">,
  userId: string,
  tenantId: string,
): Promise<boolean> {
  const vlAssignment = await db.userRole.findFirst({
    where: {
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
    },
    select: { id: true },
  });

  return vlAssignment !== null;
}
