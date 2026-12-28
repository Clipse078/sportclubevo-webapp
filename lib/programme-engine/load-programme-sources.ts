import { prisma } from "@/lib/db/prisma";
import { listTrainingSessions } from "@/lib/training/session-generation-service";
import {
  listMatchcenterMatches,
  type MatchcenterQueryDatabase,
} from "@/lib/matchcenter/query-service";
import type { ReviewWorkflowStage } from "@prisma/client";
import { listTournaments } from "@/lib/tournaments/tournament-service";
import { getTournamentParticipatingTeams } from "@/lib/tournaments/team-participation";
import { canActorReadEventType, canIncludeEventInPersonalProjection } from "@/lib/personal-agenda/event-projection-access";
import { canIncludeTrainingSessionInPersonalProjection } from "@/lib/personal-agenda/training-projection-access";
import { loadPublishedPersonalTrainingRefs } from "@/lib/personal-agenda/live-training-programme-access";
import { normalizeEventProgrammeStatus } from "@/lib/personal-agenda/programme-status";
import { resolveTrainingSessionDateBoundsForProgrammeRange } from "@/lib/personal-agenda/training-programme-range";
import { clubEventManagementVisibilityWhere } from "@/lib/events/club-event-published-visibility";
import type { ClubEventOrganisationalAudienceSnapshot } from "@/lib/events/club-event-programme-eligibility";
import {
  buildGenericSportingEventPresentation,
  buildTrainingActivityPresentation,
} from "@/lib/sporting-activity-presentation/builders";
import { batchGetEventAllocationDisplayForTenant } from "@/lib/facilities/display-helpers";
import { loadTrainingSessionFacilityHints } from "@/lib/sporting-activity-presentation/training-facility-batch";
import { resolveSceMatchPresentation } from "@/lib/sporting-activity-presentation/canonical/adapters/match";
import { resolveSceTournamentPresentation } from "@/lib/sporting-activity-presentation/canonical/adapters/tournament";
import { resolveSceTrainingPresentationFromLegacy } from "@/lib/sporting-activity-presentation/canonical/adapters/training";
import { buildClubIdentity } from "@/lib/sporting-activity-design";
import { resolveTenantClubCrestUrl } from "@/lib/sporting-data/sce-club-crest-resolution";
import { attachSceClubEventTenantClubIdentity } from "@/lib/sporting-activity-presentation/canonical/club-event-visual-identity";
import type {
  SceTrainingPresentationModel,
} from "@/lib/sporting-activity-presentation/canonical/types";
import { resolveSceClubEventPresentationFromLegacy } from "@/lib/sporting-activity-presentation/canonical/adapters/club-event";
import { buildSportingActivityDetailHref } from "@/lib/sporting-activity-detail/href";
import { buildSceActivityRoute } from "@/lib/sporting-activity-presentation/canonical/route";
import type { PersonalEventProjectionActor } from "@/lib/personal-agenda/event-projection-access";
import { isClubEventRelevantToTeamProgrammeContext } from "./club-event-team-relevance";
import {
  isMatchRelevantToTeamProgrammeScope,
  resolveProgrammeMatchTeamSeasonIdForTeam,
} from "./match-team-relevance";
import { loadTeamSeasonIdByTeamAndSeasonForMatches } from "@/lib/weekplanner/match-team-season-resolution";
import { isClubEventRelevantToPersonProgrammeScope } from "./person-club-event-relevance";
import { loadCurrentPersonalMatchRefs, resolveLivePersonalMatchRef } from "./person-match-relevance";
import { loadCurrentPersonalTournamentRefs, resolvePersonalTournamentProgrammeTeamSeason, restrictPersonalTournamentPresentation } from "./person-tournament-relevance";
import { buildProgrammeItemId, buildProgrammeResourceKey } from "./programme-item-id";
import type { ProgrammeItem, ProgrammeScope } from "./types";

type LoadContext = {
  tenantId: string;
  timeZone: string;
  rangeStart: Date;
  rangeEnd: Date;
  actor: PersonalEventProjectionActor;
  tenantClubName: string;
  tenantLogoUrl?: string | null;
};

function attachTrainingTenantClubIdentity(
  presentation: SceTrainingPresentationModel,
  ctx: LoadContext,
): SceTrainingPresentationModel {
  const displayName = ctx.tenantClubName.trim();
  if (!displayName) return presentation;
  return {
    ...presentation,
    tenantClub: buildClubIdentity({
      displayName,
      logoUrl: resolveTenantClubCrestUrl({ tenantLogoUrl: ctx.tenantLogoUrl }),
    }),
  };
}

function clubEventAudienceFromRow(row: {
  clubEventOrganisationalScope: string;
  clubEventOrganisationalAudienceTeams: { teamId: string }[];
  clubEventOrganisationalAudienceOrgUnits: { orgUnitId: string }[];
}): ClubEventOrganisationalAudienceSnapshot {
  return {
    scope: row.clubEventOrganisationalScope as ClubEventOrganisationalAudienceSnapshot["scope"],
    teamIds: row.clubEventOrganisationalAudienceTeams.map((t) => t.teamId),
    orgUnitIds: row.clubEventOrganisationalAudienceOrgUnits.map((o) => o.orgUnitId),
  };
}

function navigationTargetForKind(
  kind: ProgrammeItem["kind"],
  domainId: string,
): string {
  const route = buildSceActivityRoute(
    kind === "CLUB_EVENT" ? "CLUB_EVENT" : kind,
    buildProgrammeResourceKey(kind, domainId),
  );
  return route.consumeHref ?? route.manageHref ?? "#";
}

async function loadTrainingProgrammeItems(
  ctx: LoadContext,
  scope: ProgrammeScope,
): Promise<ProgrammeItem[]> {
  const teamSeasonIds =
    scope.kind === "TEAM"
      ? [scope.teamSeasonId]
      : scope.kind === "PERSON"
        ? [...scope.relevantTeamSeasonIds]
        : undefined;

  if (scope.kind === "PERSON" && (!teamSeasonIds?.length || !canActorReadEventType(ctx.actor, "TRAINING"))) return [];

  const { dateFrom, dateTo } = resolveTrainingSessionDateBoundsForProgrammeRange({
    rangeStart: ctx.rangeStart,
    rangeEnd: ctx.rangeEnd,
    timeZone: ctx.timeZone,
  });

  const loadedSessions = await listTrainingSessions(ctx.tenantId, {
    teamSeasonIds,
    dateFrom,
    dateTo,
  });

  if (loadedSessions.length === 0) return [];
  // PERSON is the member-facing surface, not the independent planner. Review
  // status belongs to the series; the occurrence and series must still agree.
  const refs = scope.kind === "PERSON" ? await loadPublishedPersonalTrainingRefs(
    ctx.actor, loadedSessions.map(session => session.id), scope.relevantTeamSeasonIds,
  ) : null;
  const sessions = refs ? loadedSessions.filter(session => {
    const current = refs.get(session.id);
    return current != null && current.teamSeasonId === session.teamSeasonId &&
      current.trainingSeriesId === session.trainingSeriesId &&
      (scope.kind !== "PERSON" || scope.relevantTeamIds.includes(current.teamSeason.teamId));
  }) : loadedSessions;
  if (sessions.length === 0) return [];

  const facilityHints = await loadTrainingSessionFacilityHints(
    ctx.tenantId,
    sessions.map((s) => ({ id: s.id, trainingSeriesId: s.trainingSeriesId })),
  );

  // The live PERSON ref lookup already verified current team-season identity;
  // reuse it rather than adding another metadata query to the render path.
  const teamSeasonRows = refs
    ? [...refs.values()].map(row => ({ id: row.teamSeasonId, ...row.teamSeason }))
    : await prisma.teamSeason.findMany({
      where: {
        id: { in: [...new Set(sessions.map((s) => s.teamSeasonId))] },
        team: { tenantId: ctx.tenantId },
      },
      select: { id: true, teamId: true, team: { select: { orgUnitId: true } } },
    });
  const teamContextBySeasonId = new Map(
    teamSeasonRows.map((row) => [
      row.id,
      { teamId: row.teamId, orgUnitId: row.team.orgUnitId },
    ]),
  );

  const items: ProgrammeItem[] = [];

  for (const session of sessions) {
    if (
      !canIncludeTrainingSessionInPersonalProjection(ctx.actor, {
        id: session.id,
        tenantId: session.tenantId,
        teamSeasonId: session.teamSeasonId,
        status: session.status,
      })
    ) {
      continue;
    }

    if (scope.kind === "TEAM" && session.teamSeasonId !== scope.teamSeasonId) {
      continue;
    }

    if (
      scope.kind === "PERSON" &&
      !scope.relevantTeamSeasonIds.includes(session.teamSeasonId)
    ) {
      continue;
    }

    const startsAt = new Date(session.startAt);
    if (startsAt < ctx.rangeStart || startsAt > ctx.rangeEnd) continue;

    const resourceKey = buildProgrammeResourceKey("TRAINING", session.id);
    const facility = facilityHints.get(session.id);
    const status = session.status === "CANCELLED" ? "cancelled" : session.status === "POSTPONED" || session.status === "MOVED" ? "postponed" : "scheduled";

    const legacyPresentation = buildTrainingActivityPresentation({
      resourceKey,
      title: session.trainingSeriesTitle?.trim() || "Training",
      typeLabel: "Training",
      teamName: session.teamName ?? undefined,
      clubName: ctx.tenantClubName,
      facilityName: facility?.facilityName ?? undefined,
      pitchResourceName: facility?.pitchResourceName ?? undefined,
      dressingRoomName: facility?.dressingRoomName ?? undefined,
      tenantClubLogoUrl: ctx.tenantLogoUrl,
      startAt: new Date(session.startAt),
      endAt: session.endAt ? new Date(session.endAt) : null,
      status,
    });

    const presentation = attachTrainingTenantClubIdentity(
      resolveSceTrainingPresentationFromLegacy(legacyPresentation),
      ctx,
    );
    const domainId = session.id;

    items.push({
      id: buildProgrammeItemId("TRAINING", domainId),
      kind: "TRAINING",
      domainId,
      resourceKey,
      startsAt,
      endsAt: session.endAt ? new Date(session.endAt) : null,
      allDay: false,
      presentation,
      teamId: teamContextBySeasonId.get(session.teamSeasonId)?.teamId ?? null,
      teamSeasonId: session.teamSeasonId,
      orgUnitId: teamContextBySeasonId.get(session.teamSeasonId)?.orgUnitId ?? null,
      status,
      navigationTarget:
        buildSportingActivityDetailHref("TRAINING", domainId) ??
        navigationTargetForKind("TRAINING", domainId),
    });
  }

  return items;
}

async function loadMatchProgrammeItems(
  ctx: LoadContext,
  scope: ProgrammeScope,
): Promise<ProgrammeItem[]> {
  if (scope.kind === "PERSON" && (!scope.relevantTeamSeasonIds.length || !scope.relevantTeamIds.length ||
    !canActorReadEventType(ctx.actor, "MATCH"))) return [];
  const matches = await listMatchcenterMatches(prisma as unknown as MatchcenterQueryDatabase, {
    tenantId: ctx.tenantId,
    from: ctx.rangeStart,
    to: ctx.rangeEnd,
    ...(scope.kind === "PERSON" ? { includeProgrammeScopeProof: true } : {}),
  });

  const teamSeasonIdByTeamAndSeason = scope.kind === "TEAM"
    ? await loadTeamSeasonIdByTeamAndSeasonForMatches(ctx.tenantId, matches)
    : new Map<string, string>();
  const filtered =
    scope.kind === "TEAM"
      ? matches.filter((m) =>
          isMatchRelevantToTeamProgrammeScope(m, scope, teamSeasonIdByTeamAndSeason),
        )
      : scope.kind === "PERSON"
        ? matches.filter(match => match.tenantId === ctx.tenantId && match.programmeScopeProof &&
            (scope.relevantTeamIds.includes(match.home.canonicalTeamId ?? "") ||
             scope.relevantTeamIds.includes(match.away.canonicalTeamId ?? "") ||
             scope.relevantTeamIds.includes(match.teamId ?? "")))
        : matches;

  if (filtered.length === 0) return [];

  const allocationDisplays = await batchGetEventAllocationDisplayForTenant(
    filtered.map((m) => ({
      type: "MATCH" as const,
      pitchCode: m.operational.pitchCode,
      homeDressingRoomCode: null,
      awayDressingRoomCode: null,
    })),
    ctx.tenantId,
  );

  // Recheck after data/venue hydration, just before constructing the cards.
  const personalRefs = scope.kind === "PERSON"
    ? await loadCurrentPersonalMatchRefs(ctx.actor, filtered.map(match => match.id), scope)
    : new Map();

  const items: ProgrammeItem[] = [];

  filtered.forEach((match, index) => {
    const liveRef = scope.kind === "PERSON" ? resolveLivePersonalMatchRef(match, personalRefs) : null;
    if (scope.kind === "PERSON" && !liveRef) return;
    if (
      !canIncludeEventInPersonalProjection(ctx.actor, {
        id: match.id,
        tenantId: ctx.tenantId,
        teamId: match.teamId,
        type: "MATCH",
        status: match.status,
        reviewStage: match.reviewStage as ReviewWorkflowStage,
      })
    ) {
      return;
    }

    const pitchLabel = allocationDisplays[index]?.pitchLabel ?? null;
    const presentation = resolveSceMatchPresentation({
      match,
      tenantClubName: ctx.tenantClubName,
      tenantLogoUrl: ctx.tenantLogoUrl,
      pitchLabel,
      timezone: ctx.timeZone,
    });

    const status = normalizeEventProgrammeStatus(match.status);
    const domainId = match.id;
    const resourceKey = buildProgrammeResourceKey("MATCH", domainId);

    const personTeamSeason = liveRef?.selected;

    const programmeTeamId =
      scope.kind === "TEAM"
        ? scope.teamId
        : scope.kind === "PERSON"
          ? (personTeamSeason?.teamId ?? null)
          : (match.teamId ?? null);
    const programmeTeamSeasonId =
      scope.kind === "TEAM"
        ? resolveProgrammeMatchTeamSeasonIdForTeam(
            match,
            scope.teamId,
            teamSeasonIdByTeamAndSeason,
          )
        : scope.kind === "PERSON"
          ? (personTeamSeason?.id ?? null)
          : (match.teamSeasonId ?? null);

    items.push({
      id: buildProgrammeItemId("MATCH", domainId),
      kind: "MATCH",
      domainId,
      resourceKey,
      startsAt: match.startAt,
      endsAt: match.endAt,
      allDay: false,
      presentation,
      teamId: programmeTeamId,
      teamSeasonId: programmeTeamSeasonId,
      ...(scope.kind === "PERSON" && match.programmeScopeProof ? { matchScopeProof: match.programmeScopeProof } : {}),
      orgUnitId: null,
      status,
      navigationTarget:
        buildSportingActivityDetailHref("MATCH", domainId) ??
        navigationTargetForKind("MATCH", domainId),
    });
  });

  return items;
}

function tournamentRelevantToTeam(
  tournament: Awaited<ReturnType<typeof listTournaments>>[number],
  teamId: string,
  teamSeasonId: string,
): boolean {
  if (tournament.teamSeasonId === teamSeasonId) return true;
  if (tournament.team?.id === teamId) return true;
  const participating = getTournamentParticipatingTeams(tournament);
  return participating.some((team) => team.id === teamId);
}

async function loadTournamentProgrammeItems(
  ctx: LoadContext,
  scope: ProgrammeScope,
): Promise<ProgrammeItem[]> {
  if (scope.kind === "PERSON" && (!scope.relevantTeamSeasonIds.length || !scope.relevantTeamIds.length ||
    !canActorReadEventType(ctx.actor, "TOURNAMENT"))) return [];
  const tournaments = await listTournaments(ctx.tenantId, {
    overlapsWindow: { from: ctx.rangeStart, to: ctx.rangeEnd },
  });
  const personTeamSeasons = new Map<string, { teamId: string; id: string }>();
  let personalTournamentRefs: Awaited<ReturnType<typeof loadCurrentPersonalTournamentRefs>> = new Map();
  if (scope.kind === "PERSON") {
    const eligible = tournaments.filter(t => t.tenantId === ctx.tenantId && (
      t.teamSeasonId != null && scope.relevantTeamSeasonIds.includes(t.teamSeasonId) ||
      getTournamentParticipatingTeams(t).some(team => scope.relevantTeamIds.includes(team.id))
    ));
    personalTournamentRefs = await loadCurrentPersonalTournamentRefs(ctx.actor, eligible.map(t => t.id), scope);
    for (const tournament of eligible) {
      const selected = resolvePersonalTournamentProgrammeTeamSeason(tournament, personalTournamentRefs);
      if (selected) personTeamSeasons.set(tournament.id, selected);
    }
  }

  const filtered =
    scope.kind === "TEAM"
      ? tournaments.filter((t) =>
          tournamentRelevantToTeam(t, scope.teamId, scope.teamSeasonId),
        )
      : scope.kind === "PERSON"
        ? tournaments.filter(t => personTeamSeasons.has(t.id))
        : tournaments;

  const items: ProgrammeItem[] = [];

  for (const tournament of filtered) {
    if (
      !canIncludeEventInPersonalProjection(ctx.actor, {
        id: tournament.id,
        tenantId: ctx.tenantId,
        teamId: tournament.team?.id ?? null,
        type: "TOURNAMENT",
        status: tournament.status,
        reviewStage: tournament.reviewStage as ReviewWorkflowStage,
      })
    ) {
      continue;
    }

    const presentation = resolveSceTournamentPresentation({
      tournament: scope.kind === "PERSON" ? restrictPersonalTournamentPresentation(tournament, personalTournamentRefs) : tournament,
      tenantClubName: ctx.tenantClubName,
    });

    const status = normalizeEventProgrammeStatus(tournament.status);
    const domainId = tournament.id;
    const resourceKey = buildProgrammeResourceKey("TOURNAMENT", domainId);

    items.push({
      id: buildProgrammeItemId("TOURNAMENT", domainId),
      kind: "TOURNAMENT",
      domainId,
      resourceKey,
      startsAt: new Date(tournament.startAt),
      endsAt: tournament.endAt ? new Date(tournament.endAt) : null,
      allDay: false,
      presentation,
      teamId: scope.kind === "PERSON" ? personTeamSeasons.get(tournament.id)?.teamId ?? null : tournament.team?.id ?? null,
      teamSeasonId: scope.kind === "PERSON" ? personTeamSeasons.get(tournament.id)?.id ?? null : tournament.teamSeasonId ?? null,
      orgUnitId: null,
      status,
      navigationTarget:
        buildSportingActivityDetailHref("TOURNAMENT", domainId) ??
        navigationTargetForKind("TOURNAMENT", domainId),
    });
  }

  return items;
}

async function loadClubEventProgrammeItems(
  ctx: LoadContext,
  scope: ProgrammeScope,
): Promise<ProgrammeItem[]> {
  const events = await prisma.event.findMany({
    where: {
      tenantId: ctx.tenantId,
      type: "OTHER",
      startAt: { gte: ctx.rangeStart, lte: ctx.rangeEnd },
      ...clubEventManagementVisibilityWhere(true),
    },
    orderBy: [{ startAt: "asc" }, { id: "asc" }],
    select: {
      id: true,
      tenantId: true,
      teamId: true,
      teamSeasonId: true,
      title: true,
      status: true,
      reviewStage: true,
      startAt: true,
      endAt: true,
      allDay: true,
      location: true,
      organizerName: true,
      clubEventOrganisationalScope: true,
      clubEventOrganisationalAudienceTeams: { select: { teamId: true } },
      clubEventOrganisationalAudienceOrgUnits: { select: { orgUnitId: true } },
      team: { select: { id: true, orgUnitId: true, name: true } },
    },
  });

  const teamOrgUnitByTeamId = new Map<string, string | null>();
  if (scope.kind === "CLUB") {
    const teams = await prisma.team.findMany({
      where: { tenantId: ctx.tenantId },
      select: { id: true, orgUnitId: true },
    });
    for (const team of teams) {
      teamOrgUnitByTeamId.set(team.id, team.orgUnitId);
    }
  }

  const items: ProgrammeItem[] = [];

  for (const event of events) {
    if (
      !canIncludeEventInPersonalProjection(ctx.actor, {
        id: event.id,
        tenantId: event.tenantId,
        teamId: event.teamId,
        type: "OTHER",
        status: event.status,
        reviewStage: event.reviewStage,
      })
    ) {
      continue;
    }

    const audience = clubEventAudienceFromRow(event);

    if (scope.kind === "TEAM") {
      if (
        !isClubEventRelevantToTeamProgrammeContext(audience, {
          teamId: scope.teamId,
          orgUnitId: scope.orgUnitId,
        })
      ) {
        continue;
      }
    }

    if (scope.kind === "PERSON") {
      const personRelevant = await isClubEventRelevantToPersonProgrammeScope({
        tenantId: ctx.tenantId,
        audience,
        scope,
      });
      if (!personRelevant) {
        continue;
      }
    }

    const legacyPresentation = buildGenericSportingEventPresentation({
      resourceKey: buildProgrammeResourceKey("CLUB_EVENT", event.id),
      title: event.title,
      typeLabel: "Veranstaltung",
      teamName: event.team?.name ?? undefined,
      location: event.location,
      startAt: event.startAt,
      endAt: event.endAt,
      allDay: event.allDay,
      status: normalizeEventProgrammeStatus(event.status),
      eventType: "OTHER",
    });

    const presentation = attachSceClubEventTenantClubIdentity(
      resolveSceClubEventPresentationFromLegacy(legacyPresentation, {
        organiserDisplayName: event.organizerName ?? ctx.tenantClubName,
      }),
      ctx,
    );

    const status = normalizeEventProgrammeStatus(event.status);
    const domainId = event.id;
    const resourceKey = buildProgrammeResourceKey("CLUB_EVENT", domainId);

    const primaryTeamId = audience.teamIds[0] ?? event.teamId ?? null;
    const orgUnitId =
      primaryTeamId != null
        ? (teamOrgUnitByTeamId.get(primaryTeamId) ?? event.team?.orgUnitId ?? null)
        : (audience.orgUnitIds[0] ?? event.team?.orgUnitId ?? null);

    items.push({
      id: buildProgrammeItemId("CLUB_EVENT", domainId),
      kind: "CLUB_EVENT",
      domainId,
      resourceKey,
      startsAt: event.startAt,
      endsAt: event.endAt,
      allDay: event.allDay,
      presentation,
      teamId: primaryTeamId,
      teamSeasonId: event.teamSeasonId,
      orgUnitId,
      status,
      navigationTarget: navigationTargetForKind("CLUB_EVENT", domainId),
    });
  }

  return items;
}

export async function loadProgrammeSourceItems(
  scope: ProgrammeScope,
  ctx: LoadContext,
): Promise<ProgrammeItem[]> {
  const [training, matches, tournaments, clubEvents] = await Promise.all([
    loadTrainingProgrammeItems(ctx, scope),
    scope.kind === "TEAM" && scope.showMatches === false ? [] : loadMatchProgrammeItems(ctx, scope),
    loadTournamentProgrammeItems(ctx, scope),
    loadClubEventProgrammeItems(ctx, scope),
  ]);

  return [...training, ...matches, ...tournaments, ...clubEvents];
}
