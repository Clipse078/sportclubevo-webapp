import { allocationProblem, distribution, type Choice, type Distribution } from "./allocations";

export const TEAM_ALLOCATION_REVIEW_LIMIT = 1000;

export type TeamAllocationReview =
  | { kind: "unavailable"; reason: "limit" | "integrity" }
  | {
      kind: "ready";
      activeAllocated: number;
      unallocated: Choice[];
      inactive: (Choice & { department: string; amountMinor: number })[];
      unresolvedCount: number;
      unresolvedMinor: number;
    };

/**
 * Review an annual saved plan against current tenant team identities.
 * A zero allocation is an explicit plan, not missing; neither this plan nor
 * an inactive team's historical amount conveys seasonal purchasing authority.
 */
export function reviewTeamAllocations(
  rows: Distribution,
  activeTeams: readonly Choice[],
  inactiveTeams: readonly Choice[] | null,
): TeamAllocationReview {
  if (
    inactiveTeams === null ||
    activeTeams.length > TEAM_ALLOCATION_REVIEW_LIMIT ||
    inactiveTeams.length > TEAM_ALLOCATION_REVIEW_LIMIT ||
    rows.reduce((n, row) => n + row.teams.length, 0) > TEAM_ALLOCATION_REVIEW_LIMIT
  ) return { kind: "unavailable", reason: "limit" };
  if (
    !distribution.safeParse(rows).success ||
    allocationProblem(rows, rows.reduce((sum, row) => sum + row.amountMinor, 0))
  ) return { kind: "unavailable", reason: "integrity" };

  const active = new Map(activeTeams.map((team) => [team.id, team]));
  const inactive = new Map(inactiveTeams.map((team) => [team.id, team]));
  if (
    active.size !== activeTeams.length ||
    inactive.size !== inactiveTeams.length ||
    inactiveTeams.some((team) => active.has(team.id))
  ) return { kind: "unavailable", reason: "integrity" };

  const allocated = new Set<string>();
  const result: Extract<TeamAllocationReview, { kind: "ready" }> = {
    kind: "ready",
    activeAllocated: 0,
    unallocated: [],
    inactive: [],
    unresolvedCount: 0,
    unresolvedMinor: 0,
  };
  for (const row of rows) {
    for (const team of row.teams) {
      allocated.add(team.id);
      const inactiveTeam = inactive.get(team.id);
      if (active.has(team.id)) result.activeAllocated++;
      else if (inactiveTeam)
        result.inactive.push({
          ...inactiveTeam,
          department: row.name,
          amountMinor: team.amountMinor,
        });
      else {
        // Do not render or resolve unknown IDs/names from a current foreign
        // tenant. Reconcile only the plan's saved count and amount.
        result.unresolvedCount++;
        result.unresolvedMinor += team.amountMinor;
      }
    }
  }
  result.unallocated = activeTeams.filter((team) => !allocated.has(team.id));
  return result;
}
