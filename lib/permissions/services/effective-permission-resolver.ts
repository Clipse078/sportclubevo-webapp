import { getActiveRenderMembership } from "@/lib/permissions/active-render-membership";
import { getTenantClubAdminRoleKey } from "@/lib/roles/tenant-role-keys";
import { PLATFORM_SUPERADMIN_ROLE_KEY } from "@/lib/security/platform-superadmin";
/**
 * RPERM-03 — Effective Permission Resolver
 *
 * Canonical backend authorization service that determines whether a user holds
 * a specific permission, either at platform level or within a specific tenant.
 *
 * ── Responsibility ────────────────────────────────────────────────────────────
 * Resolves the union of permissions a user holds by traversing:
 *   UserRole → Role → RolePermission → Permission
 *
 * It enforces:
 *   • Platform vs. tenant scope boundaries
 *   • Exact tenant isolation (Tenant A cannot authorize Tenant B)
 *   • Role and membership validity (archived roles and inactive memberships excluded)
 *   • Fail-closed behavior for all invalid or incomplete authorization paths
 *
 * ── Platform Permissions ─────────────────────────────────────────────────────
 * Granted only when ALL of the following hold:
 *   1. The permission has scope = PLATFORM in the database.
 *   2. The user has a UserRole with no tenant context (tenantId IS NULL).
 *   3. The assigned role has scope = PLATFORM and isArchived = false.
 *   4. The role includes the requested permission.
 *
 * Tenant roles NEVER satisfy a platform permission check.
 * A role with scope = PLATFORM but tenantId ≠ null is inconsistent data
 * and must not act as a platform role.
 *
 * ── Tenant Permissions ───────────────────────────────────────────────────────
 * Granted only when ALL of the following hold:
 *   1. A valid tenantId is supplied by the caller.
 *   2. The permission has scope = TENANT in the database.
 *   3. The user has an active TenantMembership for that exact tenant.
 *   4. The related Tenant itself is operationally ACTIVE (RPERM-04-C1 — an
 *      active membership linked to an ARCHIVED or INACTIVE tenant grants no
 *      permissions; archival/deactivation must take effect immediately for
 *      every live authorization check, not just at next sign-in).
 *   5. The user has a UserRole scoped to that exact tenant (UserRole.tenantId = tenantId).
 *   6. The assigned role has scope = TENANT, tenantId = requested tenantId, and isArchived = false.
 *   7. The role includes the requested permission.
 *
 * Role ownership is enforced: a TENANT role whose tenantId does not match
 * the requested tenant must not grant permissions in that tenant, even when
 * UserRole.tenantId matches. This guards against inconsistent data.
 *
 * Platform roles do NOT implicitly satisfy tenant operational permission checks.
 * A role membership from Tenant A does NOT authorize access in Tenant B.
 *
 * ── Fail-Closed Behavior ─────────────────────────────────────────────────────
 * Every method returns false / empty result when:
 *   • The user does not exist.
 *   • No applicable membership or role exists.
 *   • The tenant does not exist or does not match the membership.
 *   • The role is archived.
 *   • The tenant membership is inactive.
 *   • The permission is unknown or scope-incompatible.
 *   • A required tenantId is missing for a tenant-scoped check.
 *
 * Infrastructure failures (database outages, etc.) propagate as exceptions
 * following the repository's existing server-error conventions.
 * They are NEVER silently converted into permission grants.
 *
 * ── Aggregate Method Semantics ────────────────────────────────────────────────
 *   hasAnyPermission([])  → false   (no permission can be satisfied)
 *   hasAllPermissions([]) → true    (vacuously — all zero requirements met)
 *
 * ── Caching ──────────────────────────────────────────────────────────────────
 * No caching is introduced. Correctness and revocation safety take precedence.
 * Request-scoped memoization may be added in a future RPERM slice.
 *
 * ── Deferred Work ────────────────────────────────────────────────────────────
 * The following are intentionally NOT part of RPERM-03:
 *   • Roles & Permissions management UI
 *   • Tenant custom-role CRUD
 *   • Broad API route migration to this resolver
 *   • Platform override / super-admin impersonation
 *   • Permission caching infrastructure
 *   • Automatic operational role assignment
 *   • Org-unit / team / target-group permission inheritance
 *
 * ── ADMIN-DELETE-01A-C1 — SCE Super Admin cross-tenant deletion authority ────
 * `hasPermission`/`hasAnyPermission`/`hasAllPermissions`/`getEffectivePermissions`
 * above are UNCHANGED by this correction: a PLATFORM-held permission still
 * never satisfies a TENANT-scoped check through those methods — that rule
 * remains correct for every ordinary "view"/"manage" permission and is the
 * exact bug RPERM-04 fixed.
 *
 * `hasTenantDeletionAuthority()` (below) is a separate, narrowly-scoped
 * authorization primitive reserved for "<module>.delete"-convention
 * permissions only. It adds exactly one additional grant path on top of the
 * existing tenant-scoped one: a user holding a PLATFORM role that carries
 * the same permission key (the SCE Super Admin's platform-wide grant) is
 * authorized against an explicit tenant once that tenant is confirmed to be
 * real and operationally ACTIVE — without requiring a TenantMembership or a
 * tenant-scoped role grant in that tenant. See the method's own doc comment
 * for the full contract and the caller obligations it depends on.
 *
 * ADMIN-DELETE-01A-C2 correction: that platform grant path is resolved via
 * the dedicated {@link resolvePlatformRolePermissionKeys} helper, NOT
 * {@link resolvePlatformPermissions} — every "<module>.delete" Permission
 * row (e.g. teams.delete) is correctly `scope: TENANT` in the database even
 * when attached to the PLATFORM super_admin role, so requiring
 * `permission.scope === "PLATFORM"` (what resolvePlatformPermissions()
 * checks, correctly, for every other permission) made this path permanently
 * unreachable for its own target permission. resolvePlatformPermissions()
 * itself is unchanged and still used, unmodified, by hasPermission()/
 * hasAnyPermission()/hasAllPermissions()/getEffectivePermissions().
 */

import type { PrismaClient } from "@prisma/client";
import { cache } from "react";
import {
  applyPermissionOverrides,
  type PermissionOverrideRow,
} from "@/lib/permissions/apply-permission-overrides";

// ---------------------------------------------------------------------------
// Public input/output types
// ---------------------------------------------------------------------------

/**
 * Parameters for a single permission check.
 *
 * When `tenantId` is omitted (or undefined) the check is treated as a
 * platform-scoped check. Supplying a `tenantId` triggers a tenant-scoped
 * check against exactly that tenant.
 */
export interface HasPermissionParams {
  userId: string;
  permission: string;
  tenantId?: string;
}

/** Parameters for an "at least one" permission check. */
export interface HasAnyPermissionParams {
  userId: string;
  permissions: readonly string[];
  tenantId?: string;
}

/** Parameters for a "must hold all" permission check. */
export interface HasAllPermissionsParams {
  userId: string;
  permissions: readonly string[];
  tenantId?: string;
}

/** Parameters for listing all effective permissions. */
export interface GetEffectivePermissionsParams {
  userId: string;
  tenantId?: string;
}

/**
 * Structured result returned by {@link EffectivePermissionResolver.getEffectivePermissions}.
 *
 * Note: `platform` and `tenant` are readonly arrays rather than `Set` so
 * they are safe to serialize in JSON-facing contexts.
 */
export interface EffectivePermissionsResult {
  /** Permission keys granted through platform-scoped roles. */
  readonly platform: readonly string[];
  /** Permission keys granted through tenant-scoped roles for the requested tenant. */
  readonly tenant: readonly string[];
}

// ---------------------------------------------------------------------------
// Internal query helpers
// ---------------------------------------------------------------------------

/**
 * Fetches the deduplicated set of PLATFORM-scoped permission keys for a user.
 *
 * Query strategy: one `findMany` on UserRole, joining role → rolePermissions →
 * permission. Tenant context is never included — platform assignments must
 * have no UserRole.tenantId set.
 *
 * Filters applied at database level:
 *   • userId = <userId>
 *   • UserRole.tenantId IS NULL   (platform assignment, not tenant-specific)
 *   • role.scope = PLATFORM
 *   • role.tenantId IS NULL       (platform roles must not be tenant-owned)
 *   • role.isArchived = false
 *   • permission.scope = PLATFORM
 */
async function resolvePlatformPermissions(
  prisma: PrismaClient,
  userId: string,
): Promise<Set<string>> {
  const userRoles = await prisma.userRole.findMany({
    where: {
      userId,
      tenantId: null,
      orgUnitId: null,
      scopeMode: null,
      user: { isActive: true },
      role: {
        scope: "PLATFORM",
        tenantId: null,
        isArchived: false,
        isTemplate: false,
      },
    },
    select: {
      role: {
        select: {
          rolePermissions: {
            select: {
              permission: {
                select: {
                  key: true,
                  scope: true,
                },
              },
            },
          },
        },
      },
    },
  });

  const keys = new Set<string>();
  for (const ur of userRoles) {
    for (const rp of ur.role.rolePermissions) {
      if (rp.permission.scope === "PLATFORM") {
        keys.add(rp.permission.key);
      }
    }
  }
  return keys;
}

/**
 * ADMIN-DELETE-01A-C2 — dedicated platform-role-held permission-key check
 * for `hasTenantDeletionAuthority()` ONLY. Never used by `hasPermission()`/
 * `hasAnyPermission()`/`hasAllPermissions()`/`getEffectivePermissions()`.
 *
 * Deliberately distinct from {@link resolvePlatformPermissions}: that
 * function intentionally filters to `permission.scope === "PLATFORM"`,
 * which is correct for generic platform-scoped permission resolution (a
 * PLATFORM role's `rolePermissions` must never leak a TENANT-scoped key
 * like `teams.manage` into the platform bucket — that is the exact
 * accidental-inheritance bug RPERM-04 fixed).
 *
 * Module `.delete` permissions are a deliberate exception: `teams.delete`
 * is correctly `scope: TENANT` in the database (deletion is inherently a
 * per-tenant operation) yet is legitimately attached to the PLATFORM
 * `super_admin` role via `RolePermission` (see prisma/seed.ts — super_admin
 * owns every permission key regardless of scope). This helper answers
 * "does userId hold a PLATFORM role (no tenant ownership, not archived)
 * whose `RolePermission` set includes this exact permission key?" without
 * requiring the `Permission` row itself to also be `scope: PLATFORM`.
 *
 * Filters applied at database level:
 *   • userId = <userId>
 *   • UserRole.tenantId IS NULL   (platform assignment, not tenant-specific)
 *   • role.scope = PLATFORM
 *   • role.tenantId IS NULL       (platform roles must not be tenant-owned)
 *   • role.isArchived = false
 *
 * No `permission.scope` filter — that is the entire point of this helper.
 */
async function resolvePlatformRolePermissionKeys(
  prisma: Pick<PrismaClient, "userRole">,
  userId: string,
): Promise<Set<string>> {
  const userRoles = await prisma.userRole.findMany({
    where: {
      userId,
      tenantId: null,
      orgUnitId: null,
      scopeMode: null,
      user: { isActive: true },
      role: {
        scope: "PLATFORM",
        tenantId: null,
        isArchived: false,
        isTemplate: false,
      },
    },
    select: {
      role: {
        select: {
          rolePermissions: {
            select: {
              permission: {
                select: {
                  key: true,
                },
              },
            },
          },
        },
      },
    },
  });

  const keys = new Set<string>();
  for (const ur of userRoles) {
    for (const rp of ur.role.rolePermissions) {
      keys.add(rp.permission.key);
    }
  }
  return keys;
}

/**
 * Fetches the deduplicated set of TENANT-scoped permission keys for a user
 * within one specific tenant.
 *
 * Precondition: caller has already verified tenantId is a non-empty string.
 *
 * Query strategy:
 *   1. Verify active TenantMembership for (userId, tenantId).
 *   2. If active, fetch UserRoles scoped to that tenant, joining
 *      role → rolePermissions → permission.
 *
 * Filters applied at database level:
 *   • TenantMembership.tenantId = tenantId AND userId = userId AND isActive = true
 *   • UserRole.userId = userId AND UserRole.tenantId = tenantId
 *   • role.scope = TENANT AND role.tenantId = tenantId AND role.isArchived = false
 *   • permission.scope = TENANT
 *
 * Role ownership enforcement: role.tenantId = tenantId ensures a role that
 * belongs to Tenant B cannot be used to authorize access in Tenant A, even
 * when UserRole.tenantId is set correctly. This closes the inconsistent-data
 * attack vector without requiring schema-level constraints.
 *
 * Tenant operational status (RPERM-04-C1): an active TenantMembership is
 * necessary but not sufficient — the related Tenant must also be
 * operationally ACTIVE (not ARCHIVED, not INACTIVE). This is evaluated live
 * on every call (never cached), so archiving a tenant immediately revokes
 * every tenant permission for every member, regardless of any JWT session
 * that was issued before the archival.
 */


/**
 * Tenant-wide individual ALLOW/DENY overrides (SCE-ADMIN-ACCESS-UX-01R4).
 * Org-unit scoped overrides are intentionally excluded until resolver semantics exist.
 */
async function loadTenantWidePermissionOverrides(
  prisma: Pick<PrismaClient, "userPermissionOverride">,
  userId: string,
  tenantId: string,
): Promise<PermissionOverrideRow[]> {
  return mapOverrideRows(await overrideRows(prisma, userId, tenantId));
}

function overrideRows(prisma: Pick<PrismaClient, "userPermissionOverride">, userId: string | { in: string[] }, tenantId: string) {
  return prisma.userPermissionOverride.findMany({
    where: { tenantId, userId },
    select: {
      userId: true,
      effect: true,
      permission: {
        select: {
          key: true,
          scope: true,
          grantableByAdmin: true,
        },
      },
    },
  });
}

function mapOverrideRows(rows: Awaited<ReturnType<typeof overrideRows>>) {
  const overrides: PermissionOverrideRow[] = [];
  for (const row of rows) {
    const p = row.permission;
    if (p.scope !== "TENANT" || !p.grantableByAdmin) continue;
    overrides.push({
      permissionKey: p.key,
      effect: row.effect,
    });
  }
  return overrides;
}

/**
 * Single userRole query for platform + tenant buckets (SCE-PERF-02R1 hot path).
 * Tenant keys are role baseline only — membership gating and overrides applied by caller.
 */
async function resolveCombinedPlatformAndTenantRoleKeys(
  prisma: PrismaClient,
  userId: string,
  tenantId: string,
  requestScoped: boolean,
): Promise<{ platform: Set<string>; tenantRoleBaseline: Set<string> }> {
  const rows = await (requestScoped ? roleRowsForRender(prisma, userId, tenantId) : roleRows(prisma, userId, tenantId));
  return mapRoleRows(rows, tenantId);
}

function roleRows(
  prisma: Pick<PrismaClient, "userRole">,
  userId: string | { in: string[] },
  tenantId: string,
  includeNavigationFlag = false,
) {
  return prisma.userRole.findMany({
    where: {
      userId,
      user: { isActive: true },
      OR: [
        {
          tenantId: null,
          orgUnitId: null,
          scopeMode: null,
          role: {
            scope: "PLATFORM",
            tenantId: null,
            isArchived: false,
            isTemplate: false,
          },
        },
        {
          tenantId,
          orgUnitId: null,
          scopeMode: null,
          role: {
            scope: "TENANT",
            tenantId,
            isArchived: false,
            isTemplate: false,
          },
        },
      ],
    },
    select: {
      userId: true,
      tenantId: true,
      role: {
        select: {
          key: true,
          isSystem: true,
          // Only the request-local shell needs this flag. Transaction and
          // batch authority must retain their existing minimal projection.
          ...(includeNavigationFlag ? { canAccessVereinsleitung: true as const } : {}),
          rolePermissions: {
            select: {
              permission: {
                select: {
                  key: true,
                  scope: true,
                },
              },
            },
          },
        },
      },
    },
  });
}

// One live, exact-tenant unscoped role read per server render. The shell's
// board navigation and effective keys need the same platform role identity.
// API/transaction callers continue to take their uncached authority snapshots.
const roleRowsForRender = cache(async (db: PrismaClient, userId: string, tenantId: string) =>
  await roleRows(db, userId, tenantId, true));

export async function hasRenderPlatformSuperAdminRole(db: PrismaClient, userId: string, tenantId: string): Promise<boolean> {
  if (!userId || !tenantId) return false;
  // roleRows applies the same active account, platform/null tenant, unscoped,
  // non-template/non-archived predicates as usablePlatformSuperAdminWhere.
  return (await roleRowsForRender(db, userId, tenantId)).some(
    row => row.tenantId === null && row.role.key === PLATFORM_SUPERADMIN_ROLE_KEY,
  );
}

/** Authenticated shell visibility only: share both ordinary and platform role
 * identities with the effective-key read. The active membership validates the
 * exact tenant key; platform superadmins still require an active tenant check
 * at the caller. Route/API/transaction authority continues to read live. */
export async function getRenderVereinsleitungNavigationAccess(db: PrismaClient, userId: string, tenantId: string) {
  if (!userId || !tenantId) return { superAdmin: false, regular: false };
  const [rows, membership] = await Promise.all([
    roleRowsForRender(db, userId, tenantId),
    getActiveRenderMembership(db, userId, tenantId),
  ]);
  const tenantKey = membership?.tenant?.key;
  const adminKey = tenantKey?.trim() ? getTenantClubAdminRoleKey(tenantKey) : null;
  return {
    superAdmin: rows.some(row => row.tenantId === null && row.role.key === PLATFORM_SUPERADMIN_ROLE_KEY),
    regular: Boolean(tenantKey && rows.some(row =>
      (row.tenantId === null || row.tenantId === tenantId) && (
        row.role.canAccessVereinsleitung === true ||
        (row.tenantId === tenantId && row.role.isSystem === true && row.role.key === adminKey)
      ))),
  };
}

function mapRoleRows(userRoles: Awaited<ReturnType<typeof roleRows>>, tenantId: string) {
  const platform = new Set<string>();
  const tenantRoleBaseline = new Set<string>();

  for (const ur of userRoles) {
    for (const rp of ur.role.rolePermissions) {
      if (ur.tenantId === null && rp.permission.scope === "PLATFORM") {
        platform.add(rp.permission.key);
      } else if (ur.tenantId === tenantId && rp.permission.scope === "TENANT") {
        tenantRoleBaseline.add(rp.permission.key);
      }
    }
  }

  return { platform, tenantRoleBaseline };
}

function tenantMembershipGrantsAccess(
  membership: {
    isActive: boolean;
    user: { isActive: boolean };
    tenant: { status: string };
  } | null,
): boolean {
  return Boolean(
    membership?.isActive &&
      membership.user.isActive &&
      membership.tenant.status === "ACTIVE",
  );
}

async function resolveEffectiveTenantPermissionKeys(
  prisma: Pick<PrismaClient, "tenantMembership" | "userRole" | "userPermissionOverride">,
  userId: string,
  tenantId: string,
): Promise<Set<string>> {
  const [membership, userRoles, overrides] = await Promise.all([
    prisma.tenantMembership.findUnique({
      where: { tenantId_userId: { tenantId, userId } },
      select: {
        isActive: true,
        tenant: { select: { status: true } },
        user: { select: { isActive: true } },
      },
    }),
    prisma.userRole.findMany({
      where: {
        userId,
        tenantId,
        orgUnitId: null,
        scopeMode: null,
        role: {
          scope: "TENANT",
          tenantId,
          isArchived: false,
          isTemplate: false,
        },
      },
      select: {
        role: {
          select: {
            rolePermissions: {
              select: {
                permission: {
                  select: {
                    key: true,
                    scope: true,
                  },
                },
              },
            },
          },
        },
      },
    }),
    loadTenantWidePermissionOverrides(prisma, userId, tenantId),
  ]);

  if (
    !membership?.isActive ||
    !membership.user.isActive ||
    membership.tenant.status !== "ACTIVE"
  ) {
    return new Set<string>();
  }

  const roleBaseline = new Set<string>();
  for (const ur of userRoles) {
    for (const rp of ur.role.rolePermissions) {
      if (rp.permission.scope === "TENANT") {
        roleBaseline.add(rp.permission.key);
      }
    }
  }

  if (overrides.length === 0) return roleBaseline;
  return applyPermissionOverrides(roleBaseline, overrides);
}

/**
 * Transaction-compatible form of the existing, explicit .delete authority.
 * Selected record routes must independently verify exact tenant and entity.
 * A valid tenant-wide DENY must also suppress the platform fallback.
 */
export async function readFreshTenantDeletionAuthority(
  db: Pick<PrismaClient, "tenantMembership" | "userRole" | "userPermissionOverride" | "tenant">,
  params: HasPermissionParams & { tenantId: string },
): Promise<boolean> {
  const { userId, permission, tenantId } = params;
  if (!userId || !permission || !tenantId) return false;
  if (!permission.endsWith(".delete")) {
    throw new Error(
      `hasTenantDeletionAuthority() is reserved for "<module>.delete"-convention permissions; ` +
      `received "${permission}". Use hasPermission() for non-deletion permission checks.`,
    );
  }
  const tenantKeys = await resolveEffectiveTenantPermissionKeys(db, userId, tenantId);
  if (tenantKeys.has(permission)) return true;
  const overrides = await loadTenantWidePermissionOverrides(db, userId, tenantId);
  if (overrides.some(row => row.permissionKey === permission && row.effect === "DENY")) return false;
  const platformRoleKeys = await resolvePlatformRolePermissionKeys(db, userId);
  if (!platformRoleKeys.has(permission)) return false;
  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    select: { status: true },
  });
  return tenant?.status === "ACTIVE";
}

// ---------------------------------------------------------------------------
// Resolver class
// ---------------------------------------------------------------------------

/**
 * Resolves effective permissions for a user, respecting scope, tenant
 * isolation, role validity, and membership validity.
 *
 * Construct with a `PrismaClient` instance. In production, use the
 * application singleton from `lib/db/prisma`. In tests, pass a mock client.
 */
export class EffectivePermissionResolver {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly requestScoped = false,
  ) {}

  /**
   * Returns `true` if and only if the user holds the given permission.
   *
   * When `tenantId` is omitted, performs a platform-scoped check.
   * When `tenantId` is provided, performs a tenant-scoped check for that
   * exact tenant.
   *
   * Fails closed: returns `false` for any missing, inactive, or incompatible
   * authorization path.
   */
  async hasPermission(params: HasPermissionParams): Promise<boolean> {
    const { userId, permission, tenantId } = params;

    if (!userId || !permission) return false;

    if (tenantId) {
      const keys = await resolveEffectiveTenantPermissionKeys(this.prisma, userId, tenantId);
      return keys.has(permission);
    }

    const keys = await resolvePlatformPermissions(this.prisma, userId);
    return keys.has(permission);
  }

  /**
   * Returns `true` if the user holds at least one of the listed permissions.
   *
   * `hasAnyPermission([], ...)` → `false` (empty input can never be satisfied).
   */
  async hasAnyPermission(params: HasAnyPermissionParams): Promise<boolean> {
    const { userId, permissions, tenantId } = params;

    if (!userId || permissions.length === 0) return false;

    if (tenantId) {
      const keys = await resolveEffectiveTenantPermissionKeys(this.prisma, userId, tenantId);
      return permissions.some((p) => keys.has(p));
    }

    const keys = await resolvePlatformPermissions(this.prisma, userId);
    return permissions.some((p) => keys.has(p));
  }

  /**
   * Returns `true` only if the user holds every listed permission.
   *
   * `hasAllPermissions([], ...)` → `true` (vacuous truth — all zero
   * requirements are satisfied). Add a test to assert this behavior is
   * intentional if you change it.
   */
  async hasAllPermissions(params: HasAllPermissionsParams): Promise<boolean> {
    const { userId, permissions, tenantId } = params;

    if (!userId) return false;
    if (permissions.length === 0) return true;

    if (tenantId) {
      const keys = await resolveEffectiveTenantPermissionKeys(this.prisma, userId, tenantId);
      return permissions.every((p) => keys.has(p));
    }

    const keys = await resolvePlatformPermissions(this.prisma, userId);
    return permissions.every((p) => keys.has(p));
  }

  /**
   * ADMIN-DELETE-01A-C1 — SCE Super Admin cross-tenant deletion authority.
   *
   * Reusable authorization primitive for every current and future
   * "<module>.delete" permission (teams.delete is the first instance).
   * Resolves whether `userId` may exercise `permission` against the
   * EXPLICIT tenant identified by `tenantId`. Exactly two independent grant
   * paths are evaluated — either is sufficient:
   *
   *   1. Tenant-scoped grant (Club Admin / delegated-user path) — identical
   *      to `hasPermission({ tenantId })`: an active `TenantMembership` in
   *      this exact tenant plus a `TENANT` role (owned by this tenant)
   *      carrying the permission. Tenant isolation and role-ownership rules
   *      are completely unchanged.
   *
   *   2. Platform SCE Super Admin cross-tenant authority — the caller holds
   *      a PLATFORM role (not tenant-owned, not archived) whose
   *      `RolePermission` set includes this SAME permission key — resolved
   *      via {@link resolvePlatformRolePermissionKeys}, NOT
   *      {@link resolvePlatformPermissions} (ADMIN-DELETE-01A-C2: the
   *      permission row itself is correctly `scope: TENANT` for every
   *      `<module>.delete` key, e.g. `teams.delete` — requiring it to also
   *      be `scope: PLATFORM` would be a data-model contradiction that can
   *      never be satisfied; see prisma/seed.ts, where `teams.delete` is
   *      `scope: TENANT` yet is legitimately attached to the PLATFORM
   *      `super_admin` role). An explicit tenant-wide DENY blocks this fallback. No `TenantMembership` or tenant role is
   *      required — resolved against a tenant that is confirmed to exist
   *      and be operationally ACTIVE. This is the correction: an SCE Super
   *      Admin's platform-held deletion permission is no longer required to
   *      be duplicated as a tenant-scoped grant before it can be exercised
   *      in another tenant.
   *
   * `tenantId` is a REQUIRED, explicit parameter — there is no
   * platform-only ("no tenant context") mode for this method, because
   * deletion is always an operation against one specific tenant's data.
   * Every grant path above still requires resolving that tenant's real,
   * live `status` from the database on every call (never cached) — an
   * unresolved, archived, or otherwise-invalid tenant id is denied even
   * when the caller holds the platform-scoped permission.
   *
   * Caller obligation (never enforced by this method, and NOT satisfied by
   * simply calling it): `tenantId` MUST be derived from a server-side
   * lookup of the entity actually being deleted (e.g. the `tenantId` column
   * on the `Team` row resolved by its own id), never taken directly from a
   * client-supplied request field. Passing an unvalidated client tenantId
   * straight through — even though this method independently checks that
   * the tenant is real and ACTIVE — reintroduces exactly the "blindly trust
   * the client" failure mode the policy forbids, because a malicious caller
   * could simply supply any other real, active tenant's id. Confirming the
   * tenant is real is a floor, not a substitute for resolving it from the
   * target entity server-side.
   *
   * Restricted by convention to "<module>.delete" keys — enforced at
   * runtime by throwing for any other key. This is deliberately NOT a
   * general "platform role implies tenant access" bypass (that would
   * reopen the exact gap RPERM-04 closed for every ordinary permission);
   * only permanent-deletion permissions carry cross-tenant SCE authority.
   * "manage"/"view" permissions continue to require real tenant membership
   * via `hasPermission`, exactly as before.
   */
  async hasTenantDeletionAuthority(params: HasPermissionParams & { tenantId: string }): Promise<boolean> {
    return readFreshTenantDeletionAuthority(this.prisma, params);
  }

  /**
   * Returns the structured set of effective permission keys for the user.
   *
   * When `tenantId` is omitted, only platform permissions are resolved.
   * When `tenantId` is provided, both platform and tenant permissions are
   * resolved and returned separately.
   *
   * Internal deduplication uses `Set`. The returned arrays are deduplicated
   * and sorted for stable output; do not rely on insertion order.
   */
  async getEffectivePermissions(
    params: GetEffectivePermissionsParams,
  ): Promise<EffectivePermissionsResult> {
    const { userId, tenantId } = params;

    if (!userId) {
      return { platform: [], tenant: [] };
    }

    if (!tenantId) {
      const platformKeys = await resolvePlatformPermissions(this.prisma, userId);
      return {
        platform: [...platformKeys].sort(),
        tenant: [],
      };
    }

    const [roleKeys, active, overrides] = await Promise.all([
      resolveCombinedPlatformAndTenantRoleKeys(this.prisma, userId, tenantId, this.requestScoped),
      this.requestScoped
        ? getActiveRenderMembership(this.prisma, userId, tenantId).then(Boolean)
        : this.prisma.tenantMembership.findUnique({
            where: { tenantId_userId: { tenantId, userId } },
            select: {
              isActive: true,
              tenant: { select: { status: true } },
              user: { select: { isActive: true } },
            },
          }).then(tenantMembershipGrantsAccess),
      loadTenantWidePermissionOverrides(this.prisma, userId, tenantId),
    ]);

    let tenantKeys = new Set<string>();
    if (active) {
      tenantKeys = roleKeys.tenantRoleBaseline;
      if (overrides.length > 0) {
        tenantKeys = applyPermissionOverrides(tenantKeys, overrides);
      }
    }

    return {
      platform: [...roleKeys.platform].sort(),
      tenant: [...tenantKeys].sort(),
    };
  }
}

// ---------------------------------------------------------------------------
// Factory for production use
// ---------------------------------------------------------------------------

/**
 * Creates a resolver bound to the provided PrismaClient.
 *
 * In application code (server actions, API routes) prefer this factory over
 * constructing EffectivePermissionResolver directly.
 *
 * @example
 * ```ts
 * import { prisma } from "@/lib/db/prisma";
 * import { createEffectivePermissionResolver } from "@/lib/permissions/services/effective-permission-resolver";
 *
 * const resolver = createEffectivePermissionResolver(prisma);
 * const allowed = await resolver.hasPermission({
 *   userId: session.user.id,
 *   permission: "trainings.view",
 *   tenantId: session.user.activeTenantId,
 * });
 * ```
 */
export function createEffectivePermissionResolver(
  prisma: PrismaClient,
  options?: { requestScoped: boolean },
): EffectivePermissionResolver {
  return new EffectivePermissionResolver(prisma, options?.requestScoped);
}

// Same predicates as the canonical resolver. Include explicit DENY and active
// membership for record-scoped notification eligibility without N+1 lookups.
export async function readPermissionBatchSources(db: Pick<PrismaClient, "tenantMembership" | "userRole" | "userPermissionOverride">, tenantId: string, ids: string[]) {
  const users = { in: ids };
  const [members, roles, overrides] = await Promise.all([
    db.tenantMembership.findMany({
      where: { tenantId, userId: users, isActive: true, user: { isActive: true }, tenant: { status: "ACTIVE" } },
      select: { userId: true },
    }),
    roleRows(db, users, tenantId),
    overrideRows(db, users, tenantId),
  ]);
  const active = new Set(members.map(m => m.userId));
  const result = new Map<string, EffectivePermissionsResult & { active: boolean; denied: ReadonlySet<string> }>();
  for (const id of ids) {
    const role = mapRoleRows(roles.filter(row => row.userId === id), tenantId);
    const individual = mapOverrideRows(overrides.filter(row => row.userId === id));
    result.set(id, {
      active: active.has(id),
      denied: new Set(individual.filter(row => row.effect === "DENY").map(row => row.permissionKey)),
      platform: [...role.platform].sort(),
      tenant: active.has(id) ? [...applyPermissionOverrides(role.tenantRoleBaseline, individual)].sort() : [],
    });
  }
  return result;
}

// Preserve the legacy request-preview shape and behavior.
export async function readPermissionBatch(db: Pick<PrismaClient, "tenantMembership" | "userRole" | "userPermissionOverride">, tenantId: string, ids: string[]) {
  const sources = await readPermissionBatchSources(db, tenantId, ids);
  return new Map<string, EffectivePermissionsResult>([...sources].map(([id, { platform, tenant }]) => [id, { platform, tenant }]));
}


/**
 * Uncached exact-tenant authorization snapshot for a mutation transaction.
 * Reuse the canonical role/override predicates, never Preview read pooling or
 * render caches. The caller must pass the transaction handling the mutation.
 * An inactive user, membership, tenant or mismatched tenant key denies even
 * platform authorization in this record context.
 */
export async function readFreshRecordPermissions(
  db: Pick<PrismaClient, "tenantMembership" | "userRole" | "userPermissionOverride">,
  input: { tenantId: string; tenantKey: string; userId: string },
): Promise<EffectivePermissionsResult | null> {
  const snapshot = await readFreshRecordSources(db, input);
  return snapshot && { platform: snapshot.platform, tenant: snapshot.tenant };
}

/** Uncached record snapshot for the authorised access editor and existing
 * domain guards. The pre-override baseline is diagnostic only; the canonical
 * admin flag is not a general permission grant. */
export async function readFreshRecordSources(
  db: Pick<PrismaClient, "tenantMembership" | "userRole" | "userPermissionOverride">,
  input: { tenantId: string; tenantKey: string; userId: string },
): Promise<(EffectivePermissionsResult & { inherited: ReadonlySet<string>; denied: ReadonlySet<string>; legacyDomainAdmin: boolean }) | null> {
  const { tenantId, tenantKey, userId } = input;
  if (!tenantId || !tenantKey.trim() || !userId) return null;
  const member = await db.tenantMembership.findFirst({
    where: { tenantId, userId, isActive: true, user: { isActive: true },
      tenant: { key: tenantKey, status: "ACTIVE" } },
    select: { id: true },
  });
  if (!member) return null;
  const [roles, overrides] = await Promise.all([
    roleRows(db, userId, tenantId), overrideRows(db, userId, tenantId),
  ]);
  const role = mapRoleRows(roles, tenantId);
  const individual = mapOverrideRows(overrides);
  const adminKey = getTenantClubAdminRoleKey(tenantKey);
  // roleRows already filters live unscoped, non-template, exact-owner roles.
  // Reuse that same snapshot; no extra administrator query or mixed revision.
  const legacyDomainAdmin = roles.some(row =>
    (row.tenantId === null && row.role.key === PLATFORM_SUPERADMIN_ROLE_KEY) ||
    (row.tenantId === tenantId && row.role.key === adminKey && row.role.isSystem));
  return {
    legacyDomainAdmin,
    inherited: role.tenantRoleBaseline,
    denied: new Set(individual.filter(row => row.effect === "DENY").map(row => row.permissionKey)),
    platform: [...role.platform].sort(),
    tenant: [...applyPermissionOverrides(role.tenantRoleBaseline, individual)].sort(),
  };
}
