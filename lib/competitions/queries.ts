/**
 * lib/competitions/queries.ts
 *
 * Read-only query layer for the Competition canonical module.
 *
 * All queries are tenant-scoped. tenantId must come from a trusted session
 * context — never from caller-supplied input.
 *
 * Architecture invariants:
 *   - No writes. No side effects beyond Prisma reads.
 *   - Results are plain serializable objects (CompetitionDto / CompetitionListItem).
 *   - All queries scope by tenantId first.
 */

import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/db/prisma";
import type { CompetitionDto, CompetitionListItem, CompetitionFilterParams } from "./dto";

// ── Mapping helpers ────────────────────────────────────────────────────────────

function toDto(row: {
  id: string;
  tenantId: string;
  provider: string;
  externalCompetitionId: number | null;
  externalSeasonId: number | null;
  officialName: string;
  shortName: string | null;
  groupName: string | null;
  competitionType: string;
  gender: string | null;
  ageCategory: string | null;
  isArchived: boolean;
  lastSyncedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): CompetitionDto {
  return {
    id: row.id,
    tenantId: row.tenantId,
    provider: row.provider,
    externalCompetitionId: row.externalCompetitionId,
    externalSeasonId: row.externalSeasonId,
    officialName: row.officialName,
    shortName: row.shortName,
    groupName: row.groupName,
    competitionType: row.competitionType as CompetitionDto["competitionType"],
    gender: row.gender as CompetitionDto["gender"],
    ageCategory: row.ageCategory,
    isArchived: row.isArchived,
    lastSyncedAt: row.lastSyncedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

// ── Queries ────────────────────────────────────────────────────────────────────

/**
 * Returns a single Competition by ID, scoped to the given tenant.
 * Returns null when not found or not owned by the tenant.
 */
export async function getCompetitionById(
  tenantId: string,
  competitionId: string,
): Promise<CompetitionDto | null> {
  const row = await prisma.competition.findFirst({
    where: { id: competitionId, tenantId },
  });

  return row ? toDto(row) : null;
}

/**
 * Lists Competitions for a tenant with optional filtering.
 *
 * Default: excludes archived. Set includeArchived = true to include all.
 */
export async function listCompetitions(
  tenantId: string,
  params: CompetitionFilterParams = {},
): Promise<CompetitionListItem[]> {
  const rows = await prisma.competition.findMany({
    where: competitionWhere(tenantId, params),
    orderBy: [{ isArchived: "asc" }, { officialName: "asc" }],
    include: { _count: { select: { teamSeasonCompetitions: true } } },
  });
  return rows.map(toListItem);
}

function competitionWhere(tenantId: string, params: CompetitionFilterParams): Prisma.CompetitionWhereInput {
  const {
    search,
    provider,
    externalSeasonId,
    includeArchived = false,
    competitionType,
    gender,
  } = params;

  return {
    tenantId,
    ...(provider ? { provider } : {}),
    ...(externalSeasonId !== undefined ? { externalSeasonId } : {}),
    ...(!includeArchived ? { isArchived: false } : {}),
    ...(competitionType ? { competitionType } : {}),
    ...(gender ? { gender } : {}),
    ...(search
      ? {
          OR: [
            { officialName: { contains: search, mode: "insensitive" } },
            { shortName: { contains: search, mode: "insensitive" } },
            { groupName: { contains: search, mode: "insensitive" } },
          ],
        }
      : {}),
  };
}

function toListItem(row: Prisma.CompetitionGetPayload<{
    include: { _count: { select: { teamSeasonCompetitions: true } } };
}>): CompetitionListItem {
  return {
    id: row.id,
    tenantId: row.tenantId,
    provider: row.provider,
    externalCompetitionId: row.externalCompetitionId,
    externalSeasonId: row.externalSeasonId,
    officialName: row.officialName,
    shortName: row.shortName,
    groupName: row.groupName,
    competitionType: row.competitionType as CompetitionDto["competitionType"],
    gender: row.gender as CompetitionDto["gender"],
    ageCategory: row.ageCategory,
    isArchived: row.isArchived,
    lastSyncedAt: row.lastSyncedAt?.toISOString() ?? null,
    assignedTeamCount: row._count.teamSeasonCompetitions,
  };
}

const PAGE_SIZE = 25;

/** Admin directory only. Registration selectors retain their complete set.
 * Use the same snapshot so an archive cannot strand the last page. */
export async function getCompetitionDirectoryPage(
  tenantId: string,
  params: CompetitionFilterParams,
  requestedPage: number,
) {
  if (!tenantId?.trim()) throw new Error("Tenant required");
  const where = competitionWhere(tenantId, params);
  return prisma.$transaction(async tx => {
    const totalItems = await tx.competition.count({ where });
    const pageCount = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));
    const page = Number.isSafeInteger(requestedPage) && requestedPage > 0
      ? Math.min(requestedPage, pageCount) : 1;
    const rows = totalItems ? await tx.competition.findMany({
      where,
      orderBy: [{ isArchived: "asc" }, { officialName: "asc" }, { id: "asc" }],
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { _count: { select: {
        teamSeasonCompetitions: { where: { teamSeason: { team: { tenantId } } } },
      } } },
    }) : [];
    return { competitions: rows.map(toListItem), page, pageCount, pageSize: PAGE_SIZE, totalItems };
  }, { isolationLevel: "RepeatableRead" });
}

/**
 * Returns competitions eligible for team registration in a given provider season.
 *
 * When externalSeasonId is provided, returns:
 *   - All non-archived competitions matching that specific season (provider-synced).
 *   - All non-archived manual competitions (externalSeasonId = null), which are
 *     season-agnostic and always eligible.
 *
 * When externalSeasonId is not provided, returns all non-archived competitions
 * for the tenant (both manual and provider-synced across all seasons).
 *
 * This ensures tenants without any provider integration see their manually created
 * competitions regardless of whether a season filter is applied.
 */
export async function getEligibleCompetitions(
  tenantId: string,
  externalSeasonId?: number,
): Promise<CompetitionListItem[]> {
  if (externalSeasonId === undefined) {
    return listCompetitions(tenantId, { includeArchived: false });
  }

  const rows = await prisma.competition.findMany({
    where: {
      tenantId,
      isArchived: false,
      OR: [
        { externalSeasonId },
        { externalSeasonId: null },
      ],
    },
    orderBy: [{ isArchived: "asc" }, { officialName: "asc" }],
    include: {
      _count: {
        select: { teamSeasonCompetitions: true },
      },
    },
  });

  return rows.map((row) => ({
    id: row.id,
    tenantId: row.tenantId,
    provider: row.provider,
    externalCompetitionId: row.externalCompetitionId,
    externalSeasonId: row.externalSeasonId,
    officialName: row.officialName,
    shortName: row.shortName,
    groupName: row.groupName,
    competitionType: row.competitionType as CompetitionListItem["competitionType"],
    gender: row.gender as CompetitionListItem["gender"],
    ageCategory: row.ageCategory,
    isArchived: row.isArchived,
    lastSyncedAt: row.lastSyncedAt?.toISOString() ?? null,
    assignedTeamCount: row._count.teamSeasonCompetitions,
  }));
}

/**
 * Resolves a Competition by provider + external identifiers.
 *
 * Used by Matchcenter to locate the canonical Competition for a provider match.
 * Returns null when no matching competition exists.
 *
 * Resolver is tenant-scoped: the returned competition belongs to the tenant.
 */
export async function resolveCompetitionByProviderIds(
  tenantId: string,
  provider: string,
  externalCompetitionId: number,
  externalSeasonId: number,
): Promise<CompetitionDto | null> {
  const row = await prisma.competition.findUnique({
    where: {
      tenantId_provider_externalCompetitionId_externalSeasonId: {
        tenantId,
        provider,
        externalCompetitionId,
        externalSeasonId,
      },
    },
  });

  return row ? toDto(row) : null;
}
