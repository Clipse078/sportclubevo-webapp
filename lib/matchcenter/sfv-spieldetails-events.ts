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
};

export function formatMatchEventMinute(event: SfvMatchDayEvent): string {
  const base = event.minute > 0 ? `${event.minute}'` : "0'";
  if (event.additionalMinute > 0) {
    return `${base}+${event.additionalMinute}`;
  }
  return base;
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

export function buildSfvSpieldetailsTimeline(events: SfvMatchDayEvent[]): SfvSpieldetailsTimelineRow[] {
  const rows: SfvSpieldetailsTimelineRow[] = events.map((event) => {
    const kind = classifyMatchDayEvent(event);
    const minuteLabel = formatMatchEventMinute(event);
    const side: "HOME" | "AWAY" = event.isHomeTeam ? "HOME" : "AWAY";

    if (kind === "substitution") {
      return {
        sortKey: matchEventSortKey(event),
        minuteLabel,
        side,
        kind,
        primaryText: `${event.personName?.trim() || "Unbekannt"} → ${event.substitutePlayerName?.trim() || "Unbekannt"}`,
        secondaryText: "Wechsel",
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
    };
  });

  return rows.sort((a, b) => a.sortKey - b.sortKey || a.primaryText.localeCompare(b.primaryText));
}