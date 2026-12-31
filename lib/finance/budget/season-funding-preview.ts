/** Non-binding planning only. This contract must never be used as a spending entitlement. */
export const SEASON_FUNDING_LIMIT = 1000;
export const SEASON_FUNDING_DRAFT_LIMIT = 50;

export type SeasonFundingTeam = {
  id: string;
  name: string;
  teamId: string;
  seasonId: string;
  seasonName: string;
  from: string;
  through: string;
  primaryOrgUnit: { id: string; name: string } | null;
  state: "ELIGIBLE" | "TEAM_INACTIVE" | "SEASON_INACTIVE" | "PRIMARY_REVIEW";
  annualShareMinor: number | null;
};
export type SeasonFundingLine = { id: string; name: string; amountMinor: number };
export type SeasonFundingPlanningContext =
  | { kind: "unavailable"; reason: "BASELINE" | "YEAR" | "CURRENCY" | "PLAN" | "LIMIT" }
  | {
      kind: "ready";
      baselineId: string;
      financeYearName: string;
      currency: string;
      teams: SeasonFundingTeam[];
      lines: SeasonFundingLine[];
      /** Present on the server snapshot; older pure preview fixtures omit persistence. */
      contextRevision?: string;
      canReviewFunding?: boolean;
      saved?: { revision: number; reviewedAt: string; current: boolean; drafts: SeasonFundingDraft[] } | null;
    };
export type SeasonFundingDraft = {
  teamSeasonId: string;
  budgetLineId: string;
  amountMinor: number;
  from: string;
  through: string;
};

export const seasonFundingStateLabel = {
  ELIGIBLE: "Planbar",
  TEAM_INACTIVE: "Team deaktiviert",
  SEASON_INACTIVE: "Saisonzuordnung inaktiv",
  PRIMARY_REVIEW: "Organisationseinheit prüfen",
} satisfies Record<SeasonFundingTeam["state"], string>;

export function isoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

export type SeasonFundingPreview =
  | { kind: "invalid"; reason: "LIMIT" | "TEAM" | "LINE" | "AMOUNT" | "PERIOD" | "DUPLICATE" | "LINE_CAP" | "TEAM_CAP" }
  | { kind: "valid"; totalMinor: number; needsAnnualShareReview: boolean };

/** Validate the complete set at once against frozen annual amounts; no booking, reservation or approval. */
export function previewSeasonFunding(
  context: Extract<SeasonFundingPlanningContext, { kind: "ready" }>,
  drafts: readonly SeasonFundingDraft[],
): SeasonFundingPreview {
  if (!drafts.length || drafts.length > SEASON_FUNDING_DRAFT_LIMIT) return { kind: "invalid", reason: "LIMIT" };
  const teams = new Map(context.teams.map(team => [team.id, team]));
  const lines = new Map(context.lines.map(line => [line.id, line]));
  const seen = new Set<string>();
  const usedLines = new Map<string, number>();
  const usedAnnualTeams = new Map<string, number>();
  let totalMinor = 0;
  let needsAnnualShareReview = false;
  for (const draft of drafts) {
    const team = teams.get(draft.teamSeasonId);
    if (!team || team.state !== "ELIGIBLE" || !team.primaryOrgUnit) return { kind: "invalid", reason: "TEAM" };
    const line = lines.get(draft.budgetLineId);
    if (!line) return { kind: "invalid", reason: "LINE" };
    if (!Number.isSafeInteger(draft.amountMinor) || draft.amountMinor <= 0) return { kind: "invalid", reason: "AMOUNT" };
    if (!isoDate(draft.from) || !isoDate(draft.through) || draft.from > draft.through || draft.from < team.from || draft.through > team.through) {
      return { kind: "invalid", reason: "PERIOD" };
    }
    // A team-season may have several expense accounts but only one slice per account/year.
    const key = JSON.stringify([team.id, line.id]);
    if (seen.has(key)) return { kind: "invalid", reason: "DUPLICATE" };
    seen.add(key);
    const usedLine = (usedLines.get(line.id) ?? 0) + draft.amountMinor;
    if (!Number.isSafeInteger(usedLine) || usedLine > line.amountMinor) return { kind: "invalid", reason: "LINE_CAP" };
    usedLines.set(line.id, usedLine);
    const usedAnnualTeam = (usedAnnualTeams.get(team.teamId) ?? 0) + draft.amountMinor;
    if (!Number.isSafeInteger(usedAnnualTeam) || (team.annualShareMinor !== null && usedAnnualTeam > team.annualShareMinor)) {
      return { kind: "invalid", reason: "TEAM_CAP" };
    }
    usedAnnualTeams.set(team.teamId, usedAnnualTeam);
    needsAnnualShareReview ||= team.annualShareMinor === null;
    totalMinor += draft.amountMinor;
    if (!Number.isSafeInteger(totalMinor)) return { kind: "invalid", reason: "AMOUNT" };
  }
  return { kind: "valid", totalMinor, needsAnnualShareReview };
}

export type SaveSeasonFundingInput = { financeYearId: string; baselineId: string; contextRevision: string; expectedRevision: number; drafts: SeasonFundingDraft[] };
