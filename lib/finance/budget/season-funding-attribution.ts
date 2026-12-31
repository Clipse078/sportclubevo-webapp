/** CR058/059. Pure, integer-minor-unit attribution; no inferred costs or booking. */
export type FundingAmount = { id: string; amountMinor: number };
export type BoundFundingRow = FundingAmount & {
  approvedMinor: number; bookedMinor: number; committedMinor: number; attributedRemainderMinor: number;
};
export type FundingAllocationInput = { targetId: string; amountMinor: number };
export type FundingAssignmentInput = {
  financeYearId: string; baselineId: string; expectedRevision: number; sourceId: string; allocations: FundingAllocationInput[];
};
export type FundingBalanceSnapshot =
  | { kind: "unavailable"; reason: "AUTHORITY" | "PLAN" | "RECONCILIATION" | "LIMIT" }
  | { kind: "ready"; currency: string; revision: number; canAssign: boolean;
      rows: (BoundFundingRow & { teamSeasonId: string; teamName: string; seasonName: string; accountName: string })[];
      commitments: { id: string; title: string; amountMinor: number; targets: string[] }[];
      actuals: { id: string; title: string; amountMinor: number; targets: { id: string; label: string; maximumMinor: number }[] }[];
      unmatchedActualCount: number;
    };

export function exactFundingSplit(totalMinor: number, input: readonly FundingAllocationInput[], limits: ReadonlyMap<string, number>) {
  if (!Number.isSafeInteger(totalMinor) || totalMinor <= 0 || !input.length || input.length > 50) return false;
  let total = 0;
  const seen = new Set<string>();
  for (const { targetId, amountMinor } of input) {
    const limit = limits.get(targetId);
    if (!targetId || seen.has(targetId) || !Number.isSafeInteger(limit) || !Number.isSafeInteger(amountMinor) ||
      amountMinor <= 0 || amountMinor > limit!) return false;
    seen.add(targetId); total += amountMinor;
    if (!Number.isSafeInteger(total) || total > totalMinor) return false;
  }
  return total === totalMinor;
}
export function fundingUsage(approvedMinor: number, shares: readonly { amountMinor: number; bookedMinor: number; released: boolean }[]) {
  if (!Number.isSafeInteger(approvedMinor) || approvedMinor <= 0) return null;
  let bookedMinor = 0, committedMinor = 0;
  for (const share of shares) {
    if (![share.amountMinor, share.bookedMinor].every(Number.isSafeInteger) || share.amountMinor <= 0 ||
      share.bookedMinor < 0 || share.bookedMinor > share.amountMinor) return null;
    bookedMinor += share.bookedMinor;
    if (!share.released) committedMinor += share.amountMinor - share.bookedMinor;
    if (!Number.isSafeInteger(bookedMinor) || !Number.isSafeInteger(committedMinor)) return null;
  }
  const attributedRemainderMinor = approvedMinor - bookedMinor - committedMinor;
  if (!Number.isSafeInteger(attributedRemainderMinor) || attributedRemainderMinor < 0) return null;
  return { approvedMinor, bookedMinor, committedMinor, attributedRemainderMinor };
}

/** Complete, same-currency reviewed plan totals. A duplicate, inconsistent or
 * unsafe minor-unit row must never turn into an apparently usable total. */
export type FundingPlanTotals = Pick<BoundFundingRow,"approvedMinor"|"bookedMinor"|"committedMinor"|"attributedRemainderMinor">;
export function summarizeFundingPlan(rows: readonly BoundFundingRow[]): FundingPlanTotals | null {
  const total: FundingPlanTotals={approvedMinor:0,bookedMinor:0,committedMinor:0,attributedRemainderMinor:0};
  const seen=new Set<string>();
  for(const row of rows){
    if(!row.id||seen.has(row.id)||row.amountMinor!==row.approvedMinor||
      ![row.approvedMinor,row.bookedMinor,row.committedMinor,row.attributedRemainderMinor].every(value=>Number.isSafeInteger(value)&&value>=0)||
      row.approvedMinor<=0||row.bookedMinor+row.committedMinor+row.attributedRemainderMinor!==row.approvedMinor) return null;
    seen.add(row.id);
    for(const key of ["approvedMinor","bookedMinor","committedMinor","attributedRemainderMinor"] as const){
      total[key]+=row[key];
      if(!Number.isSafeInteger(total[key]))return null;
    }
  }
  return total;
}
