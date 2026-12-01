import { prisma } from "@/lib/db/prisma";
import { resolveTeamSeasonIdForTeamAndSeason } from "@/lib/planning/resolve-team-season-id";
import {
  fetchMatchDayBench,
  fetchMatchDayEvents,
  fetchMatchDayPlayers,
} from "@/lib/integrations/sfv/client";
import { SFV_PROVIDER } from "@/lib/integrations/sfv/season-bridge";
import { SfvError, toSafePublicError } from "@/lib/integrations/sfv/errors";
import { getMatchcenterLifecycleStage } from "@/lib/matchcenter/match-lifecycle";
import {
  buildSfvSpieldetailsPayload,
  type SfvSpieldetailsPayload,
} from "@/lib/matchcenter/sfv-spieldetails-presentation";
import {
  operatorHintForSfvCode,
  primaryFailureCodeFromSectionErrors,
  type SfvSpieldetailsFetchDiagnostics,
} from "@/lib/matchcenter/sfv-spieldetails-fetch-diagnostics";

export type SfvSpieldetailsAccessDeniedReason =
  | "NOT_FOUND"
  | "NOT_COMPLETED"
  | "NO_SFV_MAPPING"
  | "SPIELDETAILS_TEAM_NOT_CONFIGURED"
  | "NOT_DESIGNATED_SPIELDETAILS_TEAM"
  | "NO_SFV_TEAM_MAPPING"
  | "SFV_DISABLED";

export class SfvSpieldetailsAccessError extends Error {
  constructor(
    public readonly reason: SfvSpieldetailsAccessDeniedReason,
    message: string,
  ) {
    super(message);
    this.name = "SfvSpieldetailsAccessError";
  }
}

type EligibleMatchContext = {
  tenantId: string;
  eventId: string;
  externalMatchId: number;
};

export async function resolveEligibleMatch(
  tenantId: string,
  matchId: string,
): Promise<EligibleMatchContext> {
  const event = await prisma.event.findFirst({
    where: {
      id: matchId,
      tenantId,
      type: "MATCH",
    },
    select: {
      id: true,
      tenantId: true,
      status: true,
      startAt: true,
      teamId: true,
      teamSeasonId: true,
      seasonId: true,
      matchExternalMapping: {
        select: {
          provider: true,
          externalMatchId: true,
        },
      },
    },
  });

  if (!event) {
    throw new SfvSpieldetailsAccessError("NOT_FOUND", "Spiel nicht gefunden.");
  }

  const lifecycle = getMatchcenterLifecycleStage({
    status: event.status,
    startAt: event.startAt,
    synchronization: { providerMatchStateName: null },
  });
  if (lifecycle !== "COMPLETED") {
    throw new SfvSpieldetailsAccessError(
      "NOT_COMPLETED",
      "Spieldetails sind nur für abgeschlossene Spiele verfügbar.",
    );
  }

  const mapping = event.matchExternalMapping;
  if (
    !mapping ||
    mapping.provider !== SFV_PROVIDER ||
    !Number.isInteger(mapping.externalMatchId) ||
    mapping.externalMatchId <= 0
  ) {
    throw new SfvSpieldetailsAccessError(
      "NO_SFV_MAPPING",
      "Keine SFV-Spielzuordnung für dieses Spiel.",
    );
  }

  const sfvConfig = await prisma.tenantSfvConfig.findUnique({
    where: { tenantId },
    select: { enabled: true, spieldetailsTeamId: true },
  });
  if (!sfvConfig?.enabled) {
    throw new SfvSpieldetailsAccessError(
      "SFV_DISABLED",
      "SFV-Integration ist für diesen Mandanten nicht aktiv.",
    );
  }

  if (!sfvConfig.spieldetailsTeamId) {
    throw new SfvSpieldetailsAccessError(
      "SPIELDETAILS_TEAM_NOT_CONFIGURED",
      "Spieldetails sind für diesen Mandanten nicht freigeschaltet.",
    );
  }

  if (!event.teamId || event.teamId !== sfvConfig.spieldetailsTeamId) {
    throw new SfvSpieldetailsAccessError(
      "NOT_DESIGNATED_SPIELDETAILS_TEAM",
      "Spieldetails sind nur für die konfigurierte Mannschaft verfügbar.",
    );
  }

  const resolvedTeamSeasonId =
    event.teamSeasonId?.trim() ||
    (await resolveTeamSeasonIdForTeamAndSeason(tenantId, event.teamId, event.seasonId));

  const teamMapping = await prisma.teamExternalMapping.findFirst({
    where: {
      tenantId,
      teamId: event.teamId,
      provider: SFV_PROVIDER,
      providerIsActive: true,
      OR: resolvedTeamSeasonId
        ? [{ teamSeasonId: resolvedTeamSeasonId }, { teamSeasonId: null }]
        : [{ teamSeasonId: null }],
    },
    select: { id: true },
  });

  if (!teamMapping) {
    throw new SfvSpieldetailsAccessError(
      "NO_SFV_TEAM_MAPPING",
      "Spieldetails erfordern ein zugeordnetes Vereinsteam mit SFV-Mapping.",
    );
  }

  return {
    tenantId,
    eventId: event.id,
    externalMatchId: mapping.externalMatchId,
  };
}

const SFV_SPIELDETAILS_SECTION_DEADLINE_MS = 12_000;

type SpieldetailsSectionLoadError = {
  code: string;
  message: string;
  upstreamHttpStatus: number | null;
  upstreamSubresource: string | null;
  upstreamCorrelationId: string | null;
};

async function loadSection<T>(
  loader: () => Promise<T[]>,
): Promise<{
  data: T[] | null;
  error: SpieldetailsSectionLoadError | null;
  elapsedMs: number;
}> {
  const started = Date.now();
  try {
    const data = await Promise.race([
      loader(),
      new Promise<never>((_, reject) => {
        setTimeout(() => {
          reject(new SfvError("SFV_TIMEOUT", "SFV request timed out."));
        }, SFV_SPIELDETAILS_SECTION_DEADLINE_MS);
      }),
    ]);
    return { data, error: null, elapsedMs: Date.now() - started };
  } catch (error) {
    const safe = toSafePublicError(error);
    const upstream = error instanceof SfvError ? error.upstream : undefined;
    return {
      data: null,
      error: {
        code: safe.code,
        message: safe.message,
        upstreamHttpStatus: upstream?.upstreamHttpStatus ?? null,
        upstreamSubresource: upstream?.upstreamSubresource ?? null,
        upstreamCorrelationId: upstream?.upstreamCorrelationId ?? null,
      },
      elapsedMs: Date.now() - started,
    };
  }
}

function sectionDiagnostic(
  section: "players" | "bench" | "events",
  loaded: { elapsedMs: number; error: SpieldetailsSectionLoadError | null },
): SfvSpieldetailsFetchDiagnostics["sections"][number] {
  return {
    section,
    elapsedMs: loaded.elapsedMs,
    errorCode: loaded.error?.code ?? null,
    upstreamHttpStatus: loaded.error?.upstreamHttpStatus ?? null,
    upstreamSubresource: loaded.error?.upstreamSubresource ?? null,
    upstreamCorrelationId: loaded.error?.upstreamCorrelationId ?? null,
  };
}

export type LoadSfvSpieldetailsResult = {
  payload: SfvSpieldetailsPayload;
  diagnostics: SfvSpieldetailsFetchDiagnostics;
};

export async function loadSfvSpieldetailsForMatch(
  tenantId: string,
  matchId: string,
): Promise<SfvSpieldetailsPayload> {
  const { payload } = await loadSfvSpieldetailsForMatchWithDiagnostics(tenantId, matchId);
  return payload;
}

export type SpieldetailsUpstreamSection = "players" | "bench" | "events";

const ALL_UPSTREAM_SECTIONS: SpieldetailsUpstreamSection[] = ["players", "bench", "events"];

export async function loadSfvSpieldetailsForMatchWithDiagnostics(
  tenantId: string,
  matchId: string,
  options?: { sections?: SpieldetailsUpstreamSection[] },
): Promise<LoadSfvSpieldetailsResult> {
  const serviceStarted = Date.now();
  const ctx = await resolveEligibleMatch(tenantId, matchId);
  const accessMs = Date.now() - serviceStarted;

  const requested = options?.sections?.length
    ? ALL_UPSTREAM_SECTIONS.filter((section) => options.sections!.includes(section))
    : ALL_UPSTREAM_SECTIONS;

  const sfvFetchStarted = Date.now();
  const players =
    requested.includes("players")
      ? await loadSection(() => fetchMatchDayPlayers(ctx.externalMatchId))
      : { data: null as Awaited<ReturnType<typeof fetchMatchDayPlayers>> | null, error: null, elapsedMs: 0 };
  const bench =
    requested.includes("bench")
      ? await loadSection(() => fetchMatchDayBench(ctx.externalMatchId))
      : { data: null, error: null, elapsedMs: 0 };
  const events =
    requested.includes("events")
      ? await loadSection(() => fetchMatchDayEvents(ctx.externalMatchId))
      : { data: null, error: null, elapsedMs: 0 };
  const sfvParallelMs = Date.now() - sfvFetchStarted;

  const payload = buildSfvSpieldetailsPayload({
    players: players.data,
    bench: bench.data,
    events: events.data,
    playersError: players.error,
    benchError: bench.error,
    eventsError: events.error,
    skippedSections: {
      players: !requested.includes("players"),
      bench: !requested.includes("bench"),
      events: !requested.includes("events"),
    },
  });

  const primaryFailureCode = primaryFailureCodeFromSectionErrors(payload);
  const serviceElapsedMs = Date.now() - serviceStarted;
  const handlerOverheadMs = Math.max(0, serviceElapsedMs - accessMs - sfvParallelMs);
  const diagnostics = {
    accessMs,
    sfvParallelMs,
    handlerOverheadMs,
    sections: [
      ...(requested.includes("players") ? [sectionDiagnostic("players", players)] : []),
      ...(requested.includes("bench") ? [sectionDiagnostic("bench", bench)] : []),
      ...(requested.includes("events") ? [sectionDiagnostic("events", events)] : []),
    ],
    primaryFailureCode,
    operatorHint: operatorHintForSfvCode(primaryFailureCode),
  };

  console.info("[sfv-spieldetails-timing]", {
    matchId,
    tenantId,
    serviceElapsedMs,
    accessMs,
    sfvParallelMs,
    handlerOverheadMs,
    primaryFailureCode,
    sectionCodes: diagnostics.sections.map((s) => s.errorCode),
    upstreamHttpStatusBySection: Object.fromEntries(
      diagnostics.sections.map((section) => [section.section, section.upstreamHttpStatus]),
    ),
    upstreamCorrelationBySection: Object.fromEntries(
      diagnostics.sections
        .filter((section) => section.upstreamCorrelationId)
        .map((section) => [section.section, section.upstreamCorrelationId]),
    ),
  });

  return { payload, diagnostics };
}

export function mapSfvSpieldetailsAccessErrorToHttpStatus(
  reason: SfvSpieldetailsAccessDeniedReason,
): number {
  switch (reason) {
    case "NOT_FOUND":
      return 404;
    case "NOT_COMPLETED":
    case "NO_SFV_MAPPING":
    case "SPIELDETAILS_TEAM_NOT_CONFIGURED":
    case "NOT_DESIGNATED_SPIELDETAILS_TEAM":
    case "NO_SFV_TEAM_MAPPING":
      return 403;
    case "SFV_DISABLED":
      return 503;
    default:
      return 403;
  }
}