import type { MatchcenterMatchSummary } from "@/lib/matchcenter/types";
import type { TeamCockpitResult } from "@/lib/teams/team-cockpit-sporting-data";
import type { SceMatchPresentationModel } from "@/lib/sporting-activity-presentation/canonical/types";
import type { TenantFormatConfig } from "@/lib/tenant-runtime/formatters";
import { formatDateTime } from "@/lib/tenant-runtime/formatters";

export type SfvSpieldetailsMatchBrief = {
  homeName: string;
  awayName: string;
  homeLogoUrl: string | null;
  awayLogoUrl: string | null;
  scoreHome: number | null;
  scoreAway: number | null;
  halfTimeLabel: string | null;
  competitionLabel: string | null;
  venueLabel: string | null;
  dateLabel: string | null;
  clubSide: "HOME" | "AWAY" | null;
};

function clubSideFromHomeAway(homeAway: string | null | undefined): "HOME" | "AWAY" | null {
  const normalized = homeAway?.trim().toUpperCase();
  if (normalized === "HOME") return "HOME";
  if (normalized === "AWAY") return "AWAY";
  return null;
}

export function buildSpieldetailsMatchBriefFromPresentation(
  model: SceMatchPresentationModel,
  extras?: {
    competitionLabel?: string | null;
    venueLabel?: string | null;
    dateLabel?: string | null;
    halfTimeLabel?: string | null;
    clubSide?: "HOME" | "AWAY" | null;
  },
): SfvSpieldetailsMatchBrief {
  return {
    homeName: model.fixture.home.displayName?.trim() || "Heim",
    awayName: model.fixture.away.displayName?.trim() || "Gast",
    homeLogoUrl: model.fixture.home.logoUrl ?? null,
    awayLogoUrl: model.fixture.away.logoUrl ?? null,
    scoreHome: model.result?.scoreHome ?? null,
    scoreAway: model.result?.scoreAway ?? null,
    halfTimeLabel: extras?.halfTimeLabel?.trim() || null,
    competitionLabel: extras?.competitionLabel?.trim() || model.competition?.label?.trim() || null,
    venueLabel: extras?.venueLabel?.trim() || model.location.venueName?.trim() || null,
    dateLabel: extras?.dateLabel?.trim() || null,
    clubSide: extras?.clubSide ?? null,
  };
}

export function buildSpieldetailsMatchBriefFromMatchcenterRow(
  match: MatchcenterMatchSummary,
  scePresentation: SceMatchPresentationModel,
  formatConfig: Pick<TenantFormatConfig, "locale" | "timezone">,
): SfvSpieldetailsMatchBrief {
  const dateLabel = match.kickoffKnown
    ? formatDateTime(match.startAt, formatConfig)
    : formatDateTime(match.startAt, formatConfig);

  return buildSpieldetailsMatchBriefFromPresentation(scePresentation, {
    competitionLabel: match.competitionLabel,
    venueLabel: match.location,
    dateLabel,
    halfTimeLabel: match.intermediateResultLabel,
    clubSide: clubSideFromHomeAway(match.homeAway),
  });
}

export function buildSpieldetailsMatchBriefFromTeamResult(
  result: TeamCockpitResult,
  formatConfig: TenantFormatConfig,
): SfvSpieldetailsMatchBrief {
  const dateLabel = formatDateTime(result.startAt, formatConfig);

  return buildSpieldetailsMatchBriefFromPresentation(result.scePresentation, {
    competitionLabel: result.competitionName,
    venueLabel: result.venueName ?? result.location,
    dateLabel,
    halfTimeLabel: null,
    clubSide: result.side,
  });
}