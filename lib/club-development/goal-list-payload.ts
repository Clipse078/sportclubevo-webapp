import type { StrategyTargetOverview as Goal } from "./strategy-overview";

// Only omit values exactly equal to these defaults. Keep 0, empty strings,
// non-empty relationships and future fields intact.
const defaults = {
  publicReference: null, responsibleLabel: null, orgUnitLabel: null,
  outcomeProgressPercent: null, linkedInitiativeCount: 0,
  deliveryProgressPercent: null, deliveryProgressCaption: "Noch keine Aufgaben",
  linkedClubStrategyId: null, linkedClubStrategyTitle: null,
  outcomeProgressUnknownReason: null, deliveryProgressUnknownReason: null,
} satisfies Partial<Goal>;

type Key = keyof typeof defaults;
type SparseGoal = Omit<Goal, Key> & Partial<Pick<Goal, Key>>;
export type GoalListPayload = Goal[] | { rows: SparseGoal[] };
const keys = Object.keys(defaults) as Key[];

export function goalListPayload(goals: Goal[]): GoalListPayload {
  if (goals.length < 100) return goals;
  return { rows: goals.map(goal => {
    const row: SparseGoal = { ...goal };
    for (const key of keys) if (goal[key] === defaults[key]) delete row[key];
    return row;
  }) };
}

export function readGoalList(payload: GoalListPayload): Goal[] {
  return Array.isArray(payload) ? payload : payload.rows.map(row => ({ ...defaults, ...row }));
}
