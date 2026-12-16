import type { StrategyTargetOverview } from "./strategy-overview";
import type { ClubStrategyListItemDto } from "./club-strategy-service";

/** Inputs are already permission-scoped. Never infer hidden parent names or counts. */
export function goalBranches<T extends Pick<StrategyTargetOverview, "id" | "linkedClubStrategyId">>(
  strategies: readonly Pick<ClubStrategyListItemDto, "id" | "title" | "focusTargetIds">[],
  goals: readonly T[],
) {
  const branches = strategies.map(({ id, title }) => ({ id, title, goals: [] as T[] }));
  const byId = new Map(branches.map(branch => [branch.id, branch]));
  const parents = new Map<string, Set<string>>();
  for (const strategy of strategies) {
    for (const id of strategy.focusTargetIds) {
      const links = parents.get(id) ?? new Set<string>();
      links.add(strategy.id);
      parents.set(id, links);
    }
  }
  const independent: T[] = [];
  for (const goal of goals) {
    const links = parents.get(goal.id) ?? new Set<string>();
    if (goal.linkedClubStrategyId && byId.has(goal.linkedClubStrategyId)) links.add(goal.linkedClubStrategyId);
    if (!links.size) independent.push(goal);
    for (const id of links) byId.get(id)?.goals.push(goal);
  }
  return { branches, independent };
}
