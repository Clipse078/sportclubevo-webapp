import "server-only";
import { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import { readPrimaryTeamMembershipPlacement } from "./team-placement-membership-default";
import { membershipDateKey, parseMembershipDay } from "./membership-validation";
import { readRosterPrimaries, supportsRosterPrimary } from "@/lib/teams/roster-primary";

export type MembershipCategorySuggestion = {
  categoryId: string;
  orgUnitName: string;
  source: "organisation" | "team";
};

/**
 * Read-only suggestion from the current, explicitly designated primary team
 * and its unique primary organisation unit. No fallback to old seasons,
 * secondary teams, drafts, inferred types or archived categories.
 */
export async function suggestMembershipCategory(
  tenantId: string,
  personId: string,
  effectiveDay?: string,
): Promise<MembershipCategorySuggestion | null> {
  if (effectiveDay !== undefined && !parseMembershipDay(effectiveDay)) return null;
  return prisma.$transaction(async (tx) => {
    const seasons = await tx.season.findMany({
      where: { isActive: true },
      select: { id: true, startDate:true, endDate:true },
      take: 2,
    });
    if (seasons.length !== 1) return null;
    if (effectiveDay && (effectiveDay < membershipDateKey(seasons[0].startDate) || effectiveDay > membershipDateKey(seasons[0].endDate))) return null;
    if (!(await supportsRosterPrimary(tx))) return null;

    const seasonId = seasons[0].id;
    const primaries = await readRosterPrimaries(tx, { tenantId, seasonId }, [personId]);
    if (primaries.length !== 1 || !primaries[0].available) return null;

    const context = await readPrimaryTeamMembershipPlacement(tx, {
      tenantId, teamId: primaries[0].teamId, teamSeasonId: primaries[0].teamSeasonId,
    });
    if (!context) return null;

    const { placement, unit } = context;
    if (placement.membershipCategoryOverrideId) {
      const category = await tx.membershipCategory.findFirst({
        where: { id: placement.membershipCategoryOverrideId, tenantId, archivedAt: null },
        select: { id: true },
      });
      return category ? { categoryId: category.id, orgUnitName: unit.name, source: "team" } : null;
    }

    const inherited = unit.defaultMembershipCategory;
    return inherited && inherited.archivedAt === null
      ? { categoryId: inherited.id, orgUnitName: unit.name, source: "organisation" }
      : null;
  }, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead });
}
