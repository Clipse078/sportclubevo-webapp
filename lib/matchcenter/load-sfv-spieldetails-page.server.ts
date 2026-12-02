import "server-only";

import { prisma } from "@/lib/db/prisma";
import { assessMatchOperationalState } from "@/lib/matchcenter/operational-state";
import {
  getMatchcenterMatchDetail,
  type MatchcenterQueryDatabase,
} from "@/lib/matchcenter/query-service";
import {
  resolveEligibleMatch,
  SfvSpieldetailsAccessError,
} from "@/lib/matchcenter/sfv-spieldetails-service";
import {
  buildSpieldetailsMatchBriefFromMatchcenterRow,
  type SfvSpieldetailsMatchBrief,
} from "@/lib/matchcenter/sfv-spieldetails-match-brief";
import { resolveSceMatchPresentation } from "@/lib/sporting-activity-presentation/canonical";
import type { MatchcenterMatchDetail } from "@/lib/matchcenter/types";

export type LoadSfvSpieldetailsPageResult =
  | {
      ok: true;
      match: MatchcenterMatchDetail;
      matchBrief: SfvSpieldetailsMatchBrief;
      ownSide: "HOME" | "AWAY" | null;
    }
  | { ok: false; accessError: SfvSpieldetailsAccessError }
  | { ok: false; notFound: true };

export async function loadSfvSpieldetailsPage(input: {
  tenantId: string;
  matchId: string;
  locale: string;
  timezone: string;
  tenantLogoUrl: string | null;
  tenantClubName: string | null;
}): Promise<LoadSfvSpieldetailsPageResult> {
  try {
    await resolveEligibleMatch(input.tenantId, input.matchId);
  } catch (error) {
    if (error instanceof SfvSpieldetailsAccessError) {
      if (error.reason === "NOT_FOUND") {
        return { ok: false, notFound: true };
      }
      return { ok: false, accessError: error };
    }
    throw error;
  }

  const matchcenterDatabase = prisma as unknown as MatchcenterQueryDatabase;
  const match = await getMatchcenterMatchDetail(matchcenterDatabase, {
    tenantId: input.tenantId,
    eventId: input.matchId,
  });

  if (!match) {
    return { ok: false, notFound: true };
  }

  const assessment = assessMatchOperationalState(match);
  const scePresentation = resolveSceMatchPresentation({
    match,
    tenantLogoUrl: input.tenantLogoUrl,
    tenantClubName: input.tenantClubName,
    assessment,
    timezone: input.timezone,
  });

  const matchBrief = buildSpieldetailsMatchBriefFromMatchcenterRow(match, scePresentation, {
    locale: input.locale,
    timezone: input.timezone,
  });

  const normalized = match.homeAway?.trim().toUpperCase();
  const ownSide =
    normalized === "AWAY" ? "AWAY" : normalized === "HOME" ? "HOME" : null;

  return { ok: true, match, matchBrief, ownSide };
}