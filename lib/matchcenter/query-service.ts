import { personalMatchSourceProof } from "./personal-match-source-proof";
import { isKnownKickoffForMatch } from "@/lib/match/kickoff-semantics";
import {
  matchTimingToOperationalInput,
  resolveMatchOperationalInterval,
} from "@/lib/match/resolve-match-operational-interval";
import type { TenantMatchOperationalPolicyResolved } from "@/lib/match/tenant-operational-policy-service";
import { resolveLongTeamName } from "@/lib/teams/team-naming";
import { resolveExternalClubLogoUrl, resolveExternalTeamLogoUrl } from "@/lib/club-directory/logo";
import {
  CANONICAL_EXTERNAL_TEAM_PROVIDER_MAPPING_SELECT,
  EMPTY_MATCH_EXTERNAL_CREST_RESOLUTION_CONTEXT,
  loadMatchExternalCrestResolutionContext,
  resolveMatchExternalCrestUrl,
  type MatchExternalCrestResolutionContext,
  type MatchExternalTeamLogoRecord,
} from "@/lib/sporting-data/match-external-crest-resolution";
import type {
  MatchcenterDetailInput,
  MatchcenterListInput,
  MatchcenterMatchDetail,
  MatchcenterMatchSummary,
  MatchcenterSide,
  MatchcenterTeamReference,
} from "./types";

import {
  MATCHCENTER_DEFAULT_FUTURE_DAYS,
  MATCHCENTER_DEFAULT_LIMIT,
  MATCHCENTER_DEFAULT_PAST_DAYS,
  MATCHCENTER_MAX_LIMIT,
  MATCHCENTER_MAX_WINDOW_DAYS,
} from "./query-limits";

export {
  MATCHCENTER_DEFAULT_FUTURE_DAYS,
  MATCHCENTER_DEFAULT_LIMIT,
  MATCHCENTER_DEFAULT_PAST_DAYS,
  MATCHCENTER_MAX_LIMIT,
  MATCHCENTER_MAX_WINDOW_DAYS,
} from "./query-limits";

const DAY_IN_MILLISECONDS = 24 * 60 * 60 * 1000;

interface MatchcenterTeamRecord {
  id: string;
  name: string;
  shortName?: string | null;
  alternativeName?: string | null;
}

/**
 * CLUB-DIRECTORY-02 — canonical Club Directory ExternalTeam record, as
 * consumed from MatchExternalMapping.homeExternalTeam / awayExternalTeam.
 * Reuses the canonical ExternalClub/ExternalTeam directory (CLUB-DIRECTORY-01)
 * rather than introducing a second opponent representation.
 */
interface MatchcenterExternalTeamRecord extends MatchExternalTeamLogoRecord {
  id: string;
  name: string;
  shortName: string | null;
  alternativeName: string | null;
  logoUrl: string | null;
  externalClub: {
    id: string;
    logoUrl: string | null;
  };
  providerMappings?: ReadonlyArray<{ providerClubId: number | null }>;
}

interface MatchcenterMappingRecord {
  id?: string;
  tenantId?: string;
  updatedAt?: Date;
  provider: string;
  externalMatchId: number;
  externalSeasonId: number;
  matchNumber: number | null;
  providerHomeTeamId: number;
  providerAwayTeamId: number;
  providerHomeTeamName: string | null;
  providerAwayTeamName: string | null;
  homeTeamId: string | null;
  awayTeamId: string | null;
  providerMatchState: number | null;
  providerMatchStateName: string | null;
  scoreHome: number | null;
  scoreAway: number | null;
  providerLeagueId: number | null;
  providerLeagueName: string | null;
  providerDivisionId: number | null;
  providerDivisionName: string | null;
  providerRoundNbr: number | null;
  providerOrganisationId: number | null;
  providerPlaygroundId: number | null;
  providerVenueName: string | null;
  providerSeasonName: string | null;
  lastSyncedAt: Date;
  detailSyncedAt: Date | null;
  homeTeam: MatchcenterTeamRecord | null;
  awayTeam: MatchcenterTeamRecord | null;
  /** CLUB-DIRECTORY-02: canonical Club Directory identity for external sides. */
  homeExternalTeam?: MatchcenterExternalTeamRecord | null;
  awayExternalTeam?: MatchcenterExternalTeamRecord | null;
}

interface MatchcenterExternalClubRecord {
  id: string;
  name: string;
  shortName: string | null;
  alternativeName: string | null;
  logoUrl: string | null;
}

interface MatchcenterEventRecord {
  updatedAt?: Date;
  id: string;
  tenantId: string | null;
  seasonId: string | null;
  teamId: string | null;
  teamSeasonId: string | null;
  type: string;
  source: string;
  status: string;
  reviewStage: string;
  reviewRequestedAt: Date | null;
  reviewedAt: Date | null;
  publishedAt: Date | null;
  reviewNotes: string | null;
  title: string;
  description: string | null;
  location: string | null;
  startAt: Date;
  endAt: Date | null;
  operationalEndAtOverride: Date | null;
  externalSource: string | null;
  externalSourceId: string | null;
  lastSyncedAt: Date | null;
  opponentName: string | null;
  opponentExternalClubId: string | null;
  organizerName: string | null;
  competitionLabel: string | null;
  homeAway: string | null;
  resultLabel: string | null;
  intermediateResultLabel: string | null;
  meetingTime: Date | null;
  websiteVisible: boolean;
  infoboardVisible: boolean;
  homepageVisible: boolean;
  wochenplanVisible: boolean;
  trainingsplanVisible: boolean;
  teamPageVisible: boolean;
  remarks: string | null;
  pitchCode: string | null;
  homeDressingRoomCode: string | null;
  awayDressingRoomCode: string | null;
  participationResponseDueAt: Date | null;
  participationReminder1At: Date | null;
  participationReminder2At: Date | null;
  participationReminder1PresetKey: string | null;
  participationReminder2PresetKey: string | null;
  team: MatchcenterTeamRecord | null;
  opponentExternalClub: MatchcenterExternalClubRecord | null;
  matchExternalMapping: MatchcenterMappingRecord | null;
}

interface MatchcenterEventDelegate {
  findMany(args: object): Promise<MatchcenterEventRecord[]>;
  findFirst(args: object): Promise<MatchcenterEventRecord | null>;
  count(args: object): Promise<number>;
}

export type MatchcenterListPageResult = {
  items: MatchcenterMatchSummary[];
  total: number;
  hasMore: boolean;
  skip: number;
  limit: number;
};

export type MatchcenterScheduleAnchor = {
  id: string;
  startAt: Date;
};

export interface MatchcenterQueryDatabase {
  event: MatchcenterEventDelegate;
}

const matchcenterRelations = {
  team: {
    select: {
      id: true,
      name: true,
      shortName: true,
      alternativeName: true,
    },
  },
  matchExternalMapping: {
    include: {
      homeTeam: {
        select: {
          id: true,
          name: true,
          shortName: true,
          alternativeName: true,
        },
      },
      awayTeam: {
        select: {
          id: true,
          name: true,
          shortName: true,
          alternativeName: true,
        },
      },
      // CLUB-DIRECTORY-02: canonical Club Directory identity for external sides.
      homeExternalTeam: {
        select: {
          id: true,
          name: true,
          shortName: true,
          alternativeName: true,
          logoUrl: true,
          externalClub: { select: { id: true, logoUrl: true } },
          providerMappings: CANONICAL_EXTERNAL_TEAM_PROVIDER_MAPPING_SELECT,
        },
      },
      awayExternalTeam: {
        select: {
          id: true,
          name: true,
          shortName: true,
          alternativeName: true,
          logoUrl: true,
          externalClub: { select: { id: true, logoUrl: true } },
          providerMappings: CANONICAL_EXTERNAL_TEAM_PROVIDER_MAPPING_SELECT,
        },
      },
    },
  },
  opponentExternalClub: {
    select: {
      id: true,
      name: true,
      shortName: true,
      alternativeName: true,
      logoUrl: true,
    },
  },
} as const;

function requireIdentifier(value: string, fieldName: string): string {
  const normalized = value.trim();

  if (normalized.length === 0) {
    throw new Error(`${fieldName} is required.`);
  }

  return normalized;
}

function resolveListWindow(input: MatchcenterListInput): {
  from: Date;
  to: Date;
  limit: number;
  skip: number;
  enforceMaxWindow: boolean;
} {
  const now = input.now ?? new Date();
  const from =
    input.from ??
    new Date(
      now.getTime() -
        MATCHCENTER_DEFAULT_PAST_DAYS * DAY_IN_MILLISECONDS,
    );
  const to =
    input.to ??
    new Date(
      now.getTime() +
        MATCHCENTER_DEFAULT_FUTURE_DAYS * DAY_IN_MILLISECONDS,
    );
  const limit = input.limit ?? MATCHCENTER_DEFAULT_LIMIT;
  const skip = input.skip ?? 0;
  const enforceMaxWindow = input.enforceMaxWindow !== false;

  if (
    Number.isNaN(from.getTime()) ||
    Number.isNaN(to.getTime())
  ) {
    throw new Error("Matchcenter date range contains an invalid date.");
  }

  if (from >= to) {
    throw new Error(
      "Matchcenter date range requires from to be earlier than to.",
    );
  }

  const windowDays =
    (to.getTime() - from.getTime()) / DAY_IN_MILLISECONDS;

  if (enforceMaxWindow && windowDays > MATCHCENTER_MAX_WINDOW_DAYS) {
    throw new Error(
      `Matchcenter date range cannot exceed ${MATCHCENTER_MAX_WINDOW_DAYS} days.`,
    );
  }

  if (
    !Number.isInteger(limit) ||
    limit < 1 ||
    limit > MATCHCENTER_MAX_LIMIT
  ) {
    throw new Error(
      `Matchcenter limit must be between 1 and ${MATCHCENTER_MAX_LIMIT}.`,
    );
  }

  if (!Number.isInteger(skip) || skip < 0) {
    throw new Error("Matchcenter skip must be a non-negative integer.");
  }

  return {
    from,
    to,
    limit,
    skip,
    enforceMaxWindow,
  };
}

function buildMatchListWhere(
  tenantId: string,
  window: { from: Date; to: Date },
): Record<string, unknown> {
  return {
    tenantId,
    type: "MATCH",
    startAt: {
      gte: window.from,
      lte: window.to,
    },
  };
}

function normalizeHomeAway(value: string | null): string | null {
  return value?.trim().toUpperCase() ?? null;
}

function toTeamReference(
  team: MatchcenterTeamRecord | null,
): MatchcenterTeamReference | null {
  if (team === null) {
    return null;
  }

  return {
    id: team.id,
    name: team.name,
    shortName: team.shortName ?? null,
    alternativeName: team.alternativeName ?? null,
  };
}

/**
 * CLUB-DIRECTORY-02 — canonical Club Directory identity for one side, as
 * consumed by createSide below. Structurally distinct from
 * MatchcenterTeamReference (tenant Team) — never conflated with it.
 */
type MatchcenterExternalTeamReference = {
  id: string;
  clubId: string;
  name: string;
  shortName: string | null;
  alternativeName: string | null;
  logoUrl: string | null;
};

function toExternalTeamReference(
  team: MatchcenterExternalTeamRecord | null | undefined,
): MatchcenterExternalTeamReference | null {
  if (team === null || team === undefined) {
    return null;
  }

  return {
    id: team.id,
    clubId: team.externalClub.id,
    name: team.name,
    shortName: team.shortName,
    alternativeName: team.alternativeName,
    logoUrl: resolveExternalTeamLogoUrl(team, team.externalClub),
  };
}

type MatchcenterExternalClubReference = {
  id: string;
  name: string;
  shortName: string | null;
  alternativeName: string | null;
  logoUrl: string | null;
};

function toExternalClubReference(
  club: MatchcenterExternalClubRecord | null | undefined,
): MatchcenterExternalClubReference | null {
  if (club === null || club === undefined) {
    return null;
  }

  return {
    id: club.id,
    name: club.name,
    shortName: club.shortName,
    alternativeName: club.alternativeName,
    logoUrl: resolveExternalClubLogoUrl(club),
  };
}

function createSide(input: {
  providerTeamId: number | null;
  providerTeamName: string | null;
  canonicalTeam: MatchcenterTeamReference | null;
  /**
   * CLUB-DIRECTORY-02: canonical Club Directory identity, when this side is
   * an external opponent resolved/discovered via SFV sync (or manually
   * linked). Never set alongside canonicalTeam — a side is either the
   * tenant's own team or a Club Directory opponent, never both.
   */
  canonicalExternalTeam: MatchcenterExternalTeamReference | null;
  externalTeamSource: MatchcenterExternalTeamRecord | null;
  /**
   * MATCHCENTER-CANONICAL-OPPONENT-01B: canonical Club Directory guest-club
   * identity for manually created matches without MatchExternalMapping.
   * Never set alongside canonicalExternalTeam.
   */
  canonicalExternalClub: MatchcenterExternalClubReference | null;
  fallbackName: string;
  isOwnTeam: boolean;
  crestContext: MatchExternalCrestResolutionContext;
}): MatchcenterSide {
  const fallbackName = input.fallbackName.trim();

  const resolvedName = input.canonicalExternalClub && input.canonicalExternalTeam === null
    ? fallbackName
    : resolveLongTeamName({
        teamName: input.canonicalTeam?.name ?? input.canonicalExternalTeam?.name ?? null,
        teamAlternativeName:
          input.canonicalTeam?.alternativeName ??
          input.canonicalExternalTeam?.alternativeName ??
          null,
        providerTeamName: input.providerTeamName,
      });

  return {
    providerTeamId: input.providerTeamId,
    providerTeamName: input.providerTeamName,
    canonicalTeamId: input.canonicalTeam?.id ?? null,
    canonicalTeamName: input.canonicalTeam?.name ?? null,
    canonicalTeamShortName: input.canonicalTeam?.shortName ?? null,
    canonicalTeamAlternativeName:
      input.canonicalTeam?.alternativeName ?? null,
    canonicalExternalTeamId: input.canonicalExternalTeam?.id ?? null,
    canonicalExternalClubId:
      input.canonicalExternalTeam?.clubId ?? input.canonicalExternalClub?.id ?? null,
    canonicalExternalTeamName: input.canonicalExternalTeam?.name ?? null,
    canonicalExternalTeamShortName: input.canonicalExternalTeam?.shortName ?? null,
    canonicalExternalTeamAlternativeName:
      input.canonicalExternalTeam?.alternativeName ?? null,
    externalLogoUrl: input.canonicalTeam
      ? null
      : resolveMatchExternalCrestUrl({
          externalTeam: input.externalTeamSource,
          externalClub: input.canonicalExternalClub,
          providerTeamId: input.providerTeamId,
          providerTeamName: input.providerTeamName,
          context: input.crestContext,
        }),
    displayName: resolvedName || fallbackName || "Unknown team",
    resolution:
      input.canonicalTeam === null
        ? "UNRESOLVED"
        : "RESOLVED",
    isOwnTeam: input.isOwnTeam,
  };
}

function resolveSides(
  event: MatchcenterEventRecord,
  crestContext: MatchExternalCrestResolutionContext,
): {
  home: MatchcenterSide;
  away: MatchcenterSide;
} {
  const mapping = event.matchExternalMapping;

  if (mapping !== null) {
    const homeTeam = toTeamReference(mapping.homeTeam);
    const awayTeam = toTeamReference(mapping.awayTeam);
    const homeExternalTeam = toExternalTeamReference(mapping.homeExternalTeam);
    const awayExternalTeam = toExternalTeamReference(mapping.awayExternalTeam);

    return {
      home: createSide({
        providerTeamId: mapping.providerHomeTeamId,
        providerTeamName: mapping.providerHomeTeamName,
        canonicalTeam: homeTeam,
        canonicalExternalTeam: homeExternalTeam,
        externalTeamSource: mapping.homeExternalTeam ?? null,
        canonicalExternalClub: null,
        fallbackName:
          normalizeHomeAway(event.homeAway) === "AWAY"
            ? event.opponentName ?? "Home team"
            : event.team?.name ?? event.title,
        isOwnTeam: homeTeam !== null,
        crestContext,
      }),
      away: createSide({
        providerTeamId: mapping.providerAwayTeamId,
        providerTeamName: mapping.providerAwayTeamName,
        canonicalTeam: awayTeam,
        canonicalExternalTeam: awayExternalTeam,
        externalTeamSource: mapping.awayExternalTeam ?? null,
        canonicalExternalClub: null,
        fallbackName:
          normalizeHomeAway(event.homeAway) === "HOME"
            ? event.opponentName ?? "Away team"
            : event.team?.name ?? event.title,
        isOwnTeam: awayTeam !== null,
        crestContext,
      }),
    };
  }

  const eventTeam = toTeamReference(event.team);
  const homeAway = normalizeHomeAway(event.homeAway);
  const ownTeamIsAway = homeAway === "AWAY";
  const opponentExternalClub = toExternalClubReference(event.opponentExternalClub);
  const opponentFallbackName = event.opponentName ?? opponentExternalClub?.name ?? (ownTeamIsAway ? "Home team" : "Away team");

  return {
    home: createSide({
      providerTeamId: null,
      providerTeamName: null,
      canonicalTeam: ownTeamIsAway ? null : eventTeam,
      canonicalExternalTeam: null,
      externalTeamSource: null,
      canonicalExternalClub: ownTeamIsAway ? opponentExternalClub : null,
      fallbackName: ownTeamIsAway
        ? opponentFallbackName
        : event.team?.name ?? event.title,
      isOwnTeam: !ownTeamIsAway && eventTeam !== null,
      crestContext,
    }),
    away: createSide({
      providerTeamId: null,
      providerTeamName: null,
      canonicalTeam: ownTeamIsAway ? eventTeam : null,
      canonicalExternalTeam: null,
      externalTeamSource: null,
      canonicalExternalClub: ownTeamIsAway ? null : opponentExternalClub,
      fallbackName: ownTeamIsAway
        ? event.team?.name ?? event.title
        : opponentFallbackName,
      isOwnTeam: ownTeamIsAway && eventTeam !== null,
      crestContext,
    }),
  };
}

function toSummary(
  event: MatchcenterEventRecord,
  matchOperationalPolicy: TenantMatchOperationalPolicyResolved | undefined,
  crestContext: MatchExternalCrestResolutionContext,
  includeProgrammeScopeProof = false,
): MatchcenterMatchSummary {
  if (event.tenantId === null) {
    throw new Error(
      `Matchcenter event ${event.id} has no tenantId.`,
    );
  }

  const mapping = event.matchExternalMapping;
  const sides = resolveSides(event, crestContext);
  const kickoffKnown = isKnownKickoffForMatch({
    startAt: event.startAt,
    eventSource: event.source,
  });
  const operationalInterval = resolveMatchOperationalInterval(
    matchTimingToOperationalInput(
      {
        startAt: event.startAt,
        endAt: event.endAt,
        operationalEndAtOverride: event.operationalEndAtOverride,
        kickoffKnown,
      },
      matchOperationalPolicy,
    ),
  );

  return {
    id: event.id,
    ...(includeProgrammeScopeProof ? { programmeScopeProof: personalMatchSourceProof(event) } : {}),
    tenantId: event.tenantId,
    teamId: event.teamId,
    teamSeasonId: event.teamSeasonId,
    seasonId: event.seasonId,
    type: "MATCH",
    title: event.title,
    description: event.description,
    status: event.status,
    startAt: event.startAt,
    kickoffKnown,
    endAt: event.endAt,
    operationalEndAtOverride: event.operationalEndAtOverride,
    operationalEndAt: operationalInterval.endAt,
    location: event.location,
    competitionLabel: event.competitionLabel,
    homeAway: event.homeAway,
    resultLabel: event.resultLabel,
    intermediateResultLabel:
      event.intermediateResultLabel,
    scoreHome: mapping?.scoreHome ?? null,
    scoreAway: mapping?.scoreAway ?? null,
    home: sides.home,
    away: sides.away,
    source: {
      eventSource: event.source,
      externalSource: event.externalSource,
      externalSourceId: event.externalSourceId,
      provider: mapping?.provider ?? null,
      externalMatchId:
        mapping?.externalMatchId ?? null,
      externalSeasonId:
        mapping?.externalSeasonId ?? null,
      matchNumber: mapping?.matchNumber ?? null,
    },
    synchronization: {
      eventLastSyncedAt: event.lastSyncedAt,
      mappingLastSyncedAt:
        mapping?.lastSyncedAt ?? null,
      detailSyncedAt:
        mapping?.detailSyncedAt ?? null,
      providerMatchState:
        mapping?.providerMatchState ?? null,
      providerMatchStateName:
        mapping?.providerMatchStateName ?? null,
    },
    operational: {
      pitchCode: event.pitchCode,
      homeDressingRoomCode:
        event.homeDressingRoomCode,
      awayDressingRoomCode:
        event.awayDressingRoomCode,
      meetingTime: event.meetingTime,
      remarks: event.remarks,
    },
    visibility: {
      websiteVisible: event.websiteVisible,
      infoboardVisible: event.infoboardVisible,
      homepageVisible: event.homepageVisible,
      wochenplanVisible: event.wochenplanVisible,
      trainingsplanVisible:
        event.trainingsplanVisible,
      teamPageVisible: event.teamPageVisible,
    },
    reviewStage: event.reviewStage,
    publishedAt: event.publishedAt,
    participationResponseDueAt: event.participationResponseDueAt ?? null,
    participationReminder1At: event.participationReminder1At ?? null,
    participationReminder2At: event.participationReminder2At ?? null,
    participationReminder1PresetKey: event.participationReminder1PresetKey ?? null,
    participationReminder2PresetKey: event.participationReminder2PresetKey ?? null,
  };
}

function toDetail(
  event: MatchcenterEventRecord,
  matchOperationalPolicy: TenantMatchOperationalPolicyResolved | undefined,
  crestContext: MatchExternalCrestResolutionContext,
): MatchcenterMatchDetail {
  const summary = toSummary(event, matchOperationalPolicy, crestContext);
  const mapping = event.matchExternalMapping;

  return {
    ...summary,
    organizerName: event.organizerName,
    reviewRequestedAt: event.reviewRequestedAt,
    reviewedAt: event.reviewedAt,
    reviewNotes: event.reviewNotes,
    providerLeagueId:
      mapping?.providerLeagueId ?? null,
    providerLeagueName:
      mapping?.providerLeagueName ?? null,
    providerDivisionId:
      mapping?.providerDivisionId ?? null,
    providerDivisionName:
      mapping?.providerDivisionName ?? null,
    providerRoundNumber:
      mapping?.providerRoundNbr ?? null,
    providerOrganisationId:
      mapping?.providerOrganisationId ?? null,
    providerPlaygroundId:
      mapping?.providerPlaygroundId ?? null,
    providerVenueName:
      mapping?.providerVenueName ?? null,
    providerSeasonName:
      mapping?.providerSeasonName ?? null,
  };
}

export async function countMatchcenterMatches(
  database: MatchcenterQueryDatabase,
  input: MatchcenterListInput,
): Promise<number> {
  const tenantId = requireIdentifier(input.tenantId, "tenantId");
  const window = resolveListWindow(input);
  return database.event.count({
    where: buildMatchListWhere(tenantId, window),
  });
}

export async function listMatchcenterScheduleAnchors(
  database: MatchcenterQueryDatabase,
  input: MatchcenterListInput,
): Promise<MatchcenterScheduleAnchor[]> {
  const tenantId = requireIdentifier(input.tenantId, "tenantId");
  const window = resolveListWindow(input);
  const rows = await database.event.findMany({
    where: buildMatchListWhere(tenantId, window),
    select: {
      id: true,
      startAt: true,
    },
    orderBy: [{ startAt: "asc" }, { id: "asc" }],
  });
  return rows;
}

export async function listMatchcenterMatchesPage(
  database: MatchcenterQueryDatabase,
  input: MatchcenterListInput,
): Promise<MatchcenterListPageResult> {
  const tenantId = requireIdentifier(input.tenantId, "tenantId");
  const window = resolveListWindow(input);

  const policyPromise =
    input.matchOperationalPolicy != null
      ? Promise.resolve(input.matchOperationalPolicy)
      : (input.matchOperationalPolicyPromise ??
        Promise.resolve(input.matchOperationalPolicy));

  const where = buildMatchListWhere(tenantId, window);

  const [events, matchOperationalPolicy, total] = await Promise.all([
    database.event.findMany({
      where,
      include: matchcenterRelations,
      orderBy: [{ startAt: "asc" }, { id: "asc" }],
      skip: window.skip,
      take: window.limit,
    }),
    policyPromise,
    database.event.count({ where }),
  ]);

  const crestContext =
    events.length > 0
      ? await loadMatchExternalCrestResolutionContext({
          tenantId,
          events,
        })
      : EMPTY_MATCH_EXTERNAL_CREST_RESOLUTION_CONTEXT;

  const items = events.map((event) =>
    toSummary(event, matchOperationalPolicy, crestContext, input.includeProgrammeScopeProof),
  );

  return {
    items,
    total,
    hasMore: window.skip + items.length < total,
    skip: window.skip,
    limit: window.limit,
  };
}

export async function listMatchcenterMatches(
  database: MatchcenterQueryDatabase,
  input: MatchcenterListInput,
): Promise<MatchcenterMatchSummary[]> {
  const page = await listMatchcenterMatchesPage(database, input);
  return page.items;
}

export async function getMatchcenterMatchDetail(
  database: MatchcenterQueryDatabase,
  input: MatchcenterDetailInput & {
    matchOperationalPolicy?: TenantMatchOperationalPolicyResolved;
  },
): Promise<MatchcenterMatchDetail | null> {
  const tenantId = requireIdentifier(
    input.tenantId,
    "tenantId",
  );
  const eventId = requireIdentifier(
    input.eventId,
    "eventId",
  );

  const event = await database.event.findFirst({
    where: {
      id: eventId,
      tenantId,
      type: "MATCH",
    },
    include: matchcenterRelations,
  });

  if (event === null) {
    return null;
  }

  const crestContext = await loadMatchExternalCrestResolutionContext({
    tenantId,
    events: [event],
  });

  return toDetail(event, input.matchOperationalPolicy, crestContext);
}
