import type { SfvMatchDayEvent } from "@/lib/integrations/sfv/match-spieldetails-types";

export type SfvSpieldetailsMatchEventKind = "goal" | "card" | "substitution" | "other";

export type SfvSpieldetailsGoalRow = {
  minuteLabel: string;
  scorer: string;
  jerseyNumber: number | null;
  side: "HOME" | "AWAY";
  detailLabel: string | null;
};

export type SfvSpieldetailsCardRow = {
  minuteLabel: string;
  player: string;
  jerseyNumber: number | null;
  side: "HOME" | "AWAY";
  cardLabel: string;
};

export type SfvSpieldetailsTimelineRow = {
  sortKey: number;
  minuteLabel: string;
  side: "HOME" | "AWAY";
  kind: SfvSpieldetailsMatchEventKind;
  primaryText: string;
  secondaryText: string | null;
  /** Running score after a goal when derivable from a complete goal sequence in the feed. */
  scoreAfterLabel: string | null;
};

export function formatMatchEventMinute(event: SfvMatchDayEvent): string {
  const minute = Math.max(0, event.minute ?? 0);
  const additional = Math.max(0, event.additionalMinute ?? 0);
  if (additional > 0) {
    return `${minute}+${additional}′`;
  }
  return minute > 0 ? `${minute}′` : "0′";
}

export function matchEventSortKey(event: SfvMatchDayEvent): number {
  const minute = Math.max(0, event.minute ?? 0);
  const additional = Math.max(0, event.additionalMinute ?? 0);
  const seconds = Math.max(0, event.seconds ?? 0);
  return minute * 100_000 + additional * 1_000 + seconds;
}

export function isSubstitutionMatchEvent(event: SfvMatchDayEvent): boolean {
  return (
    (event.substitutePlayerId != null && event.substitutePlayerId > 0) ||
    (event.substitutePlayerName != null && event.substitutePlayerName.trim().length > 0)
  );
}

function normalizedEventLabels(event: SfvMatchDayEvent): string {
  return [event.eventTypeName, event.eventSubTypeName]
    .filter((part): part is string => typeof part === "string" && part.trim().length > 0)
    .join(" ")
    .trim()
    .toLowerCase();
}

/**
 * Heuristic classifier — verified OpenAPI fields `eventTypeName` / `eventSubTypeName`
 * on MatchEvent (v26.6.15.2). Not validated against a live SFV response in this environment.
 */
export function classifyMatchDayEvent(event: SfvMatchDayEvent): SfvSpieldetailsMatchEventKind {
  if (isSubstitutionMatchEvent(event)) {
    return "substitution";
  }
  const labels = normalizedEventLabels(event);
  if (labels.length === 0) {
    return "other";
  }
  if (labels.includes("tor") || labels.includes("goal") || labels.includes("eigentor")) {
    return "goal";
  }
  if (
    /karte|gelb|rot|yellow|red|verwarnung|sperr|fairplay|foul/.test(labels) &&
    !labels.includes("wechsel")
  ) {
    return "card";
  }
  return "other";
}

export function mapSfvSpieldetailsGoals(events: SfvMatchDayEvent[]): SfvSpieldetailsGoalRow[] {
  return events
    .filter((event) => classifyMatchDayEvent(event) === "goal")
    .map((event) => ({
      minuteLabel: formatMatchEventMinute(event),
      scorer: event.personName?.trim() || "Unbekannt",
      jerseyNumber: event.jerseyNumber > 0 ? event.jerseyNumber : null,
      side: event.isHomeTeam ? "HOME" : "AWAY",
      detailLabel:
        event.eventSubTypeName?.trim() ||
        (event.eventTypeName?.trim() && !/tor/i.test(event.eventTypeName)
          ? event.eventTypeName.trim()
          : null),
    }));
}

export function mapSfvSpieldetailsCards(events: SfvMatchDayEvent[]): SfvSpieldetailsCardRow[] {
  return events
    .filter((event) => classifyMatchDayEvent(event) === "card")
    .map((event) => {
      const cardLabel =
        [event.eventTypeName, event.eventSubTypeName].filter(Boolean).join(" · ").trim() ||
        "Karte";
      return {
        minuteLabel: formatMatchEventMinute(event),
        player: event.personName?.trim() || "Unbekannt",
        jerseyNumber: event.jerseyNumber > 0 ? event.jerseyNumber : null,
        side: event.isHomeTeam ? "HOME" : "AWAY",
        cardLabel,
      };
    });
}

export function countGoalsInFeed(goals: SfvSpieldetailsGoalRow[]): { home: number; away: number } {
  return {
    home: goals.filter((goal) => goal.side === "HOME").length,
    away: goals.filter((goal) => goal.side === "AWAY").length,
  };
}

/** Running scores only when the classified goal feed matches the authoritative final result. */
export function isGoalFeedCompleteForFinalScore(
  goals: SfvSpieldetailsGoalRow[],
  finalHome: number | null,
  finalAway: number | null,
): boolean {
  if (finalHome == null || finalAway == null) return false;
  const counted = countGoalsInFeed(goals);
  return counted.home === finalHome && counted.away === finalAway;
}

function attachRunningScoresToGoalTimeline(
  rows: SfvSpieldetailsTimelineRow[],
): SfvSpieldetailsTimelineRow[] {
  let homeGoals = 0;
  let awayGoals = 0;
  return rows.map((row) => {
    if (row.kind !== "goal") {
      return { ...row, scoreAfterLabel: null };
    }
    if (row.side === "HOME") homeGoals += 1;
    else awayGoals += 1;
    return { ...row, scoreAfterLabel: `${homeGoals}:${awayGoals}` };
  });
}

export function withVerifiedRunningScores(
  timeline: SfvSpieldetailsTimelineRow[],
  goals: SfvSpieldetailsGoalRow[],
  finalHome: number | null,
  finalAway: number | null,
): SfvSpieldetailsTimelineRow[] {
  if (!isGoalFeedCompleteForFinalScore(goals, finalHome, finalAway)) {
    return timeline.map((row) => ({ ...row, scoreAfterLabel: null }));
  }
  return attachRunningScoresToGoalTimeline(timeline);
}

export function buildSfvSpieldetailsTimeline(events: SfvMatchDayEvent[]): SfvSpieldetailsTimelineRow[] {
  const rows: SfvSpieldetailsTimelineRow[] = events.map((event) => {
    const kind = classifyMatchDayEvent(event);
    const minuteLabel = formatMatchEventMinute(event);
    const side: "HOME" | "AWAY" = event.isHomeTeam ? "HOME" : "AWAY";

    if (kind === "substitution") {
      const playerOff = event.personName?.trim() || "Unbekannt";
      const playerOn = event.substitutePlayerName?.trim() || "Unbekannt";
      return {
        sortKey: matchEventSortKey(event),
        minuteLabel,
        side,
        kind,
        primaryText: `${playerOn} (Rein) · ${playerOff} (Raus)`,
        secondaryText: "Wechsel",
        scoreAfterLabel: null,
      };
    }

    if (kind === "goal") {
      return {
        sortKey: matchEventSortKey(event),
        minuteLabel,
        side,
        kind,
        primaryText: event.personName?.trim() || "Unbekannt",
        secondaryText: event.eventSubTypeName?.trim() || event.eventTypeName?.trim() || "Tor",
        scoreAfterLabel: null,
      };
    }

    if (kind === "card") {
      const cardLabel =
        [event.eventTypeName, event.eventSubTypeName].filter(Boolean).join(" · ").trim() || "Karte";
      return {
        sortKey: matchEventSortKey(event),
        minuteLabel,
        side,
        kind,
        primaryText: event.personName?.trim() || "Unbekannt",
        secondaryText: cardLabel,
        scoreAfterLabel: null,
      };
    }

    const label =
      [event.eventTypeName, event.eventSubTypeName].filter(Boolean).join(" · ").trim() ||
      "Ereignis";
    return {
      sortKey: matchEventSortKey(event),
      minuteLabel,
      side,
      kind: "other",
      primaryText: event.personName?.trim() || label,
      secondaryText: event.personName?.trim() ? label : null,
      scoreAfterLabel: null,
    };
  });

  const sorted = rows.sort((a, b) => a.sortKey - b.sortKey || a.primaryText.localeCompare(b.primaryText));
  return sorted.map((row) => ({ ...row, scoreAfterLabel: null }));
}