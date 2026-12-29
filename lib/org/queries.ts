/**
 * Org Builder query helpers — server-only.
 *
 * loadOrgUnitIds() is called to extend ActorContext with org unit memberships,
 * enabling visibleOrgUnitRefs to be evaluated in canSeeEntity().
 *
 * Slice 11.2: loadOrgUnitIds now accepts an optional tenantId. When provided,
 * only memberships belonging to that tenant are included in the actor's
 * orgUnitIds. This prevents cross-tenant memberships from entering ActorContext.
 *
 * Phase 1 Core: endsAt enforcement — memberships past their end date are
 * excluded from ActorContext so expired memberships do not grant visibility.
 *
 * Phase 1 Core: person-based memberships — when personId is provided, org
 * unit memberships linked via personId are also included in orgUnitIds.
 *
 * Phase 2 (org-based permissions): archived org unit filter — memberships
 * pointing to archived org units are excluded from ActorContext so archived
 * units never grant visibility or access.
 *
 * Membership and assignment scope must be read live, not persisted in JWTs.
 */

import { cache } from "react";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { currentTeamSeasonWhere } from "@/lib/teams/current-season";
import { activeRootedOrgUnitWhere } from "./active-unit-tree";

// Organisation records never fall back to a default club or unowned legacy
// rows. Foreign linked people/users are excluded before selecting identity data.
export function tenantMembershipRows(tenantId: string): Prisma.OrgUnitMembershipWhereInput {
  return { tenantId, AND: [
    { OR: [{ userId: null }, { user: { tenantMemberships: { some: { tenantId } } } }] },
    { OR: [{ personId: null }, { person: { tenantId } }] },
  ] };
}

export async function getOrgUnits(tenantId?: string | null) {
  if (!tenantId) return [];
  return prisma.orgUnit.findMany({
    where: {
      status: { not: "ARCHIVED" },
      tenantId,
      OR: [{ parentId: null }, { parent: { tenantId } }],
    },
    orderBy: [{ level: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true,
      key: true,
      name: true,
      type: true,
      status: true,
      parentId: true,
      level: true,
      sortOrder: true,
      description: true,
      archivedAt: true,
      _count: { select: { memberships: { where: tenantMembershipRows(tenantId) }, children: { where: { tenantId } } } },
    },
  });
}

/**
 * Returns all ARCHIVED org units for a tenant.
 * Used in the archived view of the Organisation Builder to allow restore.
 */
export async function getArchivedOrgUnits(tenantId?: string | null) {
  if (!tenantId) return [];
  return prisma.orgUnit.findMany({
    where: {
      status: "ARCHIVED",
      tenantId,
      OR: [{ parentId: null }, { parent: { tenantId } }],
    },
    orderBy: [{ archivedAt: "desc" }, { name: "asc" }],
    select: {
      id: true,
      key: true,
      name: true,
      type: true,
      status: true,
      parentId: true,
      level: true,
      sortOrder: true,
      description: true,
      archivedAt: true,
      _count: { select: { memberships: { where: tenantMembershipRows(tenantId) }, children: { where: { tenantId } } } },
    },
  });
}

export async function getOrgUnitById(id: string, tenantId: string, includeDetails = false) {
  if (!id || !tenantId) return null;
  return prisma.orgUnit.findUnique({
    where: { id, tenantId, OR: [{ parentId: null }, { parent: { tenantId } }] },
    select: {
      id: true,
      tenantId: true,
      defaultMembershipCategoryId: true,
      key: true,
      name: true,
      type: true,
      status: true,
      parentId: true,
      level: true,
      sortOrder: true,
      description: true,
      createdAt: true,
      updatedAt: true,
      archivedAt: true,
      parent: { select: { id: true, name: true, key: true } },
      // MASTERDATA-CONSISTENCY-02: an archived child OrgUnit must not remain
      // visible in the active parent hierarchy. Historical data is not
      // deleted — it is simply excluded from this list, mirroring the
      // archived-status filter already applied to Facility/FacilityResource
      // reads elsewhere (see lib/facilities/queries.ts).
      children: {
        where: { tenantId, status: { not: "ARCHIVED" } },
        select: { id: true, name: true, key: true, type: true, status: true },
        orderBy: { sortOrder: "asc" },
      },
      // Slice 11.3: linked teams via Team.orgUnitId bridge.
      teams: {
        where: { tenantId, isActive: true },
        orderBy: [{ category: "asc" }, { sortOrder: "asc" }, { name: "asc" }],
        select: {
          id: true,
          name: true,
          slug: true,
          category: true,
          ageGroup: true,
          // TEAMCENTER-UX-01C: canonical current-season resolution, shared
          // with the Teams UI/TrainingCenter — see lib/teams/current-season.ts.
          teamSeasons: {
            where: currentTeamSeasonWhere(),
            take: 1,
            select: {
              displayName: true,
              season: { select: { name: true } },
            },
          },
        },
      },
      memberships: {
        where: { ...tenantMembershipRows(tenantId), status: "ACTIVE" },
        select: {
          id: true,
          userId: true,
          personId: true,
          roleKey: true,
          isPrimary: true,
          status: true,
          startsAt: true,
          endsAt: true,
          notes: includeDetails,
          seasonId: true,
          season: { select: { id: true, name: true, key: true } },
          user: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: includeDetails,
            },
          },
          person: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              displayName: true,
              email: includeDetails,
            },
          },
        },
        orderBy: { createdAt: "asc" },
      },
    },
  });
}

/**
 * Load the orgUnit IDs that a user (or their associated person) is an active member of.
 * Used to populate ActorContext.orgUnitIds.
 *
 * Phase 1 Core:
 * - Enforces endsAt: memberships with a past endsAt are excluded so expired
 *   memberships do not grant visibility access.
 * - Includes person-based memberships when personId is provided.
 * - Includes ACTIVE tenant PersonAssignment rows for the linked Person (org staff /
 *   functions), so visibleOrgUnitRefs match authoritative Vereinsleitung assignments.
 *
 * Phase 2 (org-based permissions):
 * - Excludes memberships pointing to archived org units. When an OrgUnit is
 *   archived (status: "ARCHIVED"), it must no longer grant visibility or access
 *   to any entity via visibleOrgUnitRefs. Only non-archived org units propagate
 *   membership into ActorContext.
 *
 * When tenantId is provided, only memberships for that tenant are returned,
 * preventing cross-tenant memberships from entering ActorContext.
 * Missing tenant context is denied; there is no cross-club scope fallback.
 */
async function resolveLinkedPersonIdForTenant(
  userId: string,
  tenantId: string,
  explicitPersonId?: string,
  db: Prisma.TransactionClient = prisma,
): Promise<string | undefined> {
  const person = await db.person.findFirst({
    where: { tenantId, userId, isActive: true, ...(explicitPersonId ? { id: explicitPersonId } : {}) },
    select: { id: true },
  });
  return person?.id;
}

const renderPersonId = cache(resolveLinkedPersonIdForTenant);

export async function loadOrgUnitIds(
  userId: string,
  tenantId?: string,
  personId?: string,
  tx?: Prisma.TransactionClient,
): Promise<string[]> {
  if (!tenantId) return [];
  const now = new Date();
  const currentWindow: Prisma.OrgUnitMembershipWhereInput[] = [
      tenantMembershipRows(tenantId),
      { OR: [{ startsAt: null }, { startsAt: { lte: now } }] },
      { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
  ];
  const activeOrgUnitFilter = { orgUnit: activeRootedOrgUnitWhere(tenantId) };
  // These IDs participate in visibility checks outside the organisation module.
  // Keep the live membership and exact identity inside each query, rather
  // than trusting a previously hydrated actor or the account's home tenant.
  const liveAccount = { id: userId, isActive: true,
    tenantMemberships: { some: { tenantId, isActive: true, tenant: { status: "ACTIVE" as const } } } };
  const linkedIdentity = { tenantId, userId, isActive: true };
  const livePerson = { ...linkedIdentity, user: liveAccount };

  const db = tx ?? prisma;
  const linkedPerson = tx
    ? resolveLinkedPersonIdForTenant(userId, tenantId, personId, tx)
    : renderPersonId(userId, tenantId, personId);
  const [userMemberships, personMemberships, staffAssignments] = await Promise.all([
    db.orgUnitMembership.findMany({
      where: { userId, tenantId, status: "ACTIVE", user: liveAccount, ...activeOrgUnitFilter,
        AND: [...currentWindow, { OR: [{ personId: null }, { person: linkedIdentity }] }] },
      select: { orgUnitId: true },
    }),
    linkedPerson.then(resolvedPersonId => resolvedPersonId
      ? db.orgUnitMembership.findMany({
          where: { personId: resolvedPersonId, tenantId, status: "ACTIVE", person: livePerson, ...activeOrgUnitFilter,
            AND: [...currentWindow, { OR: [{ userId: null }, { userId }] }] },
          select: { orgUnitId: true },
        })
      : []),
    db.personAssignment.findMany({
      where: {
        tenantId,
        status: "ACTIVE",
        person: livePerson,
        ...activeOrgUnitFilter,
      },
      select: { orgUnitId: true },
    }),
  ]);

  const ids = new Set<string>();
  for (const m of userMemberships) ids.add(m.orgUnitId);
  for (const m of personMemberships) ids.add(m.orgUnitId);
  for (const assignment of staffAssignments) ids.add(assignment.orgUnitId);
  return Array.from(ids);
}

export type OrgUnitListItem = Awaited<ReturnType<typeof getOrgUnits>>[number];
export type ArchivedOrgUnitListItem = Awaited<ReturnType<typeof getArchivedOrgUnits>>[number];

/**
 * Phase B — Membership history: returns all memberships for an org unit,
 * including INACTIVE and PENDING, with optional season/status filters.
 * Used by the history tab on the org unit detail page.
 */
export async function getOrgUnitMembershipHistory(
  orgUnitId: string,
  tenantId: string,
  opts: { seasonId?: string; status?: string; includeDetails?: boolean } = {},
) {
  if (!orgUnitId || !tenantId) return [];
  if (opts.status && !["ACTIVE", "INACTIVE", "PENDING"].includes(opts.status)) return [];
  return prisma.orgUnitMembership.findMany({
    where: {
      orgUnitId, orgUnit: { tenantId, OR: [{ parentId: null }, { parent: { tenantId } }] }, ...tenantMembershipRows(tenantId),
      ...(opts.status ? { status: opts.status as "ACTIVE" | "INACTIVE" | "PENDING" } : {}),
      ...(opts.seasonId ? { seasonId: opts.seasonId } : {}),
    },
    orderBy: [{ createdAt: "desc" }],
    select: {
      id: true,
      userId: true,
      personId: true,
      roleKey: true,
      status: true,
      isPrimary: true,
      startsAt: true,
      endsAt: true,
      notes: opts.includeDetails === true,
      seasonId: true,
      season: { select: { id: true, name: true, key: true } },
      createdAt: true,
      updatedAt: true,
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          email: opts.includeDetails === true,
        },
      },
      person: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          displayName: true,
          email: opts.includeDetails === true,
        },
      },
    },
  });
}

export type MembershipHistoryItem = Awaited<ReturnType<typeof getOrgUnitMembershipHistory>>[number];

// ── TargetGroup queries ───────────────────────────────────────────────────────

export async function getTargetGroups(tenantId?: string) {
  if (!tenantId) return [];
  return prisma.targetGroup.findMany({
    where: {
      status: { not: "ARCHIVED" },
      tenantId,
    },
    orderBy: { name: "asc" },
    select: {
      id: true,
      key: true,
      name: true,
      description: true,
      status: true,
      ruleJson: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

export async function getTargetGroupById(id: string, tenantId: string) {
  if (!tenantId || !id) return null;
  return prisma.targetGroup.findUnique({
    where: { id, tenantId },
    select: {
      id: true,
      tenantId: true,
      key: true,
      name: true,
      description: true,
      status: true,
      ruleJson: true,
      createdAt: true,
      updatedAt: true,
    },
  });
}

export type TargetGroupListItem = Awaited<ReturnType<typeof getTargetGroups>>[number];
export type OrgUnitDetail = Awaited<ReturnType<typeof getOrgUnitById>>;

/**
 * Load all target group IDs that a user (or person) belongs to via resolved membership.
 * Used by getActorContext to populate ActorContext.targetGroupIds.
 * Checks explicit identity references in each active group.
 */
export async function loadTargetGroupIds(
  userId: string,
  tenantId?: string,
  personId?: string,
  tx?: Prisma.TransactionClient,
): Promise<string[]> {
  if (!tenantId || !userId) return [];
  const db = tx ?? prisma;
  const linkedPerson = tx
    ? resolveLinkedPersonIdForTenant(userId, tenantId, personId, tx)
    : renderPersonId(userId, tenantId, personId);

  const [resolvedPersonId, groups] = await Promise.all([
    linkedPerson,
    db.targetGroup.findMany({
      where: { status: "ACTIVE", tenantId },
      select: { id: true, ruleJson: true },
    }),
  ]);

  const ids: string[] = [];
  for (const group of groups) {
    if (mentionsMember(group.ruleJson, userId, resolvedPersonId)) ids.push(group.id);
  }
  return ids;
}

// Narrow legacy visibility: only explicit identity clauses confer scope.
// Unknown/dynamic predicates cannot prove an intersection; no v2 compatibility
// clause grants read access. Bound recursion even for malformed historical rules.
function mentionsMember(clause: unknown, userId: string, personId?: string, depth = 0): boolean {
  if (depth > 10 || !clause || typeof clause !== "object") return false;
  const rule = clause as Record<string, unknown>;
  if (rule.type === "userIds") return typeof userId === "string" && Array.isArray(rule.value) && rule.value.includes(userId);
  if (rule.type === "personIds") return !!personId && typeof personId === "string" && Array.isArray(rule.value) && rule.value.includes(personId);
  if (!Array.isArray(rule.clauses) || rule.clauses.length === 0) return false;
  if (rule.type === "union") return rule.clauses.some(child => mentionsMember(child, userId, personId, depth + 1));
  if (rule.type === "intersection") return rule.clauses.every(child => mentionsMember(child, userId, personId, depth + 1));
  return false;
}
