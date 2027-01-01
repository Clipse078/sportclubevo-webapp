/**
 * Server composition — single Planung payload for Tournament workspace.
 */

import { prisma } from "@/lib/db/prisma";
import { analyseTournamentFeasibilityForTournament } from "@/lib/tournament-scheduling/feasibility-service";
import { listTournamentFixtureAssignmentsForVersion } from "@/lib/tournament-scheduling/assignment-service";
import { listTournamentBreaks } from "@/lib/tournament-scheduling/tournament-break-service";
import { listTournamentPitches } from "@/lib/tournament-scheduling/tournament-pitch-service";
import { assessTournamentTiming } from "@/lib/tournament-scheduling/smart-timing";
import { resolveFixtureDependencies } from "@/lib/tournament-scheduling/schedule-optimiser/dependencies";
import { listTournamentScheduleEngineFixtures } from "@/lib/tournament-scheduling/schedule-engine-load-service";
import { toFeasibilityFixtures } from "@/lib/tournament-scheduling/smart-timing/prepare-context";
import { assessPlanungScheduleConsistency } from "./assess-planung-schedule-consistency";
import {
  loadTournamentScheduleOptimisationContext,
  resolveTournamentSchedulingConfig,
} from "@/lib/tournament-scheduling/feasibility-service";
import {
  recordPlanungFeasibilityAnalysis,
  recordPlanungSmartTimingAssessment,
  recordPlanungViewModelLoad,
} from "./planung-load-telemetry";
import {
  resolveTournamentPlannerOwnership,
} from "@/lib/tournament-scheduling/planner-eligibility";
import { buildTournamentPlanungViewModel } from "./build-planung-view-model";
import type { PlanungDomainSnapshot } from "./build-planung-view-model";
import type { TournamentPlanungViewModel } from "./types";
import { resolveTournamentParticipantLogoUrl } from "../club-identity";
import { resolveProgrammeCategoryFromTeamAgeGroups } from "@/lib/tournament-scheduling/programme-templates/programme-template-category";

export async function loadTournamentPlanungViewModel(params: {
  tenantId: string;
  tournamentId: string;
  timezone: string;
  tenantName: string | null;
  tenantLogoUrl: string | null;
  regenerationMetrics?: PlanungDomainSnapshot["regenerationMetrics"];
  /** When set, overrides consistency assessment (e.g. after home/away preference change). */
  scheduleConsistencyOverride?: import("./assess-planung-schedule-consistency").PlanungScheduleConsistencyStatus;
}): Promise<TournamentPlanungViewModel> {
  recordPlanungViewModelLoad();
  const event = await prisma.event.findFirst({
    where: { id: params.tournamentId, tenantId: params.tenantId, type: "TOURNAMENT" },
    select: {
      id: true,
      homeAway: true,
      organizerName: true,
      startAt: true,
      endAt: true,
    },
  });
  if (!event) {
    throw new Error("Tournament not found");
  }

  const ownership = resolveTournamentPlannerOwnership({
    homeAway: event.homeAway,
    organizerName: event.organizerName,
    tenantName: params.tenantName,
  });

  const workingVersion = await prisma.tournamentScheduleVersion.findFirst({
    where: { tenantId: params.tenantId, eventId: params.tournamentId, status: "WORKING" },
    select: { id: true, revision: true },
  });

  const [
    pitches,
    breaks,
    fixturesRaw,
    participantRows,
    schedulingConfig,
    fixtureResults,
    groupsRaw,
    rankingConfig,
    competitionConfig,
  ] = await Promise.all([
    listTournamentPitches(params.tenantId, params.tournamentId),
    listTournamentBreaks(params.tenantId, params.tournamentId),
    prisma.tournamentFixture.findMany({
      where: { tenantId: params.tenantId, eventId: params.tournamentId },
      orderBy: [
        { stageKey: "asc" },
        { roundIndex: "asc" },
        { slotIndexInRound: "asc" },
        { id: "asc" },
      ],
      include: {
        phase: { select: { label: true, phaseType: true } },
        group: { select: { label: true } },
        sides: {
          orderBy: { side: "asc" },
          include: {
            qualificationSource: {
              include: {
                sourceGroup: { select: { label: true } },
                sourceFixture: {
                  select: { roundIndex: true, slotIndexInRound: true },
                },
              },
            },
          },
        },
      },
    }),
    prisma.tournamentParticipant.findMany({
      where: { tenantId: params.tenantId, eventId: params.tournamentId },
      orderBy: [{ displayOrder: "asc" }, { id: "asc" }],
      include: {
        team: { select: { id: true, ageGroup: true } },
        externalClub: {
          select: {
            id: true,
            name: true,
            shortName: true,
            alternativeName: true,
            logoUrl: true,
          },
        },
        externalTeam: {
          select: {
            name: true,
            shortName: true,
            alternativeName: true,
            logoUrl: true,
            externalClub: {
              select: {
                name: true,
                shortName: true,
                alternativeName: true,
                logoUrl: true,
              },
            },
          },
        },
      },
    }),
    resolveTournamentSchedulingConfig(params.tenantId, workingVersion?.id ?? null),
    prisma.tournamentFixtureResult.findMany({
      where: { tenantId: params.tenantId, fixture: { eventId: params.tournamentId } },
      select: {
        fixtureId: true,
        state: true,
        scoreSideA: true,
        scoreSideB: true,
        winnerParticipantId: true,
        revision: true,
      },
    }),
    prisma.tournamentGroup.findMany({
      where: { tenantId: params.tenantId, eventId: params.tournamentId },
      orderBy: { displayOrder: "asc" },
      include: {
        memberships: { select: { tournamentParticipantId: true } },
      },
    }),
    prisma.tournamentRankingConfiguration.findUnique({
      where: { eventId: params.tournamentId },
    }),
    prisma.tournamentCompetitionConfiguration.findFirst({
      where: { tenantId: params.tenantId, eventId: params.tournamentId },
      select: { fixtureHomeAwayRelevance: true },
    }),
  ]);

  const fixtureHomeAwayRelevance =
    competitionConfig?.fixtureHomeAwayRelevance === "ON" ? "ON" : "OFF";

  const assignments =
    workingVersion != null
      ? await listTournamentFixtureAssignmentsForVersion(params.tenantId, workingVersion.id)
      : [];

  const participants = participantRows.map((row) => {
    const crestUrl = resolveTournamentParticipantLogoUrl(
      {
        team: row.team,
        externalClub: row.externalClub,
        externalTeam: row.externalTeam,
      },
      params.tenantLogoUrl,
    );
    const displayName = row.displayName?.trim() || row.manualLabel?.trim() || "Teilnehmer";
    return {
      participantId: row.id,
      displayName,
      crestUrl,
      accessibleLabel: displayName,
    };
  });

  const fixtures = fixturesRaw.map((f) => ({
    id: f.id,
    stageKey: f.stageKey,
    roundIndex: f.roundIndex,
    slotIndexInRound: f.slotIndexInRound,
    tournamentGroupId: f.tournamentGroupId,
    phaseType: f.phase?.phaseType ?? null,
    sideAParticipantId: f.sideAParticipantId,
    sideBParticipantId: f.sideBParticipantId,
    phaseLabel: f.phase?.label ?? null,
    groupLabel: f.group?.label ?? null,
    sides: f.sides.map((s) => ({
      side: s.side,
      sourceType: s.sourceType,
      participantId: s.participantId,
      qualification: s.qualificationSource
        ? {
            sourceType: s.qualificationSource.sourceType,
            rank: s.qualificationSource.rank,
            sourceGroupLabel: s.qualificationSource.sourceGroup?.label ?? null,
            sourceFixture: s.qualificationSource.sourceFixture
              ? {
                  roundIndex: s.qualificationSource.sourceFixture.roundIndex,
                  slotIndexInRound: s.qualificationSource.sourceFixture.slotIndexInRound,
                }
              : null,
          }
        : null,
    })),
  }));

  let feasibility = null;
  let smartTiming = null;
  const optimisation = null;
  let scheduleConsistencyStatus: ReturnType<typeof assessPlanungScheduleConsistency> | null = null;

  const hasPersistedSchedule = assignments.length > 0;

  if (ownership === "TENANT_ORGANISED" && event.startAt && event.endAt && fixtures.length > 0) {
    if (hasPersistedSchedule) {
      const loaded = await loadTournamentScheduleOptimisationContext(
        params.tenantId,
        params.tournamentId,
        workingVersion?.id ?? null,
      );
      const feasibilityBreaks = breaks.map((b) => ({
        breakId: b.id,
        startUtcMs: new Date(b.startAt).getTime(),
        endUtcMs: new Date(b.endAt).getTime(),
        scope: b.scope,
        tournamentPitchIds: [...b.tournamentPitchIds],
      }));
      const playableWindow = {
        startUtcMs: loaded.tournamentWindow.startUtcMs,
        endUtcMs: loaded.tournamentWindow.endUtcMs,
      };
      const feasibilityPitches = pitches.map((p) => ({
        tournamentPitchId: p.id,
        displayOrder: p.displayOrder,
        label: p.label,
        playableIntervals: [playableWindow],
      }));

      scheduleConsistencyStatus =
        params.scheduleConsistencyOverride ??
        assessPlanungScheduleConsistency({
          tournamentWindow: loaded.tournamentWindow,
          config: {
            matchDurationMinutes: schedulingConfig.matchDurationMinutes,
            transitionMinutes: schedulingConfig.transitionMinutes,
            minRestMinutes: schedulingConfig.minRestMinutes,
          },
          fixtures: toFeasibilityFixtures(loaded.engineFixtures),
          assignments: assignments.map((a) => ({
            fixtureId: a.fixtureId,
            tournamentPitchId: a.tournamentPitchId,
            startAt: a.startAt,
            endAt: a.endAt,
            scheduleLockDimension: a.scheduleLockDimension,
          })),
          pitches: feasibilityPitches,
          breaks: feasibilityBreaks,
          dependencies: resolveFixtureDependencies(loaded.engineFixtures),
        });
    } else {
      recordPlanungFeasibilityAnalysis();
      const feasibilityLoad = await analyseTournamentFeasibilityForTournament({
        tenantId: params.tenantId,
        tournamentId: params.tournamentId,
        scheduleVersionId: workingVersion?.id ?? null,
      });
      feasibility = feasibilityLoad.feasibility;

      const engineFixtures = await listTournamentScheduleEngineFixtures(
        params.tenantId,
        params.tournamentId,
      );

      recordPlanungSmartTimingAssessment();
      smartTiming = assessTournamentTiming({
        mode: "FIXED_ASSESSMENT",
        tournamentWindow: feasibilityLoad.tournamentWindow,
        config: {
          matchDurationMinutes: schedulingConfig.matchDurationMinutes,
          transitionMinutes: schedulingConfig.transitionMinutes,
          minRestMinutes: schedulingConfig.minRestMinutes,
        },
        fixtures: engineFixtures,
        participants: participantRows.map((p) => ({ participantId: p.id })),
        tournamentPitches: pitches.map((p) => ({
          tournamentPitchId: p.id,
          displayOrder: p.displayOrder,
          label: p.label,
        })),
        breaks: breaks.map((b) => ({
          breakId: b.id,
          startUtcMs: new Date(b.startAt).getTime(),
          endUtcMs: new Date(b.endAt).getTime(),
          scope: b.scope,
          tournamentPitchIds: [...b.tournamentPitchIds],
        })),
      });
    }
  }

  const programmeCategoryContext = resolveProgrammeCategoryFromTeamAgeGroups(
    participantRows.map((row) => row.team?.ageGroup ?? null),
  ).categoryContext;

  const snapshot: PlanungDomainSnapshot = {
    tournamentId: params.tournamentId,
    ownership,
    timezone: params.timezone,
    windowStartUtc: event.startAt?.toISOString() ?? null,
    windowEndUtc: event.endAt?.toISOString() ?? null,
    scheduleVersionId: workingVersion?.id ?? null,
    scheduleRevision: workingVersion?.revision ?? null,
    schedulingConfig: {
      matchDurationMinutes: schedulingConfig.matchDurationMinutes,
      transitionMinutes: schedulingConfig.transitionMinutes,
      minRestMinutes: schedulingConfig.minRestMinutes,
    },
    pitches,
    breaks: breaks.map((b) => ({
      id: b.id,
      label: b.label,
      startAt: b.startAt,
      endAt: b.endAt,
      scope: b.scope,
      tournamentPitchIds: b.tournamentPitchIds,
    })),
    fixtures,
    assignments: assignments.map((a) => ({
      id: a.id,
      fixtureId: a.fixtureId,
      tournamentPitchId: a.tournamentPitchId,
      startAt: a.startAt,
      endAt: a.endAt,
      scheduleLockDimension: a.scheduleLockDimension,
    })),
    participants,
    participantCount: participantRows.length,
    fixtureCount: fixtures.length,
    feasibility,
    smartTiming,
    optimisation,
    regenerationMetrics: params.regenerationMetrics,
    fixtureResults: fixtureResults.map((r) => ({
      fixtureId: r.fixtureId,
      state: r.state,
      scoreSideA: r.scoreSideA,
      scoreSideB: r.scoreSideB,
      winnerParticipantId: r.winnerParticipantId,
      revision: r.revision,
    })),
    groups: groupsRaw.map((g) => ({
      id: g.id,
      label: g.label,
      participantIds: g.memberships.map((m) => m.tournamentParticipantId),
    })),
    rankingConfiguration: rankingConfig
      ? {
          winPoints: rankingConfig.winPoints,
          drawPoints: rankingConfig.drawPoints,
          lossPoints: rankingConfig.lossPoints,
          tiebreakOrder: rankingConfig.tiebreakOrder,
        }
      : {
          winPoints: 3,
          drawPoints: 1,
          lossPoints: 0,
          tiebreakOrder: ["POINTS", "GOAL_DIFFERENCE", "GOALS_SCORED", "HEAD_TO_HEAD"],
        },
    scheduleConsistencyStatus,
    fixtureHomeAwayRelevance,
    programmeCategoryContext,
  };

  return buildTournamentPlanungViewModel(snapshot);
}
