/**
 * Canonical tenant Club Admin membership (RPERM materialized role + active membership).
 */

import { prisma } from "@/lib/db/prisma";
import { tenantAdminAssignment } from "@/lib/roles/tenant-admin-recovery";

export async function isTenantClubAdmin(
  userId: string,
  tenantId: string,
  tenantKey: string,
): Promise<boolean> {
  if (!userId || !tenantId || !tenantKey.trim()) return false;
  const count = await prisma.userRole.count({
    where: {
      userId,
      ...tenantAdminAssignment(tenantId, tenantKey),
      tenant: { key: tenantKey, status: "ACTIVE" },
      user: {
        isActive: true,
        tenantMemberships: {
          some: { tenantId, isActive: true },
        },
      },
    },
  });
  return count > 0;
}
