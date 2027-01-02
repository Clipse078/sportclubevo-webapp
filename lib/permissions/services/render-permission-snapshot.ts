import type { PrismaClient } from "@prisma/client";
import { cache } from "react";

type Scope = "PLATFORM" | "TENANT";
type RoleRow = {
  userId: string;
  tenantId: string | null;
  role: {
    key: string;
    isSystem: boolean;
    canAccessVereinsleitung: boolean;
    rolePermissions: { permission: { key: string; scope: Scope } }[];
  };
};
type OverrideRow = { userId: string; effect: "ALLOW" | "DENY"; permission: { key: string; scope: Scope; grantableByAdmin: boolean } };
export type RenderPermissionSnapshot = {
  membershipId: string | null;
  tenantKey: string | null;
  roles: RoleRow[];
  overrides: OverrideRow[];
};

const scope = (value: unknown): value is Scope => value === "PLATFORM" || value === "TENANT";
const validKey = (value: unknown): value is string => typeof value === "string" && value.length > 0;
const empty = (): RenderPermissionSnapshot => ({ membershipId:null, tenantKey:null, roles:[], overrides:[] });

/**
 * One MVCC read of the same active-membership, unscoped role and permanent
 * individual override sources as the canonical resolver. Do not use this
 * render snapshot for transaction/write authority. No client identity or
 * JWT permission claims are involved; never cache across requests.
 *
 * PostgreSQL joins avoid Prisma's nested role/permission relation fan-out
 * and separate membership/override round trips on the first shell paint.
 * The existing canonical permission/override mappers still own the grant
 * calculation. Keep parity tests against the uncached resolver mandatory.
 */
export async function readRenderPermissionSnapshot(
  db: Pick<PrismaClient, "$queryRaw">, userId: string, tenantId: string,
): Promise<RenderPermissionSnapshot> {
  if (!userId || !tenantId) return empty();
  const rows = await db.$queryRaw<RenderPermissionSnapshot[]>`
    WITH actor AS MATERIALIZED (
      SELECT u."id" FROM "User" u WHERE u."id" = ${userId} AND u."isActive" = true
    ), active_membership AS MATERIALIZED (
      SELECT m."id", t."key"
      FROM "TenantMembership" m
      JOIN actor a ON a."id" = m."userId"
      JOIN "Tenant" t ON t."id" = m."tenantId" AND t."status" = 'ACTIVE'
      WHERE m."tenantId" = ${tenantId} AND m."isActive" = true
    ), assigned_roles AS MATERIALIZED (
      SELECT ur."id" AS "assignmentId", ur."userId", ur."tenantId",
        r."id" AS "roleId", r."key", r."isSystem", r."canAccessVereinsleitung"
      FROM "UserRole" ur
      JOIN actor a ON a."id" = ur."userId"
      JOIN "Role" r ON r."id" = ur."roleId"
      WHERE ur."orgUnitId" IS NULL AND ur."scopeMode" IS NULL
        AND r."isArchived" = false AND r."isTemplate" = false
        AND ((ur."tenantId" IS NULL AND r."tenantId" IS NULL AND r."scope" = 'PLATFORM')
          OR (ur."tenantId" = ${tenantId} AND r."tenantId" = ${tenantId} AND r."scope" = 'TENANT'))
    ), role_permissions AS (
      SELECT rp."roleId", jsonb_agg(jsonb_build_object(
        'permission', jsonb_build_object('key', p."key", 'scope', p."scope")
      ) ORDER BY p."key") AS permissions
      FROM "RolePermission" rp
      JOIN "Permission" p ON p."id" = rp."permissionId"
      WHERE rp."roleId" IN (SELECT "roleId" FROM assigned_roles)
      GROUP BY rp."roleId"
    ), role_projection AS (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'userId', r."userId", 'tenantId', r."tenantId", 'role', jsonb_build_object(
          'key', r."key", 'isSystem', r."isSystem", 'canAccessVereinsleitung', r."canAccessVereinsleitung",
          'rolePermissions', COALESCE(p.permissions, '[]'::jsonb)
        )) ORDER BY r."assignmentId"), '[]'::jsonb) AS data
      FROM assigned_roles r LEFT JOIN role_permissions p ON p."roleId" = r."roleId"
    ), override_projection AS (
      SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'userId', o."userId", 'effect', o."effect",
        'permission', jsonb_build_object('key', p."key", 'scope', p."scope", 'grantableByAdmin', p."grantableByAdmin")
      ) ORDER BY p."key"), '[]'::jsonb) AS data
      FROM "UserPermissionOverride" o
      JOIN "Permission" p ON p."id" = o."permissionId"
      JOIN actor a ON a."id" = o."userId"
      WHERE o."tenantId" = ${tenantId}
        AND EXISTS (SELECT 1 FROM active_membership)
    )
    SELECT (SELECT "id" FROM active_membership) AS "membershipId",
      (SELECT "key" FROM active_membership) AS "tenantKey",
      (SELECT data FROM role_projection) AS roles,
      (SELECT data FROM override_projection) AS overrides
  `;
  const row = rows[0];
  if (rows.length !== 1 || !row || !Array.isArray(row.roles) || !Array.isArray(row.overrides) ||
      (row.membershipId !== null && !validKey(row.membershipId)) ||
      (row.tenantKey !== null && typeof row.tenantKey !== "string") ||
      ((row.membershipId === null) !== (row.tenantKey === null)) ||
      (row.membershipId === null && row.overrides.length > 0) ||
      row.roles.some(r => !r || r.userId !== userId || (r.tenantId !== null && r.tenantId !== tenantId) ||
        !r.role || !validKey(r.role.key) || typeof r.role.isSystem !== "boolean" ||
        typeof r.role.canAccessVereinsleitung !== "boolean" || !Array.isArray(r.role.rolePermissions) ||
        r.role.rolePermissions.some(p=>!p?.permission||!validKey(p.permission.key)||!scope(p.permission.scope))) ||
      row.overrides.some(o => !o || o.userId !== userId || (o.effect !== "ALLOW" && o.effect !== "DENY") ||
        !o.permission || !validKey(o.permission.key) || !scope(o.permission.scope) ||
        typeof o.permission.grantableByAdmin !== "boolean")) {
    // A malformed projection must never emit a partial set or turn errors
    // into navigation grants. Let the existing authenticated error boundary act.
    throw new Error("Invalid render permission snapshot");
  }
  return row;
}

export const getRenderPermissionSnapshot = cache(readRenderPermissionSnapshot);
