import type {
  SfvMatchDayBenchPlayer,
  SfvMatchDayEvent,
  SfvMatchDayPlayer,
} from "@/lib/integrations/sfv/match-spieldetails-types";
import type { MatchcenterMatchSummary } from "@/lib/matchcenter/types";
import { getMatchcenterLifecycleStage, isMatchCompleted } from "@/lib/matchcenter/match-lifecycle";
/** Client-safe provider key — do not import season-bridge here (pulls Prisma into client bundles). */
const SFV_PROVIDER = "SFV";

export type SfvSpieldetailsPersonRow = {
  jerseyNumber: number | null;
  displayName: string;
  roleLabel: string | null;
  side: "HOME" | "AWAY";
};

export type SfvSpieldetailsSubstitutionRow = {
  minuteLabel: string;
  playerOff: string;
  playerOn: string;
  jerseyOff: number | null;
  jerseyOn: number | null;
  side: "HOME" | "AWAY";
};

export type SfvSpieldetailsPayload = {
  starters: SfvSpieldetailsPersonRow[];
  bench: SfvSpieldetailsPersonRow[];
  substitutions: SfvSpieldetailsSubstitutionRow[];
  /**
   * Official Spielbericht — not present in OpenAPI MatchDetail; left null until verified.
   */
  officialReportText: null;
  officialReportUrl: null;
  loadState: "complete" | "partial" | "empty";
  sectionErrors: Array<{ section: "starters" | "bench" | "substitutions"; code: string; message: string }>;
};

function formatPlayerName(input: {
  jerseyNumber?: number;
  firstname?: string | null;
  name?: string | null;
  secondName?: string | null;
  personName?: string | null;
}): { jerseyNumber: number | null; displayName: string } {
  const jersey =
    typeof input.jerseyNumber === "number" && input.jerseyNumber > 0
      ? input.jerseyNumber
      : null;
  const parts = [input.firstname, input.name, input.secondName, input.personName].filter(
    (p) => typeof p === "string" && p.trim().length > 0,
  ) as string[];
  const displayName = parts.join(" ").trim() || "Unbekannt";
  return { jerseyNumber: jersey, displayName };
}

function formatSubstitutionMinute(event: SfvMatchDayEvent): string {
  const base = event.minute > 0 ? `${event.minute}'` : "0'";
  if (event.additionalMinute > 0) {
    return `${base}+${event.additionalMinute}`;
  }
  return base;
}

export function isSubstitutionMatchEvent(event: SfvMatchDayEvent): boolean {
  return (
    (event.substitutePlayerId != null && event.substitutePlayerId > 0) ||
    (event.substitutePlayerName != null && event.substitutePlayerName.trim().length > 0)
  );
}

export function mapSfvSpieldetailsPlayers(players: SfvMatchDayPlayer[]): SfvSpieldetailsPersonRow[] {
  return players.map((player) => {
    const { jerseyNumber, displayName } = formatPlayerName({
      jerseyNumber: player.jerseyNumber,
      firstname: player.firstname,
      name: player.name,
      secondName: player.secondName,
    });
    return {
      jerseyNumber,
      displayName,
      roleLabel: player.assignmentRoleName ?? player.positionName ?? null,
      side: player.isHomeTeam ? "HOME" : "AWAY",
    };
  });
}

export function mapSfvSpieldetailsBench(bench: SfvMatchDayBenchPlayer[]): SfvSpieldetailsPersonRow[] {
  return bench.map((row) => {
    const { jerseyNumber, displayName } = formatPlayerName({
      personName: row.personName,
    });
    return {
      jerseyNumber,
      displayName,
      roleLabel: row.roleCategoryName ?? row.eventTypeName ?? null,
      side: row.isHomeTeam ? "HOME" : "AWAY",
    };
  });
}

export function mapSfvSpieldetailsSubstitutions(events: SfvMatchDayEvent[]): SfvSpieldetailsSubstitutionRow[] {
  return events.filter(isSubstitutionMatchEvent).map((event) => ({
    minuteLabel: formatSubstitutionMinute(event),
    playerOff: event.personName?.trim() || "Unbekannt",
    playerOn: event.substitutePlayerName?.trim() || "Unbekannt",
    jerseyOff: event.jerseyNumber > 0 ? event.jerseyNumber : null,
    jerseyOn:
      event.substitutePlayerJerseyNumber > 0 ? event.substitutePlayerJerseyNumber : null,
    side: event.isHomeTeam ? "HOME" : "AWAY",
  }));
}

export function buildSfvSpieldetailsPayload(input: {
  players: SfvMatchDayPlayer[] | null;
  bench: SfvMatchDayBenchPlayer[] | null;
  events: SfvMatchDayEvent[] | null;
  playersError: { code: string; message: string } | null;
  benchError: { code: string; message: string } | null;
  eventsError: { code: string; message: string } | null;
}): SfvSpieldetailsPayload {
  const starters = input.players ? mapSfvSpieldetailsPlayers(input.players) : [];
  const benchRows = input.bench ? mapSfvSpieldetailsBench(input.bench) : [];
  const substitutions = input.events ? mapSfvSpieldetailsSubstitutions(input.events) : [];

  const sectionErrors: SfvSpieldetailsPayload["sectionErrors"] = [];
  if (input.playersError) {
    sectionErrors.push({ section: "starters", ...input.playersError });
  }
  if (input.benchError) {
    sectionErrors.push({ section: "bench", ...input.benchError });
  }
  if (input.eventsError) {
    sectionErrors.push({ section: "substitutions", ...input.eventsError });
  }

  const hasData = starters.length > 0 || benchRows.length > 0 || substitutions.length > 0;
  const loadState = sectionErrors.length > 0 ? (hasData ? "partial" : "empty") : hasData ? "complete" : "empty";

  return {
    starters,
    bench: benchRows,
    substitutions,
    officialReportText: null,
    officialReportUrl: null,
    loadState,
    sectionErrors,
  };
}

/**
 * Client-side candidate check — server route re-validates tenant, mapping, and first-team SFV link.
 */
export function isSfvSpieldetailsUiCandidate(
  match: Pick<MatchcenterMatchSummary, "status" | "source" | "teamId" | "synchronization" | "startAt">,
): boolean {
  if (!match.teamId) return false;
  if (!isMatchCompleted(match) && getMatchcenterLifecycleStage(match) !== "COMPLETED") {
    return false;
  }
  const provider = match.source.provider?.trim().toUpperCase() ?? "";
  const externalMatchId = match.source.externalMatchId;
  return provider === SFV_PROVIDER && externalMatchId != null && externalMatchId > 0;
}

export function isTeamCockpitSfvSpieldetailsCandidate(input: {
  status: string;
  lifecycle: string;
  provider: string | null;
  externalMatchId: number | null;
}): boolean {
  if (input.lifecycle !== "COMPLETED" && input.status.trim().toUpperCase() !== "COMPLETED") {
    return false;
  }
  const provider = input.provider?.trim().toUpperCase() ?? "";
  return provider === SFV_PROVIDER && input.externalMatchId != null && input.externalMatchId > 0;
}