/**
 * lib/wochenplan/public-feed.ts
 *
 * WOCHENPLAN-2.0-01C — assembles the canonical public current-week Wochenplan
 * feed from Weekplanner effective state.
 *
 * Pipeline:
 *   ACTIVE WochenplanPlan (tenant public metadata)
 *     → linked WeekplannerPlan for current week (by wochenplanPlanId) or Standardplan
 *     → getWeekplannerWeek (canonical /dashboard/planner/week data)
 *     → publication policy (HOME-match semantics + websiteVisible + wochenplanVisible)
 *     → optional team filter (never overrides HOME/facility rules)
 *     → public DTO grouped Mon–Sun
 */

import { prisma } from "@/lib/db/prisma";
import type { Prisma } from "@prisma/client";
import { memberEventReviewStageWhere } from "@/lib/events/member-event-visibility";
import { trainingSeriesPublishedVisibilityWhere } from "@/lib/training/training-published-visibility";
import { teamSeasonLookupKey } from "@/lib/weekplanner/match-team-season-resolution";
import { listTournamentsByIds } from "@/lib/tournaments/tournament-service";
import { getWeekplannerWeek } from "@/lib/weekplanner/queries";
import type { WeekplannerItem } from "@/lib/weekplanner/types";
import {
  CANONICAL_EVENT_POLICY_SELECT,
  CANONICAL_INFOBOARD_TEAM_DISPLAY_NAME_SELECT,
  type CanonicalEventPolicyRow,
  type CanonicalTrainingSessionPolicyRow,
} from "@/lib/publishing/infoboard/canonical-source-loader";
import { getActiveWochenplanPlan } from "./plan-service";
import {
  collectProviderClubIdsFromEventPolicies,
  loadCanonicalClubLogoIndex,
} from "@/lib/club-directory/canonical-logo-resolution";
import { resolvePublicCurrentWeekWindow } from "./public-current-week";
import { resolvePublicWeekplannerPlan } from "./public-plan-resolution";
import {
  evaluateWochenplanMatchPublication,
  evaluateWochenplanTournamentPublication,
  evaluateWochenplanTrainingPublication,
} from "./publication-policy";
import {
  mapWeekplannerItemToPublic,
  matchesTeamSlug,
  resolveItemTeamContext,
  toCalendarWeek,
  toWeekdayLabel,
} from "./public-feed-mapper";
import type {
  PublicWochenplanDay,
  PublicWochenplanSummary,
  WeekplanData,
} from "@/lib/website/types";
import {
  formatWochenplanVariantBadge,
  getWochenplanPublication,
} from "./publication-queries";
import { TRAINING_DEFAULT_TIMEZONE } from "@/lib/training/date-range";
import type { PublicationPolicyEvent } from "@/lib/publishing/policy/publication-policy";

const PUBLIC_TRAINING_POLICY_SELECT = {
  id: true,
  status: true,
  teamSeasonId: true,
  trainingSeriesId: true,
  trainingSeries: { select: { teamSeasonId: true } },
  teamSeason: {
    select: {
      displayName: true,
      season: { select: { key: true } },
      team: {
        select: {
          ...CANONICAL_INFOBOARD_TEAM_DISPLAY_NAME_SELECT,
          id: true,
          slug: true,
        },
      },
    },
  },
} as const;

const PUBLIC_EVENT_POLICY_SELECT = {
  ...CANONICAL_EVENT_POLICY_SELECT,
  type: true,
  teamId: true,
  teamSeasonId: true,
  seasonId: true,
  team: {
    select: {
      ...CANONICAL_INFOBOARD_TEAM_DISPLAY_NAME_SELECT,
      id: true,
      slug: true,
    },
  },
} as const;

type PublicEventPolicyRow = Prisma.EventGetPayload<{ select: typeof PUBLIC_EVENT_POLICY_SELECT }>;
const PUBLIC_OWNER_SELECT = {
  id: true, teamId: true, seasonId: true, tournamentOnly: true,
  season: { select: { key: true } },
  team: PUBLIC_EVENT_POLICY_SELECT.team,
} as const;
type PublicOwner = Prisma.TeamSeasonGetPayload<{ select: typeof PUBLIC_OWNER_SELECT }>;
type EventOwner = { teamSeasonId: string | null; teamId: string | null; seasonId: string | null };

function projectedMatchTeamId(item: WeekplannerItem): string | null {
  if (item.type !== "MATCH") return null;
  return (item.homeSide?.isOwnTeam ? item.homeSide.canonicalTeamId : item.awaySide?.isOwnTeam ? item.awaySide.canonicalTeamId : null) ?? null;
}

function eventOwner(item: WeekplannerItem, policy: PublicEventPolicyRow): EventOwner | null {
  const inferredTeam = projectedMatchTeamId(item);
  const teamId = policy.teamId ?? inferredTeam ?? null;
  const teamSeasonId = policy.teamSeasonId ?? (item.type === "MATCH" ? item.teamSeasonId : null) ?? null;
  if (!teamId && !teamSeasonId) return null;
  return { teamId, teamSeasonId, seasonId: policy.seasonId };
}

async function readPublicEventOwners(tenantId: string, owners: EventOwner[]) {
  const ids = new Set<string>(), teams = new Set<string>(), seasons = new Set<string>();
  for (const owner of owners) {
    if (owner.teamSeasonId) ids.add(owner.teamSeasonId);
    else if (owner.teamId && owner.seasonId) { teams.add(owner.teamId); seasons.add(owner.seasonId); }
  }
  const OR: Prisma.TeamSeasonWhereInput[] = [];
  if (ids.size) OR.push({ id: { in: [...ids] } });
  if (teams.size) OR.push({ teamId: { in: [...teams] }, seasonId: { in: [...seasons] } });
  const rows = OR.length ? await prisma.teamSeason.findMany({
    where: { OR, status: "ACTIVE", websiteVisible: true, team: { tenantId, isActive: true, websiteVisible: true, tenant: { status: "ACTIVE" } } },
    select: PUBLIC_OWNER_SELECT,
  }) : [];
  return {
    byId: new Map(rows.map(row => [row.id, row])),
    byTeamSeason: new Map(rows.map(row => [teamSeasonLookupKey(row.teamId, row.seasonId), row])),
  };
}

function matchesPublicOwner(item: WeekplannerItem, owner: EventOwner, proof: PublicOwner | undefined): proof is PublicOwner {
  const projectedTeam = projectedMatchTeamId(item);
  return Boolean(proof &&
    (!projectedTeam || projectedTeam === proof.teamId) &&
    (!owner.teamId || owner.teamId === proof.teamId) &&
    (!owner.seasonId || owner.seasonId === proof.seasonId) &&
    (item.type !== "MATCH" || (!proof.tournamentOnly && (!item.teamSeasonId || item.teamSeasonId === proof.id))));
}

export type BuildPublicCurrentWeekFeedInput = {
  tenantId: string;
  tenantName: string;
  timeZone?: string | null;
  teamSlug?: string | null;
  seasonKey?: string | null;
  now?: Date;
};

async function loadTenantBranding(tenantId: string): Promise<{
  logoUrl: string | null;
  timeZone: string;
}> {
  const tenant = await prisma.tenant.findFirst({
    where: { id: tenantId, status: "ACTIVE" },
    select: { logoUrl: true, timezone: true },
  });
  if (!tenant) throw new Error("Public tenant unavailable");
  return {
    logoUrl: tenant.logoUrl ?? null,
    timeZone: tenant.timezone?.trim() || TRAINING_DEFAULT_TIMEZONE,
  };
}

async function loadEventPolicyByEventId(
  tenantId: string,
  items: readonly WeekplannerItem[],
): Promise<Map<string, PublicEventPolicyRow>> {
  const eventIds = [
    ...new Set(
      items
        .filter((item) => item.type === "MATCH" || item.type === "TOURNAMENT")
        .map((item) => item.eventId),
    ),
  ];
  if (eventIds.length === 0) return new Map();

  const rows = await prisma.event.findMany({
    where: { tenantId, tenant: { status: "ACTIVE" }, id: { in: eventIds }, ...memberEventReviewStageWhere() },
    select: PUBLIC_EVENT_POLICY_SELECT,
  });
  return new Map(rows.map((row) => [row.id, row]));
}

async function loadTrainingPolicyBySessionId(
  tenantId: string,
  items: readonly WeekplannerItem[],
): Promise<Map<string, CanonicalTrainingSessionPolicyRow>> {
  const sessionIds = [
    ...new Set(
      items
        .filter((item) => item.type === "TRAINING")
        .map((item) => item.trainingSessionId),
    ),
  ];
  if (sessionIds.length === 0) return new Map();

  const rows = await prisma.trainingSession.findMany({
    where: {
      tenantId, id: { in: sessionIds },
      trainingSeries: { tenantId, ...trainingSeriesPublishedVisibilityWhere() },
      teamSeason: {
        status: "ACTIVE", websiteVisible: true, trainingWebsiteVisible: true,
        team: { tenantId, tenant: { status: "ACTIVE" }, isActive: true, websiteVisible: true },
      },
    },
    select: PUBLIC_TRAINING_POLICY_SELECT,
  });
  return new Map(rows.filter(row => row.teamSeasonId === row.trainingSeries.teamSeasonId).map(row => [row.id, row]));
}

function isEligibleForPublicFeed(
  item: WeekplannerItem,
  tenantId: string,
  context: {
    eventPolicyByEventId: ReadonlyMap<string, CanonicalEventPolicyRow>;
    trainingPolicyBySessionId: ReadonlyMap<string, CanonicalTrainingSessionPolicyRow>;
  },
): boolean {
  if (item.tenantId !== tenantId) return false;
  switch (item.type) {
    case "TRAINING": {
      const policy = context.trainingPolicyBySessionId.get(item.trainingSessionId);
      if (!policy || policy.teamSeasonId !== item.teamSeasonId || policy.trainingSeriesId !== item.trainingSeriesId) return false;
      const decision = evaluateWochenplanTrainingPublication(
        tenantId,
        item.tenantId,
        policy.status,
      );
      return decision.eligible;
    }
    case "MATCH": {
      const policy = context.eventPolicyByEventId.get(item.eventId);
      if (!policy) return false;
      const event: PublicationPolicyEvent = {
        tenantId,
        type: "MATCH",
        status: policy.status,
        infoboardVisible: policy.infoboardVisible,
        websiteVisible: policy.websiteVisible,
        wochenplanVisible: policy.wochenplanVisible,
        trainingsplanVisible: policy.trainingsplanVisible,
        homeAway: policy.homeAway,
      };
      return evaluateWochenplanMatchPublication(event, tenantId).eligible;
    }
    case "TOURNAMENT": {
      const policy = context.eventPolicyByEventId.get(item.eventId);
      if (!policy) return false;
      const event: PublicationPolicyEvent = {
        tenantId,
        type: "TOURNAMENT",
        status: policy.status,
        infoboardVisible: policy.infoboardVisible,
        websiteVisible: policy.websiteVisible,
        wochenplanVisible: policy.wochenplanVisible,
        trainingsplanVisible: policy.trainingsplanVisible,
        homeAway: policy.homeAway,
      };
      return evaluateWochenplanTournamentPublication(event, tenantId).eligible;
    }
    case "VERANSTALTUNG":
      return false;
  }
}

function matchesSeasonKey(
  item: WeekplannerItem,
  seasonKey: string | null | undefined,
  context: {
    eventPolicyByEventId: ReadonlyMap<string, CanonicalEventPolicyRow>;
    trainingPolicyBySessionId: ReadonlyMap<string, CanonicalTrainingSessionPolicyRow>;
  },
): boolean {
  if (!seasonKey) return true;

  if (item.type === "TRAINING") {
    const policy = context.trainingPolicyBySessionId.get(item.trainingSessionId);
    return policy?.teamSeason.season.key === seasonKey;
  }

  const policy = context.eventPolicyByEventId.get(
    item.type === "MATCH" || item.type === "TOURNAMENT" ? item.eventId : "",
  );
  return policy?.season?.key === seasonKey;
}

function buildSummary(
  events: readonly PublicWochenplanDay["events"][number][],
  teamLabel: string | null,
): PublicWochenplanSummary {
  let trainingCount = 0;
  let matchCount = 0;
  let tournamentCount = 0;

  for (const event of events) {
    switch (event.kind) {
      case "TRAINING":
        trainingCount += 1;
        break;
      case "MATCH":
        matchCount += 1;
        break;
      case "TOURNAMENT":
        tournamentCount += 1;
        break;
    }
  }

  return {
    trainingCount,
    matchCount,
    tournamentCount,
    teamLabel,
  };
}

/**
 * Builds the canonical public current-week Wochenplan feed for one tenant.
 */
export async function buildPublicCurrentWeekFeed(
  input: BuildPublicCurrentWeekFeedInput,
): Promise<WeekplanData> {
  const branding = await loadTenantBranding(input.tenantId);
  const timeZone = input.timeZone?.trim() || branding.timeZone;
  const weekWindow = resolvePublicCurrentWeekWindow({ timeZone, now: input.now });

  const activeWochenplanPlan = await getActiveWochenplanPlan(input.tenantId);
  const planResolution = await resolvePublicWeekplannerPlan(
    input.tenantId,
    weekWindow.weekId,
    activeWochenplanPlan,
  );
  // Canonical public identity always comes from WochenplanPlan.isActive via resolution —
  // never from WeekplannerPlan.isActive, publication.variantLabel, or legacy defaults.
  const resolvedActivePlan = planResolution.activeWochenplanPlan;

  const week = await getWeekplannerWeek(
    input.tenantId,
    {
      from: weekWindow.from,
      to: weekWindow.to,
      days: weekWindow.days,
      param: weekWindow.weekId,
      previousParam: "",
      nextParam: "",
    },
    planResolution.weekplannerPlanId ?? undefined,
  );

  // Treat the internal planning projection as a candidate, never authority.
  const allItems = week.days.flatMap((day) => day.items).filter(item => item.tenantId === input.tenantId);

  const [candidateEvents, trainingPolicyBySessionId] = await Promise.all([
    loadEventPolicyByEventId(input.tenantId, allItems),
    loadTrainingPolicyBySessionId(input.tenantId, allItems),
  ]);

  const owners = new Map<WeekplannerItem, EventOwner>();
  for (const item of allItems) {
    if (item.type !== "MATCH" && item.type !== "TOURNAMENT") continue;
    const policy = candidateEvents.get(item.eventId);
    if (!policy || policy.type !== item.type || !policy.websiteVisible || !policy.wochenplanVisible) continue;
    const owner = eventOwner(item, policy);
    if (owner) owners.set(item, owner);
  }
  const ownerProofs = await readPublicEventOwners(input.tenantId, [...owners.values()]);
  const eventPolicyByEventId = new Map<string, CanonicalEventPolicyRow>();
  const permissionPassedItems = new Set<WeekplannerItem>();
  for (const item of allItems) {
    if (item.type === "TRAINING") {
      if (isEligibleForPublicFeed(item, input.tenantId, {eventPolicyByEventId, trainingPolicyBySessionId})) permissionPassedItems.add(item);
      continue;
    }
    if (item.type !== "MATCH" && item.type !== "TOURNAMENT") continue;
    const policy = candidateEvents.get(item.eventId);
    if (!policy || policy.type !== item.type || !policy.websiteVisible || !policy.wochenplanVisible) continue;
    const owner = owners.get(item);
    const proof = owner?.teamSeasonId
      ? ownerProofs.byId.get(owner.teamSeasonId)
      : owner?.teamId && owner.seasonId ? ownerProofs.byTeamSeason.get(teamSeasonLookupKey(owner.teamId, owner.seasonId)) : undefined;
    if (owner && !matchesPublicOwner(item, owner, proof)) continue;
    // Use the canonical seasonal owner for public identity and season filters.
    eventPolicyByEventId.set(item.eventId, proof ? {...policy, team: proof.team, season: proof.season} : policy);
    if (isEligibleForPublicFeed(item, input.tenantId, {eventPolicyByEventId, trainingPolicyBySessionId})) permissionPassedItems.add(item);
    else eventPolicyByEventId.delete(item.eventId);
  }
  const eventPolicies = [...eventPolicyByEventId.values()];
  const canonicalLogoByProviderClubId = await loadCanonicalClubLogoIndex(
    input.tenantId,
    collectProviderClubIdsFromEventPolicies(eventPolicies),
  );

  const tournamentIds = [...permissionPassedItems]
    .filter((item) => item.type === "TOURNAMENT")
    .map((item) => item.eventId);
  const tournaments = await listTournamentsByIds(input.tenantId, tournamentIds);
  const tournamentByEventId = new Map(tournaments.map((t) => [t.id, t]));

  const policyContext = { eventPolicyByEventId, trainingPolicyBySessionId, tournamentByEventId };
  const mapperContext = {
    eventPolicyByEventId,
    trainingPolicyBySessionId,
    tournamentByEventId,
    tenantClubName: input.tenantName,
    tenantLogoUrl: branding.logoUrl,
    canonicalLogoByProviderClubId,
  };

  let teamLabel: string | null = null;
  const days: PublicWochenplanDay[] = weekWindow.days.map((dayKey) => {
    const dayItems = week.days.find((day) => day.dayKey === dayKey)?.items ?? [];

    const eligibleItems = dayItems.filter((item) => {
      if (!permissionPassedItems.has(item)) return false;
      if (!matchesSeasonKey(item, input.seasonKey, policyContext)) return false;
      const teamContext = resolveItemTeamContext(item, policyContext);
      if (!matchesTeamSlug(teamContext, input.teamSlug)) return false;
      // A hidden, withdrawn or out-of-season activity must not reveal a team
      // name indirectly via the otherwise-empty summary.
      if (input.teamSlug && !teamLabel) {
        teamLabel = teamContext.allTeams.find(team => team.teamSlug === input.teamSlug)?.teamName ?? null;
      }
      return true;
    });

    const events = eligibleItems
      .map((item) => mapWeekplannerItemToPublic(item, mapperContext))
      .sort((a, b) => a.startAt.getTime() - b.startAt.getTime());

    return {
      date: dayKey,
      calendarWeek: toCalendarWeek(dayKey),
      weekdayLabel: toWeekdayLabel(dayKey, timeZone),
      events,
    };
  });

  const flatEvents = days.flatMap((day) => day.events);
  const summary = buildSummary(flatEvents, teamLabel);

  const activePlanName = resolvedActivePlan?.name ?? "";
  const pub = await getWochenplanPublication(input.tenantId, weekWindow.weekId);

  const publication = pub?.isPublished
    ? {
        weekId: pub.weekId,
        variantLabel: activePlanName,
        variantBadge: formatWochenplanVariantBadge(pub.weekId, activePlanName),
        isPublished: pub.isPublished,
        publishedAt: pub.publishedAt,
        activePlanId: resolvedActivePlan?.id ?? null,
        activePlanName,
      }
    : null;

  return {
    publication,
    activePlan: {
      id: resolvedActivePlan?.id ?? "",
      name: activePlanName,
    },
    currentWeek: {
      weekId: weekWindow.weekId,
      rangeLabel: weekWindow.rangeLabel,
      calendarWeekLabel: weekWindow.calendarWeekLabel,
      calendarWeek: weekWindow.calendarWeek,
      timeZone,
    },
    summary,
    days,
  };
}
