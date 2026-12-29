import { prisma } from "@/lib/db/prisma";
import { memberEventReviewStageWhere } from "./member-event-visibility";
import { batchGetEventAllocationDisplayForTenant } from "@/lib/facilities/display-helpers";
import { evaluatePublication, INFOBOARD_SUPPORTED_ACTIVITY_TYPES } from "@/lib/publishing/policy/publication-policy";
import { toLocalDateKey } from "@/lib/publishing/time/temporal-grouping";

// ---------------------------------------------------------------------------
// Domain classification constants
//
// These are the authoritative EventType sets for each public domain feed.
// All new endpoints MUST derive their event-type filtering from these constants
// rather than duplicating string literals.
//
// EventType enum: MATCH | TOURNAMENT | TRAINING | OTHER | VACATION_PERIOD
//   - Club events are EventType.OTHER (general club activities not classified as
//     matches, tournaments, or trainings).
//   - VACATION_PERIOD is an administrative planning type and is intentionally
//     excluded from all public website feeds.
// ---------------------------------------------------------------------------

/** EventType values for the /website/club-events feed. */
export const CLUB_EVENT_TYPES: string[] = ["OTHER"];

/** EventType values for the /website/matches feed. */
export const MATCH_EVENT_TYPES: string[] = ["MATCH"];

/** EventType values for the /website/tournaments feed. */
export const TOURNAMENT_EVENT_TYPES: string[] = ["TOURNAMENT"];

/** EventType values for the /website/trainings feed. */
export const TRAINING_EVENT_TYPES: string[] = ["TRAINING"];

// ---------------------------------------------------------------------------
// Timezone
// ---------------------------------------------------------------------------

/** Canonical IANA timezone for all public website date grouping. */
const WEBSITE_TIMEZONE = "Europe/Zurich";

export type PublicEventSurface =
  | "all"
  | "homepage"
  | "wochenplan"
  | "trainingsplan"
  | "team-page"
  | "infoboard";

export type GetPublicEventsInput = {
  surface: PublicEventSurface;
  /**
   * When provided, restricts results to events belonging to this tenant.
   * New website endpoints MUST always supply this. Legacy routes may omit it
   * for backward compatibility (single-tenant fallback path).
   */
  tenantId?: string | null;
  seasonKey?: string | null;
  teamSlug?: string | null;
  dateFrom?: string | null;
  dateTo?: string | null;
  limit?: number | null;
  /**
   * When provided, restricts results to events of the given EventType values.
   * Filtering is applied at the database query level.
   * Use the exported domain constants (MATCH_EVENT_TYPES, TRAINING_EVENT_TYPES,
   * TOURNAMENT_EVENT_TYPES, CLUB_EVENT_TYPES) rather than raw string literals.
   */
  eventTypes?: string[] | null;
  /**
   * Override the upper bound for limit normalisation.
   * The season-scope Wochenplan feed (scope=season) passes SEASON_SCOPE_MAX_LIMIT
   * so that a full season's worth of events can be returned in a single request.
   * Do NOT set this on default/weekly queries.
   */
  maxLimit?: number | null;
};

export type PublicEventItem = {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  type: string;
  source: string;
  status: string;
  startAt: Date;
  endAt: Date | null;
  allDay: boolean;
  opponentName: string | null;
  organizerName: string | null;
  competitionLabel: string | null;
  homeAway: string | null;
  resultLabel: string | null;
  meetingTime: Date | null;
  visibility: {
    website: boolean;
    infoboard: boolean;
    homepage: boolean;
    wochenplan: boolean;
    trainingsplan: boolean;
    teamPage: boolean;
  };
  remarks: string | null;
  /** Allocation codes — null when not assigned. Raw codes, not display labels. */
  pitchCode: string | null;
  homeDressingRoomCode: string | null;
  awayDressingRoomCode: string | null;
  /** Null when the event's Season was deleted (ADMIN-DELETE-SEASON-01-C1). */
  season: {
    id: string;
    key: string;
    name: string;
    startDate: Date;
    endDate: Date;
    isActive: boolean;
  } | null;
  team: {
    id: string;
    name: string;
    slug: string;
    category: string;
    genderGroup: string | null;
    ageGroup: string | null;
  } | null;
};


type PublicEventQueryRow = {
  id: string;
  title: string;
  description: string | null;
  location: string | null;
  type: string;
  source: string;
  status: string;
  startAt: Date;
  endAt: Date | null;
  allDay: boolean;
  opponentName: string | null;
  organizerName: string | null;
  competitionLabel: string | null;
  homeAway: string | null;
  resultLabel: string | null;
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
  /** Null when Event.seasonId was set null by Season deletion (ADMIN-DELETE-SEASON-01-C1). */
  season: {
    id: string;
    key: string;
    name: string;
    startDate: Date;
    endDate: Date;
    isActive: boolean;
  } | null;
  team: {
    id: string;
    name: string;
    slug: string;
    category: string;
    genderGroup: string | null;
    ageGroup: string | null;
  } | null;
};
/**
 * Maximum limit for a single-week/default query.
 * Season-scope queries use SEASON_SCOPE_MAX_LIMIT to cover a full season.
 */
const DEFAULT_MAX_LIMIT = 250;
/** Upper bound for season-scope Wochenplan queries (full active season). */
export const SEASON_SCOPE_MAX_LIMIT = 500;

function normalizeLimit(value?: number | null, max = DEFAULT_MAX_LIMIT) {
  if (!value || Number.isNaN(value)) {
    return 100;
  }

  return Math.max(1, Math.min(max, value));
}

function buildSurfaceWhere(surface: PublicEventSurface): Record<string, unknown> {
  switch (surface) {
    case "homepage":
      // Matches / trainings: websiteVisible only (PUB-02 — homepageVisible does not gate them).
      // Tournaments: websiteVisible plus homepageVisible (Tournament Center channel).
      // Veranstaltungen (OTHER): websiteVisible plus homepageVisible (SCE-EVENTS-01B3).
      return {
        websiteVisible: true,
        AND: [
          {
            OR: [
              { type: { in: ["MATCH", "TRAINING"] } },
              {
                AND: [
                  { type: { in: ["TOURNAMENT", "OTHER"] } },
                  { homepageVisible: true },
                ],
              },
            ],
          },
        ],
      };
    case "wochenplan":
      return { websiteVisible: true, wochenplanVisible: true };
    case "trainingsplan":
      return { websiteVisible: true, trainingsplanVisible: true };
    case "team-page":
      return { websiteVisible: true, teamPageVisible: true };
    case "infoboard":
      // Align legacy public consumers with both canonical Infoboard screens.
      return { infoboardVisible: true };
    case "all":
    default:
      return { websiteVisible: true };
  }
}

function toPublicEventItem(event: PublicEventQueryRow): PublicEventItem {
  return {
    id: event.id,
    title: event.title,
    description: event.description,
    location: event.location,
    type: event.type,
    source: event.source,
    status: event.status,
    startAt: event.startAt,
    endAt: event.endAt,
    allDay: event.allDay ?? false,
    opponentName: event.opponentName,
    organizerName: event.organizerName,
    competitionLabel: event.competitionLabel,
    homeAway: event.homeAway,
    resultLabel: event.resultLabel,
    meetingTime: event.meetingTime,
    visibility: {
      website: event.websiteVisible,
      infoboard: event.infoboardVisible,
      homepage: event.homepageVisible,
      wochenplan: event.wochenplanVisible,
      trainingsplan: event.trainingsplanVisible,
      teamPage: event.teamPageVisible,
    },
    remarks: event.remarks,
    pitchCode: event.pitchCode,
    homeDressingRoomCode: event.homeDressingRoomCode,
    awayDressingRoomCode: event.awayDressingRoomCode,
    season: event.season,
    team: event.team,
  };
}

export async function getPublicEvents(input: GetPublicEventsInput): Promise<PublicEventItem[]> {
  const limit = normalizeLimit(input.limit, input.maxLimit ?? DEFAULT_MAX_LIMIT);

  // Public publication is always tenant-bound. A missing tenant context must
  // fail closed instead of silently widening the query to every tenant.
  const tenantId = input.tenantId;
  if (!tenantId) {
    return [];
  }

  const channel = input.surface === "infoboard"
    ? { infoboardVisible: true } : { websiteVisible: true };
  const publishedSeason = { status: "ACTIVE" as const, ...channel };
  const surfaceWhere = buildSurfaceWhere(input.surface);
  const surfaceAndClauses = Array.isArray(surfaceWhere.AND)
    ? (surfaceWhere.AND as Record<string, unknown>[])
    : [];
  const surfaceFilters = { ...surfaceWhere };
  delete surfaceFilters.AND;

  const where: Record<string, unknown> = {
    ...surfaceFilters,
    tenantId,
    tenant: { status: "ACTIVE" },
    ...memberEventReviewStageWhere(),
    // A malformed historical cross-tenant Event → Team relation must not
    // expose the related Team through a tenant-owned Event.
    AND: [
      ...surfaceAndClauses,
      {
        OR: [
          { teamId: null, teamSeasonId: null },
          { team: {
            tenantId, isActive: true, tenant: { status: "ACTIVE" },
            OR: [
              { teamSeasons: { some: publishedSeason } },
              { teamSeasons: { none: {} }, ...channel },
            ],
          } },
        ],
      },
    ],
    status: {
      in: ["SCHEDULED", "LIVE", "COMPLETED", "POSTPONED"],
    },
  };

  if (input.surface === "infoboard") {
    const types = INFOBOARD_SUPPORTED_ACTIVITY_TYPES.filter(
      (type) => !input.eventTypes?.length || input.eventTypes.includes(type),
    );
    // A caller-supplied type filter may narrow, never widen, this channel.
    if (types.length === 0) return [];
    where.type = { in: types };
    // Pre-filter candidate home matches before applying the exact normalized
    // canonical policy below. Contains also admits legacy padded HOME values.
    (where.AND as Record<string, unknown>[]).push({
      OR: [
        { type: { not: "MATCH" } },
        { type: "MATCH", homeAway: { contains: "HOME", mode: "insensitive" } },
      ],
    });
  } else if (input.eventTypes && input.eventTypes.length > 0) {
    where.type = { in: input.eventTypes };
  }

  if (input.seasonKey) {
    const season = { key: input.seasonKey };
    // Tournaments can have a canonical team season without an Event.seasonId.
    // A conflicting legacy season must never override a different owner.
    (where.AND as Record<string, unknown>[]).push({
      OR: [
        { season },
        { type: "TOURNAMENT", seasonId: null, teamSeason: {
          ...publishedSeason, team: { tenantId, isActive: true }, season,
        } },
      ],
    });
  }

  if (input.teamSlug) {
    where.team = {
      slug: input.teamSlug,
      tenantId: input.tenantId,
    };
  }

  if (input.dateFrom || input.dateTo) {
    const startAt: Record<string, string> = {};

    if (input.dateFrom) {
      startAt.gte = input.dateFrom;
    }

    if (input.dateTo) {
      startAt.lte = input.dateTo;
    }

    where.startAt = startAt;
  }

  // A small public limit should not turn a run of hidden seasons into one
  // round trip per row. Keep the first query small when no refill is needed.
  const seasonSelect = {
    id: true, key: true, name: true, startDate: true, endDate: true, isActive: true,
  } as const;
  const readPage = (take: number, cursor?: string) => prisma.event.findMany({
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    where,
    orderBy: [
      { startAt: "asc" },
      { sortOrder: "asc" },
      { title: "asc" },
      { id: "asc" },
    ],
    take,
    select: {
      id: true,
      tenantId: true,
      teamSeasonId: true,
      title: true,
      description: true,
      location: true,
      type: true,
      source: true,
      status: true,
      startAt: true,
      endAt: true,
      allDay: true,
      opponentName: true,
      organizerName: true,
      competitionLabel: true,
      homeAway: true,
      resultLabel: true,
      meetingTime: true,
      websiteVisible: true,
      infoboardVisible: true,
      homepageVisible: true,
      wochenplanVisible: true,
      trainingsplanVisible: true,
      teamPageVisible: true,
      remarks: true,
      pitchCode: true,
      homeDressingRoomCode: true,
      awayDressingRoomCode: true,
      season: { select: seasonSelect },
      teamSeason: { select: { teamId: true, season: { select: seasonSelect } } },
      team: {
        select: {
          id: true,
          name: true,
          slug: true,
          category: true,
          genderGroup: true,
          ageGroup: true,
          teamSeasons: {
            where: publishedSeason,
            select: { id: true, seasonId: true, trainingWebsiteVisible: true },
          },
        },
      },
    },
  });

  // A team may be public in one season and private in another. Check the
  // exact pair before projecting public fields. Refill pages after filtering.
  const result: PublicEventItem[] = [];
  let cursor: string | undefined;
  while (result.length < limit) {
    const take = cursor ? Math.max(limit, 32) : limit;
    const page = await readPage(take, cursor);
    for (const event of page) {
      const team = event.team;
      // Only derive a missing season from an exact tournament owner. The
      // channel-filtered teamSeasons below must still contain this same ID.
      const seasonInfo = event.season ?? (
        event.type === "TOURNAMENT" && event.teamSeasonId && team && event.teamSeason?.teamId === team.id
          ? event.teamSeason.season : null
      );
      if (event.teamSeasonId && !team) continue;
      // Only a team with no seasonal records can pass the second query branch.
      const legacy = team && team.teamSeasons.length === 0 && !event.teamSeasonId;
      if (team && !legacy && !team.teamSeasons.some(season =>
        season.seasonId === seasonInfo?.id &&
        (!event.teamSeasonId || event.teamSeasonId === season.id) &&
        (input.surface === "infoboard" || event.type !== "TRAINING" || season.trainingWebsiteVisible === true)
      )) continue;
      if (input.surface === "infoboard" && !evaluatePublication(event, "INFOBOARD_SCREEN_1", tenantId).eligible) continue;
      result.push(toPublicEventItem({ ...event, season: seasonInfo, team: team ? {
        id: team.id, name: team.name, slug: team.slug, category: team.category,
        genderGroup: team.genderGroup, ageGroup: team.ageGroup,
      } : null }));
      if (result.length === limit) break;
    }
    const last = page.at(-1)?.id;
    if (page.length < take || !last || last === cursor) break;
    cursor = last;
  }
  return result;
}

/**
 * Returns the calendar date of `value` in Europe/Zurich as a `YYYY-MM-DD` string.
 * Uses `toLocalDateKey` from the temporal-grouping utility so the result is
 * independent of the server's local timezone.
 */
function toSwissDateKey(value: Date): string {
  return toLocalDateKey(value, WEBSITE_TIMEZONE);
}

/**
 * Returns the ISO calendar week number for `value`, computed from its
 * Europe/Zurich local date rather than the server's local timezone.
 */
function getCalendarWeek(value: Date): number {
  const dateKey = toLocalDateKey(value, WEBSITE_TIMEZONE);
  const [yearStr, monthStr, dayStr] = dateKey.split("-");
  const d = new Date(Date.UTC(Number(yearStr), Number(monthStr) - 1, Number(dayStr)));
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
}

/** Weekday label formatter — always uses Europe/Zurich, never server-local timezone. */
const SWISS_WEEKDAY_FORMATTER = new Intl.DateTimeFormat("de-CH", {
  weekday: "long",
  timeZone: WEBSITE_TIMEZONE,
});

function toSwissWeekdayLabel(value: Date): string {
  return SWISS_WEEKDAY_FORMATTER.format(value);
}

export async function getGroupedWochenplan(input: Omit<GetPublicEventsInput, "surface">) {
  const events = await getPublicEvents({
    ...input,
    surface: "wochenplan",
  });

  const grouped = new Map<string, {
    date: string;
    calendarWeek: number;
    weekdayLabel: string;
    events: PublicEventItem[];
  }>();

  for (const event of events) {
    const key = toSwissDateKey(event.startAt);

    if (!grouped.has(key)) {
      grouped.set(key, {
        date: key,
        calendarWeek: getCalendarWeek(event.startAt),
        weekdayLabel: toSwissWeekdayLabel(event.startAt),
        events: [],
      });
    }

    grouped.get(key)!.events.push(event);
  }

  return Array.from(grouped.values()).sort((a, b) => a.date.localeCompare(b.date));
}

// tenantId is inherited from GetPublicEventsInput and is used both for event
// scoping and for facility/resource label resolution via batchGetEventAllocationDisplayForTenant.
export type GetInfoboardFeedInput = Omit<GetPublicEventsInput, "surface">;

export async function getInfoboardFeed(input: GetInfoboardFeedInput) {
  const events = await getPublicEvents({
    ...input,
    surface: "infoboard",
  });

  // Batch-resolve all allocation labels in a single DB round-trip.
  const allocations = await batchGetEventAllocationDisplayForTenant(
    events.map((e) => ({
      type: e.type,
      pitchCode: e.pitchCode,
      homeDressingRoomCode: e.homeDressingRoomCode,
      awayDressingRoomCode: e.awayDressingRoomCode,
    })),
    input.tenantId,
  );

  return events.map((event, index) => {
    const allocation = allocations[index]!;
    return {
      id: event.id,
      type: event.type,
      title: event.title,
      teamName: event.team?.name ?? null,
      teamSlug: event.team?.slug ?? null,
      opponentName: event.opponentName,
      organizerName: event.organizerName,
      competitionLabel: event.competitionLabel,
      homeAway: event.homeAway,
      location: event.location,
      startAt: event.startAt,
      endAt: event.endAt,
      meetingTime: event.meetingTime,
      resultLabel: event.resultLabel,
      status: event.status,
      seasonKey: event.season?.key ?? null,
      seasonName: event.season?.name ?? null,
      pitchLabel: allocation.pitchLabel,
      homeDressingRoomLabel: allocation.homeDressingRoomLabel,
      awayDressingRoomLabel: allocation.awayDressingRoomLabel,
    };
  });
}
