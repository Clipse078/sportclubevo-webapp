import type {
  SfvMatchDayBenchPlayer,
  SfvMatchDayEvent,
  SfvMatchDayPlayer,
} from "@/lib/integrations/sfv/match-spieldetails-types";
import {
  groupSpieldetailsRosterForSide,
  type SfvSpieldetailsRosterGroup,
} from "./sfv-spieldetails-roster";
import {
  buildSfvSpieldetailsTimeline,
  formatMatchEventMinute,
  isSubstitutionMatchEvent,
  mapSfvSpieldetailsCards,
  mapSfvSpieldetailsGoals,
  type SfvSpieldetailsCardRow,
  type SfvSpieldetailsGoalRow,
  type SfvSpieldetailsTimelineRow,
} from "./sfv-spieldetails-events";

export type {
  SfvSpieldetailsCardRow,
  SfvSpieldetailsGoalRow,
  SfvSpieldetailsTimelineRow,
} from "./sfv-spieldetails-events";
export {
  classifyMatchDayEvent,
  isSubstitutionMatchEvent,
} from "./sfv-spieldetails-events";

export type SfvSpieldetailsSectionKey =
  | "starters"
  | "bench"
  | "goals"
  | "cards"
  | "substitutions"
  | "timeline";

export type SfvSpieldetailsSectionStatus = "available" | "unavailable" | "empty";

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

export type { SfvSpieldetailsRosterGroup } from "./sfv-spieldetails-roster";

export type SfvSpieldetailsPayload = {
  starters: SfvSpieldetailsPersonRow[];
  bench: SfvSpieldetailsPersonRow[];
  goals: SfvSpieldetailsGoalRow[];
  cards: SfvSpieldetailsCardRow[];
  substitutions: SfvSpieldetailsSubstitutionRow[];
  timeline: SfvSpieldetailsTimelineRow[];
  rosterHome: SfvSpieldetailsRosterGroup[];
  rosterAway: SfvSpieldetailsRosterGroup[];
  sectionStatus: Record<SfvSpieldetailsSectionKey, SfvSpieldetailsSectionStatus>;
  /**
   * Official Spielbericht — not present in OpenAPI MatchDetail; left null until verified.
   */
  officialReportText: null;
  officialReportUrl: null;
  /**
   * `empty` — SFV responded successfully but returned no rows in any feed.
   * `unavailable` — every upstream feed failed (token, config, timeout, etc.); UI may offer retry.
   */
  loadState: "complete" | "partial" | "empty" | "unavailable";
  sectionErrors: Array<{ section: SfvSpieldetailsSectionKey; code: string; message: string }>;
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
    minuteLabel: formatMatchEventMinute(event),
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
  skippedSections?: {
    players?: boolean;
    bench?: boolean;
    events?: boolean;
  };
}): SfvSpieldetailsPayload {
  const skip = input.skippedSections ?? {};
  const starters = input.players ? mapSfvSpieldetailsPlayers(input.players) : [];
  const benchRows = input.bench ? mapSfvSpieldetailsBench(input.bench) : [];
  const playersFetched = !skip.players && (input.players !== null || input.playersError !== null);
  const benchFetched = !skip.bench && (input.bench !== null || input.benchError !== null);
  const eventsFetched = !skip.events && (input.events !== null || input.eventsError !== null);
  const eventsAvailable = eventsFetched && input.events !== null;
  const goals = eventsAvailable ? mapSfvSpieldetailsGoals(input.events ?? []) : [];
  const cards = eventsAvailable ? mapSfvSpieldetailsCards(input.events ?? []) : [];
  const substitutions = eventsAvailable ? mapSfvSpieldetailsSubstitutions(input.events ?? []) : [];
  const timeline = eventsAvailable ? buildSfvSpieldetailsTimeline(input.events ?? []) : [];

  const sectionErrors: SfvSpieldetailsPayload["sectionErrors"] = [];
  if (input.playersError) {
    sectionErrors.push({ section: "starters", ...input.playersError });
  }
  if (input.benchError) {
    sectionErrors.push({ section: "bench", ...input.benchError });
  }
  if (input.eventsError) {
    for (const section of ["goals", "cards", "substitutions", "timeline"] as const) {
      sectionErrors.push({ section, ...input.eventsError });
    }
  }

  const sectionStatus: SfvSpieldetailsPayload["sectionStatus"] = {
    starters: !playersFetched
      ? "unavailable"
      : input.playersError
        ? "unavailable"
        : starters.length > 0
          ? "available"
          : input.players
            ? "empty"
            : "unavailable",
    bench: !benchFetched
      ? "unavailable"
      : input.benchError
        ? "unavailable"
        : benchRows.length > 0
          ? "available"
          : input.bench
            ? "empty"
            : "unavailable",
    goals: !eventsFetched
      ? "unavailable"
      : input.eventsError
        ? "unavailable"
        : goals.length > 0
          ? "available"
          : eventsAvailable
            ? "empty"
            : "unavailable",
    cards: !eventsFetched
      ? "unavailable"
      : input.eventsError
        ? "unavailable"
        : cards.length > 0
          ? "available"
          : eventsAvailable
            ? "empty"
            : "unavailable",
    substitutions: !eventsFetched
      ? "unavailable"
      : input.eventsError
        ? "unavailable"
        : substitutions.length > 0
          ? "available"
          : eventsAvailable
            ? "empty"
            : "unavailable",
    timeline: !eventsFetched
      ? "unavailable"
      : input.eventsError
        ? "unavailable"
        : timeline.length > 0
          ? "available"
          : eventsAvailable
            ? "empty"
            : "unavailable",
  };

  const hasData =
    starters.length > 0 ||
    benchRows.length > 0 ||
    goals.length > 0 ||
    cards.length > 0 ||
    substitutions.length > 0 ||
    timeline.length > 0;
  const allUpstreamFailed =
    playersFetched &&
    benchFetched &&
    eventsFetched &&
    input.playersError !== null &&
    input.benchError !== null &&
    input.eventsError !== null;

  let loadState: SfvSpieldetailsPayload["loadState"];
  if (allUpstreamFailed && !hasData) {
    loadState = "unavailable";
  } else if (sectionErrors.length > 0) {
    loadState = "partial";
  } else if (hasData) {
    loadState = "complete";
  } else {
    loadState = "empty";
  }

  const rosterHome = groupSpieldetailsRosterForSide({
    starters,
    bench: benchRows,
    rawPlayers: input.players,
    rawBench: input.bench,
    side: "HOME",
  });
  const rosterAway = groupSpieldetailsRosterForSide({
    starters,
    bench: benchRows,
    rawPlayers: input.players,
    rawBench: input.bench,
    side: "AWAY",
  });

  return {
    starters,
    bench: benchRows,
    goals,
    cards,
    substitutions,
    timeline,
    rosterHome,
    rosterAway,
    sectionStatus,
    officialReportText: null,
    officialReportUrl: null,
    loadState,
    sectionErrors,
  };
}

export {
  isSfvSpieldetailsUiCandidate,
  isTeamCockpitSfvSpieldetailsCandidate,
} from "./sfv-spieldetails-eligibility";