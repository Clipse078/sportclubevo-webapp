export type SpieldetailsReturnContext =
  | { kind: "matchcenter-resultate"; month: string }
  | { kind: "team-resultate"; teamId: string };

const FROM_MATCHCENTER = "matchcenter-resultate";
const FROM_TEAM = "team-resultate";

export function buildSfvSpieldetailsPageHref(
  matchId: string,
  returnTo: SpieldetailsReturnContext,
): string {
  const base = `/dashboard/matchcenter/${encodeURIComponent(matchId)}/spieldetails`;
  if (returnTo.kind === "matchcenter-resultate") {
    const month = returnTo.month.trim();
    return `${base}?from=${FROM_MATCHCENTER}&month=${encodeURIComponent(month)}`;
  }
  return `${base}?from=${FROM_TEAM}&teamId=${encodeURIComponent(returnTo.teamId)}`;
}

export function resolveResultateListBackHref(searchParams: {
  from?: string | null;
  month?: string | null;
  teamId?: string | null;
}): string | null {
  return resolveSpieldetailsBackHref(searchParams);
}

export function resolveSpieldetailsBackHref(searchParams: {
  from?: string | null;
  month?: string | null;
  teamId?: string | null;
}): string {
  const from = searchParams.from?.trim();
  if (from === FROM_TEAM) {
    const teamId = searchParams.teamId?.trim();
    if (teamId) {
      return `/dashboard/teams/${encodeURIComponent(teamId)}/resultate`;
    }
  }
  if (from === FROM_MATCHCENTER) {
    const month = searchParams.month?.trim();
    if (month) {
      return `/dashboard/matchcenter?tab=RESULTATE&month=${encodeURIComponent(month)}`;
    }
    return "/dashboard/matchcenter?tab=RESULTATE";
  }
  return "/dashboard/matchcenter?tab=RESULTATE";
}

export function parseSpieldetailsReturnFromSearchParams(
  params: URLSearchParams,
): SpieldetailsReturnContext | null {
  const from = params.get("from")?.trim();
  if (from === FROM_MATCHCENTER) {
    const month = params.get("month")?.trim();
    if (month) return { kind: "matchcenter-resultate", month };
  }
  if (from === FROM_TEAM) {
    const teamId = params.get("teamId")?.trim();
    if (teamId) return { kind: "team-resultate", teamId };
  }
  return null;
}