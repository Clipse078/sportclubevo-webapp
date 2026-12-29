/**
 * lib/tournaments/queries.ts
 *
 * Tenant-scoped read access to canonical `Event` rows with
 * `type: "TOURNAMENT"`. This is the single place TournamentCenter code
 * queries the database — no other module should filter Event by
 * `type: "TOURNAMENT"` with ad-hoc tenant scoping.
 *
 * Security invariant: every query is scoped by `tenantId` AND
 * `type: "TOURNAMENT"`, so a cross-tenant id — or an id belonging to a
 * MATCH/TRAINING/OTHER event — never resolves here.
 */

import { memberEventReviewStageWhere } from "@/lib/events/member-event-visibility";
import { prisma } from "@/lib/db/prisma";
import { SFV_PROVIDER } from "@/lib/integrations/sfv/season-bridge";
import type { EventStatus, Prisma } from "@prisma/client";

/** Shared team reference select — mirrors TournamentTeamReference. */
const teamReferenceSelect = {
  id: true,
  name: true,
  slug: true,
  category: true,
  genderGroup: true,
  ageGroup: true,
} as const;

/** Shared FacilityResource(+Facility) reference select — mirrors TournamentFacilityResourceFields. */
const facilityResourceReferenceSelect = {
  id: true,
  code: true,
  name: true,
  type: true,
  facilityId: true,
  facility: { select: { name: true } },
} as const;

export const tournamentEventSelect = {
  id: true,
  tenantId: true,
  seasonId: true,
  teamId: true,
  teamSeasonId: true,
  title: true,
  description: true,
  status: true,
  source: true,
  reviewStage: true,
  startAt: true,
  endAt: true,
  meetingTime: true,
  location: true,
  organizerName: true,
  competitionLabel: true,
  resultLabel: true,
  remarks: true,
  homeAway: true,
  websiteVisible: true,
  infoboardVisible: true,
  homepageVisible: true,
  wochenplanVisible: true,
  teamPageVisible: true,
  createdAt: true,
  updatedAt: true,
  participationResponseDueAt: true,
  participationReminder1At: true,
  participationReminder2At: true,
  participationReminder1PresetKey: true,
  participationReminder2PresetKey: true,
  season: {
    select: {
      id: true,
      key: true,
      name: true,
    },
  },
  team: {
    select: teamReferenceSelect,
  },
  // TOURNAMENTCENTER-01B — canonical multi-team participation and
  // tournament-level facility allocations. See lib/tournaments/types.ts /
  // tournament-service.ts for the DTO mapping.
  tournamentParticipants: {
    orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      eventId: true,
      teamId: true,
      externalTeamId: true,
      externalClubId: true,
      displayName: true,
      manualLabel: true,
      displayOrder: true,
      createdAt: true,
      updatedAt: true,
      team: { select: teamReferenceSelect },
      externalTeam: {
        select: {
          id: true,
          name: true,
          shortName: true,
          categoryLabel: true,
          logoUrl: true,
          providerMappings: {
            where: { provider: SFV_PROVIDER },
            select: { providerClubId: true },
          },
          externalClub: {
            select: {
              id: true,
              name: true,
              shortName: true,
              alternativeName: true,
              logoUrl: true,
            },
          },
        },
      },
      externalClub: {
        select: {
          id: true,
          name: true,
          shortName: true,
          alternativeName: true,
          logoUrl: true,
          providerMappings: {
            where: { provider: SFV_PROVIDER },
            select: { providerClubId: true },
          },
        },
      },
      dressingRoomAllocations: {
        orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
        select: {
          id: true,
          notes: true,
          displayOrder: true,
          facilityResource: { select: facilityResourceReferenceSelect },
        },
      },
    },
  },
  tournamentResourceAllocations: {
    orderBy: [{ displayOrder: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      notes: true,
      displayOrder: true,
      facilityResource: { select: facilityResourceReferenceSelect },
    },
  },
  // `satisfies` (not `as const`) — the nested `orderBy` arrays above must
  // stay ordinary mutable arrays to match Prisma's *OrderByWithRelationInput[]
  // types; `as const` on this outer object would make them readonly tuples
  // and fail to typecheck, while still validating every field/literal
  // against the real Prisma.EventSelect shape.
} satisfies Prisma.EventSelect;

export type TournamentEventRow = NonNullable<
  Awaited<ReturnType<typeof findTournamentEventById>>
>;

export function findTournamentEventById(tenantId: string, tournamentId: string) {
  return prisma.event.findFirst({
    where: { id: tournamentId, tenantId, type: "TOURNAMENT" },
    select: tournamentEventSelect,
  });
}

export type TournamentEventsQueryFilter = {
  status?: EventStatus[];
  overlapsWindow?: { from: Date; to: Date };
};

function tournamentEventsWhere(
  tenantId: string,
  filter: TournamentEventsQueryFilter,
): Prisma.EventWhereInput {
  const { status, overlapsWindow } = filter;
  return {
    tenantId,
    type: "TOURNAMENT",
    ...(status && status.length > 0 ? { status: { in: status } } : {}),
    ...(overlapsWindow
      ? {
          startAt: { lt: overlapsWindow.to },
          OR: [
            { endAt: { gt: overlapsWindow.from } },
            { endAt: null, startAt: { gte: overlapsWindow.from } },
          ],
        }
      : {}),
  };
}

export function findAllTournamentEvents(
  tenantId: string,
  filter: TournamentEventsQueryFilter = {},
) {
  return prisma.event.findMany({
    where: tournamentEventsWhere(tenantId, filter),
    orderBy: [{ startAt: "asc" }, { id: "asc" }],
    select: tournamentEventSelect,
  });
}

/**
 * Canonical foundation for future public-team next-tournament controls.
 * This does not expose a public API; it returns the earliest public-safe
 * future tournament owned by the exact tenant + TeamSeason pair.
 */
export function findNextTournamentEventForTeamSeason(
  tenantId: string,
  teamSeasonId: string,
  now: Date = new Date(),
) {
  return prisma.event.findFirst({
    where: {
      tenantId,
      teamSeasonId,
      // Apply ownership before findFirst so a conflicting, earlier row
      // cannot hide the next eligible tournament. Legacy seasons can be null.
      team: { tenantId, teamSeasons: { some: { id: teamSeasonId } } },
      OR: [
        { seasonId: null },
        { season: { teamSeasons: { some: { id: teamSeasonId } } } },
      ],
      teamSeason: {
        status: "ACTIVE", websiteVisible: true, showNextTournament: true,
        team: { tenantId, isActive: true, websiteVisible: true, tenant: { status: "ACTIVE" } },
      },
      type: "TOURNAMENT",
      ...memberEventReviewStageWhere(),
      websiteVisible: true,
      teamPageVisible: true,
      status: {
        in: ["SCHEDULED", "LIVE", "COMPLETED", "POSTPONED"],
      },
      startAt: { gte: now },
    },
    orderBy: [{ startAt: "asc" }, { id: "asc" }],
    select: tournamentEventSelect,
  });
}
