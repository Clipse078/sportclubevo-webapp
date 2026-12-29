/**
 * ORG-ACCESS-01 — OrgUnit-Scoped Permission Resolver
 *
 * Adds `hasPermissionInOrgUnit` as a focused resolver for authorizing whether
 * a user holds a permission within a specific OrgUnit in a tenant.
 *
 * ── Responsibility ────────────────────────────────────────────────────────────
 * Extends the existing RPERM authorization model with OrgUnit-scoped checks.
 * Does NOT replace `hasPermission()` for tenant-wide checks.
 *
 * ── Semantics ─────────────────────────────────────────────────────────────────
 *  1. Tenant-wide assignment (orgUnitId IS NULL) granting permission:
 *       → YES for any OrgUnit in the same tenant.
 *  2. THIS_ORG_UNIT assignment on unit X:
 *       → YES only for exact OrgUnit X, NO for any child/parent/sibling.
 *  3. THIS_ORG_UNIT_AND_DESCENDANTS assignment on unit X:
 *       → YES for OrgUnit X and every descendant (child, grandchild, …).
 *       → NO for parent/sibling of X.
 *  4. Multiple assignments combine: any matching assignment → YES.
 *  5. Inactive/archived role behavior follows existing RPERM rules (archived
 *     roles are excluded; inactive TenantMembership blocks all access).
 *  6. Inactive tenant (ARCHIVED / INACTIVE) blocks access, same as tenant-wide checks.
 *  7. PLATFORM roles never satisfy OrgUnit-scoped tenant checks.
 *
 * ── Fail-Closed ───────────────────────────────────────────────────────────────
 * Returns `false` for any missing, inactive, or incompatible authorization path.
 * Infrastructure failures propagate as exceptions.
 *
 * ── Ancestor-walk strategy ────────────────────────────────────────────────────
 * The OrgUnit hierarchy has a max depth of 3 levels (enforced by org-unit API).
 * For every check, the target's ancestor chain is
 * loaded in a single eager query (target → parent → grandparent)
 * rather than a recursive DB query. This is O(1) in DB round-trips regardless
 * of tenant size.
 *
 * ── Out of Scope ──────────────────────────────────────────────────────────────
 * Resource-specific enforcement (Training, Match, Tournament) is deferred to
 * ORG-ACCESS-02+. This resolver is the pure authorization primitive only.
 */

import type { Prisma, PrismaClient } from "@prisma/client";

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface HasPermissionInOrgUnitParams {
  /** ID of the user to check. */
  userId: string;
  /** Permission key to check (must be TENANT-scoped). */
  permission: string;
  /** Tenant in which the check is performed. */
  tenantId: string;
  /** OrgUnit to check authorization for. */
  orgUnitId: string;
}

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

const unitFields = { id: true, tenantId: true, parentId: true, status: true, archivedAt: true } as const;
export const orgUnitChainSelect = {
  ...unitFields, parent: { select: { ...unitFields, parent: { select: unitFields } } },
} as const;
type UnitChain = Prisma.OrgUnitGetPayload<{ select: typeof orgUnitChainSelect }>;

/**
 * Loads the ordered ancestor chain for `targetOrgUnitId`, including the
 * target itself, as a Set of OrgUnit IDs.
 *
 * Returns the target id and all its ancestors (up to the root), or null
 * for an invalid target or ancestor chain. Uses a single Prisma query with
 * eager nested parent navigation (max 3 levels deep per the org hierarchy
 * depth constraint).
 */
async function loadAncestorChain(
  prisma: PrismaClient,
  tenantId: string,
  targetOrgUnitId: string,
): Promise<Set<string> | null> {
  // Even club-wide and exact-match grants must identify an existing, active
  // resource in this tenant. The current organisation editor permits 3 levels.
  const unit = await prisma.orgUnit.findUnique({
    where: { id: targetOrgUnitId, tenantId, status: "ACTIVE", archivedAt: null },
    select: orgUnitChainSelect,
  });
  return activeOrgUnitAncestors(unit, tenantId, targetOrgUnitId);
}

/** Apply the same bounds to individual resources and sets of planning options. */
export function activeOrgUnitAncestors(
  unit: UnitChain | null, tenantId: string, targetOrgUnitId: string,
): Set<string> | null {
  if (!unit || unit.id !== targetOrgUnitId) return null;
  const chain = [unit, unit.parent, unit.parent?.parent].filter(row => row != null);
  const ids = new Set<string>();
  for (let i = 0; i < chain.length; i++) {
    const row = chain[i]!;
    const expectedParent = chain[i + 1]?.id ?? null;
    // A corrupt foreign/archived ancestor, dangling link, cycle or hierarchy
    // deeper than supported is not a valid authorisation path.
    if (row.tenantId !== tenantId || row.status !== "ACTIVE" || row.archivedAt !== null ||
        row.parentId !== expectedParent || ids.has(row.id)) return null;
    ids.add(row.id);
  }
  return ids;
}

// ---------------------------------------------------------------------------
// Resolver class
// ---------------------------------------------------------------------------

/**
 * Resolves OrgUnit-scoped permissions for a user within a tenant.
 *
 * Construct with a `PrismaClient` instance (same pattern as
 * `EffectivePermissionResolver`). Use `createOrgUnitPermissionResolver` for
 * production.
 */
export class OrgUnitPermissionResolver {
  constructor(private readonly prisma: PrismaClient) {}

  /**
   * Returns `true` if and only if the user holds `permission` within
   * `orgUnitId` in `tenantId`.
   *
   * See module header for full semantics. Fails closed.
   */
  async hasPermissionInOrgUnit(params: HasPermissionInOrgUnitParams): Promise<boolean> {
    const { userId, permission, tenantId, orgUnitId } = params;

    if (!userId || !permission || !tenantId || !orgUnitId) return false;

    // Resolve the live membership and actual unit before checking any grant.
    const [membership, ancestorIds] = await Promise.all([
      this.prisma.tenantMembership.findUnique({
        where: { tenantId_userId: { tenantId, userId } },
        select: { isActive: true, tenant: { select: { status: true } }, user: { select: { isActive: true } } },
      }),
      loadAncestorChain(this.prisma, tenantId, orgUnitId),
    ]);
    if (!membership?.isActive || !membership.user?.isActive ||
        membership.tenant.status !== "ACTIVE" || !ancestorIds) return false;

    const [individual, userRoles] = await Promise.all([
      // The explicit tenant-wide override governs the feature regardless of
      // whether the inherited role was club-wide or confined to this unit.
      this.prisma.userPermissionOverride.findFirst({
        where: { tenantId, userId, permission: { key: permission, scope: "TENANT", grantableByAdmin: true } },
        select: { effect: true },
      }),
      this.prisma.userRole.findMany({
        where: {
          userId,
          tenantId,
          role: {
            scope: "TENANT", tenantId, isArchived: false, isTemplate: false,
            rolePermissions: { some: { permission: { key: permission, scope: "TENANT" } } },
          },
        },
        select: { orgUnitId: true, scopeMode: true },
      }),
    ]);
    if (individual?.effect === "DENY") return false;
    if (individual?.effect === "ALLOW") return true;

    // Never derive a club-wide right from a malformed orphaned scope flag.
    if (userRoles.some(ur => ur.orgUnitId === null && ur.scopeMode === null)) return true;
    if (userRoles.some(ur => ur.orgUnitId === orgUnitId && ur.scopeMode === "THIS_ORG_UNIT")) return true;
    if (userRoles.some(ur => ur.orgUnitId !== null && ur.scopeMode === "THIS_ORG_UNIT_AND_DESCENDANTS" &&
        ancestorIds.has(ur.orgUnitId))) return true;

    return false;
  }
}

// ---------------------------------------------------------------------------
// Factory for production use
// ---------------------------------------------------------------------------

/**
 * Creates an `OrgUnitPermissionResolver` bound to the provided PrismaClient.
 *
 * @example
 * ```ts
 * import { prisma } from "@/lib/db/prisma";
 * import { createOrgUnitPermissionResolver } from "@/lib/permissions/services/org-unit-permission-resolver";
 *
 * const resolver = createOrgUnitPermissionResolver(prisma);
 * const allowed = await resolver.hasPermissionInOrgUnit({
 *   userId: session.user.id,
 *   permission: "trainings.manage",
 *   tenantId: session.user.activeTenantId,
 *   orgUnitId: teamOrgUnitId,
 * });
 * ```
 */
export function createOrgUnitPermissionResolver(prisma: PrismaClient): OrgUnitPermissionResolver {
  return new OrgUnitPermissionResolver(prisma);
}
