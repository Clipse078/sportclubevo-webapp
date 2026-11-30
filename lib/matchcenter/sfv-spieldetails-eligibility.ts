import type { MatchcenterMatchSummary } from "@/lib/matchcenter/types";
import { getMatchcenterLifecycleStage, isMatchCompleted } from "@/lib/matchcenter/match-lifecycle";

/** Client-safe provider key — do not import season-bridge here (pulls Prisma into client bundles). */
const SFV_PROVIDER = "SFV";

export function isSpieldetailsDesignationActive(
  designatedTeamId: string | null | undefined,
): designatedTeamId is string {
  return typeof designatedTeamId === "string" && designatedTeamId.trim().length > 0;
}

export function isMatchAssignedToDesignatedTeam(
  matchTeamId: string | null | undefined,
  designatedTeamId: string | null | undefined,
): boolean {
  if (!isSpieldetailsDesignationActive(designatedTeamId)) return false;
  return matchTeamId === designatedTeamId;
}

/**
 * Client-side candidate check — server route re-validates tenant, designation, and SFV mappings.
 */
export function isSfvSpieldetailsUiCandidate(
  match: Pick<MatchcenterMatchSummary, "status" | "source" | "teamId" | "synchronization" | "startAt">,
  designatedTeamId: string | null,
): boolean {
  if (!isMatchAssignedToDesignatedTeam(match.teamId, designatedTeamId)) return false;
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
  designatedTeamId: string | null;
  cockpitTeamId: string;
}): boolean {
  if (!isSpieldetailsDesignationActive(input.designatedTeamId)) return false;
  if (input.cockpitTeamId !== input.designatedTeamId) return false;
  if (input.lifecycle !== "COMPLETED" && input.status.trim().toUpperCase() !== "COMPLETED") {
    return false;
  }
  const provider = input.provider?.trim().toUpperCase() ?? "";
  return provider === SFV_PROVIDER && input.externalMatchId != null && input.externalMatchId > 0;
}