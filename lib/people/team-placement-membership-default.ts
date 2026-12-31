import "server-only";
import { Prisma } from "@prisma/client";
import { isMembershipAdapterWriteConflict } from "./membership-category-write-conflict";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { prisma } from "@/lib/db/prisma";
import { activeRootedOrgUnitWhere } from "@/lib/org/active-unit-tree";
import { orgMutationIdentity, type OrgMutationUser } from "@/lib/org/hierarchy-mutations";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS } from "./membership-category-service";

type PlacementScope = { tenantId: string; teamId: string; teamSeasonId: string };
type Tenant = { id: string; key: string };
type TeamScope = { teamId: string; teamSeasonId: string };

const managePermissions = [PERMISSIONS.TEAMS_MANAGE, ...MEMBERSHIP_CATEGORY_MANAGE_PERMISSIONS] as const;
const categorySummary = { id: true, name: true, archivedAt: true } as const;

/** Placement-scoped defaults are eligible only on one active primary link. */
export async function readPrimaryTeamMembershipPlacement(
  tx: Prisma.TransactionClient,
  { tenantId, teamId, teamSeasonId }: PlacementScope,
) {
  const teamSeason = await tx.teamSeason.findFirst({
    where: {
      id: teamSeasonId,
      teamId,
      status: "ACTIVE",
      season: { isActive: true },
      team: { tenantId, isActive: true, tenant: { status: "ACTIVE" } },
    },
    select: {
      orgUnits: {
        where: { isPrimary: true },
        select: { id: true, tenantId: true, orgUnitId: true, membershipCategoryOverrideId: true },
        take: 2,
      },
    },
  });

  const placements = teamSeason?.orgUnits ?? [];
  if (placements.length !== 1 || placements[0].tenantId !== tenantId) return null;
  const placement = placements[0];
  const unit = await tx.orgUnit.findFirst({
    where: { id: placement.orgUnitId, ...activeRootedOrgUnitWhere(tenantId) },
    select: { name: true, defaultMembershipCategory: { select: categorySummary } },
  });

  return unit ? { placement, unit } : null;
}

export function getTeamPlacementMembershipDefault(
  tenant: Tenant,
  actor: OrgMutationUser,
  scope: TeamScope,
) {
  return prisma.$transaction(async (tx) => {
    const identity = await orgMutationIdentity(tx, tenant, actor, managePermissions);
    if (!identity) return { ok: false, status: 403, error: "Kein Zugriff." } as const;

    const context = await readPrimaryTeamMembershipPlacement(tx, { ...scope, tenantId: tenant.id });
    if (!context) return { ok: true, settings: null } as const;

    const { placement, unit } = context;
    const categories = await tx.membershipCategory.findMany({
      where: {
        tenantId: tenant.id,
        OR: [
          { archivedAt: null },
          ...(placement.membershipCategoryOverrideId ? [{ id: placement.membershipCategoryOverrideId }] : []),
        ],
      },
      orderBy: [{ name: "asc" }, { id: "asc" }],
      select: categorySummary,
    });

    return {
      ok: true,
      settings: {
        orgUnitId: placement.orgUnitId,
        orgUnitName: unit.name,
        overrideCategoryId: placement.membershipCategoryOverrideId,
        inheritedCategoryName: unit.defaultMembershipCategory?.archivedAt === null ? unit.defaultMembershipCategory.name : null,
        categories: categories.map(({ id, name, archivedAt }) => ({ id, name, archived: archivedAt !== null })),
      },
    } as const;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}

export async function setTeamPlacementMembershipDefault(
  tenant: Tenant,
  actor: OrgMutationUser,
  scope: TeamScope,
  input: { orgUnitId: string; categoryId: string | null; expectedCategoryId: string | null },
) {
  try {
    return await prisma.$transaction(async (tx) => {
      const identity = await orgMutationIdentity(tx, tenant, actor, managePermissions);
      if (!identity) return { ok: false, status: 403, error: "Kein Zugriff." } as const;

      const context = await readPrimaryTeamMembershipPlacement(tx, { ...scope, tenantId: tenant.id });
      const placement = context?.placement;
      if (!placement || placement.orgUnitId !== input.orgUnitId ||
          placement.membershipCategoryOverrideId !== input.expectedCategoryId) {
        return { ok: false, status: 409, error: "Die Teamzuordnung oder der Vorschlag wurde geändert. Bitte neu laden." } as const;
      }
      if (input.categoryId !== null) {
        const category = await tx.membershipCategory.findFirst({
          where: { tenantId: tenant.id, id: input.categoryId, archivedAt: null },
          select: { id: true },
        });
        if (!category) return { ok: false, status: 404, error: "Aktiver Mitgliedschaftstyp nicht gefunden." } as const;
      }

      await tx.teamSeasonOrgUnit.update({
        where: {
          id: placement.id, tenantId: tenant.id, teamSeasonId: scope.teamSeasonId,
          orgUnitId: input.orgUnitId, isPrimary: true, membershipCategoryOverrideId: input.expectedCategoryId,
        },
        data: { membershipCategoryOverrideId: input.categoryId },
        select: { id: true },
      });
      await writeAuditRecord(tx, {
        ...identity,
        moduleKey: "teams", entityType: "TeamSeasonOrgUnit", entityId: placement.id,
        action: "TEAM_PLACEMENT_MEMBERSHIP_DEFAULT_UPDATED",
        beforeJson: { membershipCategoryOverrideId: placement.membershipCategoryOverrideId },
        afterJson: { membershipCategoryOverrideId: input.categoryId },
        metadataJson: { teamId: scope.teamId, teamSeasonId: scope.teamSeasonId, orgUnitId: input.orgUnitId },
      });

      return { ok: true, overrideCategoryId: input.categoryId } as const;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (isMembershipAdapterWriteConflict(error) || (error instanceof Prisma.PrismaClientKnownRequestError && ["P2025", "P2034"].includes(error.code))) {
      return { ok: false, status: 409, error: "Die Teamzuordnung oder der Vorschlag wurde geändert. Bitte neu laden." } as const;
    }
    throw error;
  }
}

