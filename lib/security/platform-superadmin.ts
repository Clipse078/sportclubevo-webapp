import type { Prisma, PrismaClient } from "@prisma/client";

export const PLATFORM_SUPERADMIN_ROLE_KEY = "super_admin";

// PostgreSQL transaction-scoped advisory lock shared by every mutation that
// can change whether a usable platform Superadmin exists.
const PLATFORM_SUPERADMIN_LOCK_ID = 1_397_816_321;

type LockClient = Pick<Prisma.TransactionClient, "$executeRawUnsafe">;
type PlatformAuthorityClient = Pick<PrismaClient, "userRole">;

export const platformSuperAdminAssignmentWhere = {
  tenantId: null,
  orgUnitId: null,
  scopeMode: null,
  role: {
    key: PLATFORM_SUPERADMIN_ROLE_KEY,
    scope: "PLATFORM",
    tenantId: null,
    isArchived: false,
    isTemplate: false,
  },
} satisfies Prisma.UserRoleWhereInput;

export const usablePlatformSuperAdminWhere = {
  ...platformSuperAdminAssignmentWhere,
  user: { isActive: true },
} satisfies Prisma.UserRoleWhereInput;

export async function acquirePlatformSuperAdminMutationLock(
  tx: LockClient,
): Promise<void> {
  // Fixed SQL and a fixed integer only; no user-controlled input is interpolated.
  // pg_advisory_xact_lock returns void — use executeRaw (not queryRaw) so the
  // Prisma pg driver adapter does not fail deserializing an unsupported column.
  await tx.$executeRawUnsafe(
    "SELECT pg_advisory_xact_lock($1)",
    PLATFORM_SUPERADMIN_LOCK_ID,
  );
}

export async function isPlatformSuperAdmin(
  prisma: PlatformAuthorityClient,
  userId: string,
): Promise<boolean> {
  const assignment = await prisma.userRole.findFirst({
    where: {
      ...platformSuperAdminAssignmentWhere,
      userId,
    },
    select: { id: true },
  });
  return assignment !== null;
}

/** Live authorization, unlike isPlatformSuperAdmin which also protects inactive
 * accounts from tenant-side mutations. Never use an inactive account as authority. */
export async function isUsablePlatformSuperAdmin(
  prisma: PlatformAuthorityClient,
  userId: string,
): Promise<boolean> {
  if (!userId) return false;
  const assignment = await prisma.userRole.findFirst({
    where: { ...usablePlatformSuperAdminWhere, userId },
    select: { id: true },
  });
  return assignment !== null;
}
