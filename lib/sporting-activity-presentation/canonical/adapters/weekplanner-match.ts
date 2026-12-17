import type { WeekplannerMatchItem } from "@/lib/weekplanner/types";
import { weekplannerMatchToMatchcenterSummary } from "@/lib/planning-hub/weekplanner-match-matchcenter-bridge";
import { resolveSceMatchPresentation } from "./match";
import type { SceMatchPresentationModel } from "../types";

export function resolveSceMatchPresentationFromWeekplannerMatch(
  item: WeekplannerMatchItem,
  options?: {
    now?: Date;
    timezone?: string;
    tenantClubName?: string | null;
    tenantLogoUrl?: string | null;
  },
): SceMatchPresentationModel {
  const match = weekplannerMatchToMatchcenterSummary(item);
  const sides = [item.homeSide, item.awaySide];
  const tenantCrest = sides.find(side => side.isOwnTeam)?.logoUrl;
  // Retain pre-resolved opponent crests when provider metadata is absent.
  for (const [side, source] of [[match.home, item.homeSide], [match.away, item.awaySide]] as const) {
    if (!side.isOwnTeam && !side.canonicalTeamId && !side.externalLogoUrl?.trim()) {
      side.externalLogoUrl = source.logoUrl;
    }
  }
  const pitchLabel =
    item.pitchAllocations[0]?.name?.trim() ||
    item.canonicalPitchAllocations[0]?.name?.trim() ||
    null;

  return resolveSceMatchPresentation({
    match,
    tenantClubName: options?.tenantClubName,
    tenantLogoUrl: options?.tenantLogoUrl?.trim() || tenantCrest,
    pitchLabel,
    now: options?.now,
    timezone: options?.timezone,
  });
}
