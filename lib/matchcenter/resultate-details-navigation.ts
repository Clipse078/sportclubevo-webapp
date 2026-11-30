import { getMatchcenterLifecycleStage, isMatchCompleted } from "@/lib/matchcenter/match-lifecycle";
import type { MatchcenterMatchSummary } from "@/lib/matchcenter/types";
import type { TeamCockpitResult } from "@/lib/teams/team-cockpit-sporting-data";
import {
  buildSfvSpieldetailsPageHref,
  type SpieldetailsReturnContext,
} from "@/lib/matchcenter/sfv-spieldetails-href";
import {
  isSfvSpieldetailsUiCandidate,
  isTeamCockpitSfvSpieldetailsCandidate,
} from "@/lib/matchcenter/sfv-spieldetails-eligibility";

export type ResultateDetailsNavigationMode = "sfv-spieldetails" | "local-record";

export type ResultateDetailsNavigation = {
  mode: ResultateDetailsNavigationMode;
  href: string;
  label: "Spieldetails öffnen" | "Resultat anzeigen";
};

const SPIELDETAILS_LABEL = "Spieldetails öffnen" as const;
const LOCAL_RECORD_LABEL = "Resultat anzeigen" as const;

function buildLocalMatchRecordHref(matchId: string, returnTo: SpieldetailsReturnContext): string {
  const base = `/dashboard/matchcenter/${encodeURIComponent(matchId)}`;
  if (returnTo.kind === "matchcenter-resultate") {
    return `${base}?from=matchcenter-resultate&month=${encodeURIComponent(returnTo.month)}`;
  }
  return `${base}?from=team-resultate&teamId=${encodeURIComponent(returnTo.teamId)}`;
}

export function resolveMatchcenterResultateDetailsNavigation(
  match: Pick<
    MatchcenterMatchSummary,
    "id" | "status" | "source" | "teamId" | "synchronization" | "startAt"
  >,
  designatedTeamId: string | null,
  returnTo: Extract<SpieldetailsReturnContext, { kind: "matchcenter-resultate" }>,
): ResultateDetailsNavigation | null {
  const completed =
    isMatchCompleted(match) || getMatchcenterLifecycleStage(match) === "COMPLETED";
  if (!completed) return null;

  if (isSfvSpieldetailsUiCandidate(match, designatedTeamId)) {
    return {
      mode: "sfv-spieldetails",
      href: buildSfvSpieldetailsPageHref(match.id, returnTo),
      label: SPIELDETAILS_LABEL,
    };
  }

  return {
    mode: "local-record",
    href: buildLocalMatchRecordHref(match.id, returnTo),
    label: LOCAL_RECORD_LABEL,
  };
}

export function resolveTeamResultateDetailsNavigation(
  result: Pick<
    TeamCockpitResult,
    "eventId" | "status" | "lifecycle" | "sfvProvider" | "externalMatchId"
  >,
  designatedTeamId: string | null,
  cockpitTeamId: string,
  returnTo: Extract<SpieldetailsReturnContext, { kind: "team-resultate" }>,
): ResultateDetailsNavigation | null {
  const completed =
    result.lifecycle === "COMPLETED" || result.status.trim().toUpperCase() === "COMPLETED";
  if (!completed) return null;

  if (
    isTeamCockpitSfvSpieldetailsCandidate({
      status: result.status,
      lifecycle: result.lifecycle,
      provider: result.sfvProvider,
      externalMatchId: result.externalMatchId,
      designatedTeamId,
      cockpitTeamId,
    })
  ) {
    return {
      mode: "sfv-spieldetails",
      href: buildSfvSpieldetailsPageHref(result.eventId, returnTo),
      label: SPIELDETAILS_LABEL,
    };
  }

  return {
    mode: "local-record",
    href: buildLocalMatchRecordHref(result.eventId, returnTo),
    label: LOCAL_RECORD_LABEL,
  };
}