import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { activeRootedOrgUnitWhere } from "@/lib/org/active-unit-tree";
import { readRosterPrimaries, supportsRosterPrimary } from "@/lib/teams/roster-primary";

export type MembershipCategorySuggestion = {
  categoryId: string;
  orgUnitName: string;
};

/**
 * Read-only suggestion from the current, explicitly designated primary team
 * and its unique primary organisation unit. No fallback to old seasons,
 * secondary teams, drafts, inferred types or archived categories.
 */
export async function suggestMembershipCategory(
  tenantId: string,
  personId: string,
): Promise<MembershipCategorySuggestion | null> {
  return prisma.$transaction(async (tx) => {
    const seasons = await tx.season.findMany({
      where: { isActive: true },
      select: { id: true },
      take: 2,
    });
    if (seasons.length !== 1 || !(await supportsRosterPrimary(tx))) return null;

    const seasonId = seasons[0].id;
    const primaries = await readRosterPrimaries(tx, { tenantId, seasonId }, [personId]);
    if (primaries.length !== 1 || !primaries[0].available) return null;

    const teamSeason = await tx.teamSeason.findFirst({
      where: {
        id: primaries[0].teamSeasonId,
        seasonId,
        status: "ACTIVE",
        team: { tenantId, isActive: true, tenant: { status: "ACTIVE" } },
      },
      select: {
        orgUnits: {
          where: { isPrimary: true },
          select: { tenantId: true, orgUnitId: true },
          take: 2,
        },
      },
    });
    const placements = teamSeason?.orgUnits ?? [];
    if (placements.length !== 1 || placements[0].tenantId !== tenantId) return null;

    const unit = await tx.orgUnit.findFirst({
      where: {
        id: placements[0].orgUnitId,
        ...activeRootedOrgUnitWhere(tenantId),
        defaultMembershipCategory: { is: { tenantId, archivedAt: null } },
      },
      select: { name: true, defaultMembershipCategoryId: true },
    });
    return unit?.defaultMembershipCategoryId
      ? { categoryId: unit.defaultMembershipCategoryId, orgUnitName: unit.name }
      : null;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
