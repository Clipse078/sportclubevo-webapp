import type { SfvSpieldetailsPayload } from "./sfv-spieldetails-presentation";
import type { SfvSpieldetailsFetchDiagnostics } from "./sfv-spieldetails-fetch-diagnostics";

export type SpieldetailsUpstreamSection = "players" | "bench" | "events";

const EVENT_SECTIONS = new Set<SfvSpieldetailsPayload["sectionErrors"][number]["section"]>([
  "goals",
  "cards",
  "substitutions",
  "timeline",
]);

const ROSTER_SECTIONS = new Set<SfvSpieldetailsPayload["sectionErrors"][number]["section"]>([
  "starters",
  "bench",
]);

/**
 * Merge a section-scoped refresh into the last successful full payload.
 * Roster slices are preserved when only `events` was refetched.
 */
export function mergeSpieldetailsPayload(
  base: SfvSpieldetailsPayload,
  refresh: SfvSpieldetailsPayload,
  refreshedUpstream: SpieldetailsUpstreamSection[],
): SfvSpieldetailsPayload {
  const onlyEvents =
    refreshedUpstream.length === 1 && refreshedUpstream[0] === "events";
  const onlyRoster =
    refreshedUpstream.length > 0 &&
    refreshedUpstream.every((section) => section === "players" || section === "bench");

  let merged: SfvSpieldetailsPayload = { ...refresh };

  if (onlyEvents) {
    merged = {
      ...merged,
      starters: base.starters,
      bench: base.bench,
      rosterHome: base.rosterHome,
      rosterAway: base.rosterAway,
      sectionStatus: {
        ...merged.sectionStatus,
        starters: base.sectionStatus.starters,
        bench: base.sectionStatus.bench,
      },
      sectionErrors: [
        ...base.sectionErrors.filter((entry) => ROSTER_SECTIONS.has(entry.section)),
        ...merged.sectionErrors.filter((entry) => EVENT_SECTIONS.has(entry.section)),
      ],
    };
  } else if (onlyRoster) {
    merged = {
      ...merged,
      goals: base.goals,
      cards: base.cards,
      substitutions: base.substitutions,
      timeline: base.timeline,
      sectionStatus: {
        ...merged.sectionStatus,
        goals: base.sectionStatus.goals,
        cards: base.sectionStatus.cards,
        substitutions: base.sectionStatus.substitutions,
        timeline: base.sectionStatus.timeline,
      },
      sectionErrors: [
        ...merged.sectionErrors.filter((entry) => ROSTER_SECTIONS.has(entry.section)),
        ...base.sectionErrors.filter((entry) => EVENT_SECTIONS.has(entry.section)),
      ],
    };
  }

  const hasData =
    merged.starters.length > 0 ||
    merged.bench.length > 0 ||
    merged.goals.length > 0 ||
    merged.cards.length > 0 ||
    merged.substitutions.length > 0 ||
    merged.timeline.length > 0;

  const rosterUnavailable =
    merged.sectionStatus.starters === "unavailable" && merged.sectionStatus.bench === "unavailable";
  const eventsUnavailable =
    merged.sectionStatus.goals === "unavailable" &&
    merged.sectionStatus.cards === "unavailable" &&
    merged.sectionStatus.substitutions === "unavailable" &&
    merged.sectionStatus.timeline === "unavailable";

  if (rosterUnavailable && eventsUnavailable && !hasData) {
    merged.loadState = "unavailable";
  } else if (merged.sectionErrors.length > 0) {
    merged.loadState = "partial";
  } else if (hasData) {
    merged.loadState = "complete";
  } else {
    merged.loadState = "empty";
  }

  return merged;
}

export function mergeSpieldetailsDiagnostics(
  base: SfvSpieldetailsFetchDiagnostics | null,
  refresh: SfvSpieldetailsFetchDiagnostics,
  refreshedUpstream: SpieldetailsUpstreamSection[],
): SfvSpieldetailsFetchDiagnostics {
  if (!base) return refresh;

  const sections = base.sections.map((entry) => {
    if (!refreshedUpstream.includes(entry.section)) return entry;
    const updated = refresh.sections.find((candidate) => candidate.section === entry.section);
    return updated ?? entry;
  });

  return {
    ...base,
    sfvParallelMs: refresh.sfvParallelMs,
    handlerOverheadMs: refresh.handlerOverheadMs,
    sections,
    primaryFailureCode: refresh.primaryFailureCode ?? base.primaryFailureCode,
    operatorHint: refresh.operatorHint ?? base.operatorHint,
  };
}

export function eventsSectionFailureCode(payload: SfvSpieldetailsPayload): string | null {
  const eventError = payload.sectionErrors.find((entry) => entry.section === "timeline");
  return eventError?.code ?? null;
}

export function isEventsSectionRetryable(payload: SfvSpieldetailsPayload): boolean {
  const code = eventsSectionFailureCode(payload);
  if (!code) return true;
  return code === "SFV_TIMEOUT" || code === "SFV_UNAVAILABLE" || code === "SFV_RATE_LIMITED";
}