import { describe, expect, it } from "vitest";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { mayReadOwnTeamBudget, ownTeamBudgetActor, summarizeOwnTeamBudget, type OwnFundingSlice } from "../budget/own-team-budget";

const slice = (overrides: Partial<OwnFundingSlice> = {}): OwnFundingSlice => ({
  id: "s", currency: "CHF", from: "2026-07-01", through: "2026-12-31", approvedMinor: 100000,
  bookedMinor: 35000, committedMinor: 15000, attributedRemainderMinor: 50000, reconciliationPending: false, ...overrides,
});
describe("CR058 scoped team-season budget", () => {
  it("requires exact tenant grant and respects all derived finance source denials", () => {
    expect(mayReadOwnTeamBudget([P.TEAMS_VIEW, P.FINANCE_VIEW, P.FINANCE_BUDGET_VIEW], new Set())).toBe(false);
    expect(mayReadOwnTeamBudget([P.TEAMS_BUDGET_VIEW], new Set())).toBe(true);
    for (const key of [P.TEAMS_BUDGET_VIEW, P.TEAMS_VIEW, P.FINANCE_VIEW, P.FINANCE_BUDGET_VIEW, P.FINANCE_ACTUAL_VIEW, P.FINANCE_COMMITMENT_VIEW]) {
      expect(mayReadOwnTeamBudget([P.TEAMS_BUDGET_VIEW], new Set([key]))).toBe(false);
    }
  });
  it("never treats an impersonated or missing-membership session as own", () => {
    const u = { id: "u", activeTenantId: "t", activeMembershipId: "m" };
    expect(ownTeamBudgetActor(u)).toEqual({ tenantId: "t", userId: "u", membershipId: "m" });
    for (const invalid of [{ ...u, isImpersonating: true }, { ...u, effectiveUserId: "other" }, { ...u, actorUserId: "other" }, { ...u, activeMembershipId: null }]) {
      expect(ownTeamBudgetActor(invalid)).toBeNull();
    }
  });
  it("aggregates explicit cross-year slices without double counting and distinguishes today's funding", () => {
    const second = slice({ id: "next", from: "2027-01-01", through: "2027-06-30", approvedMinor: 50000, bookedMinor: 0, committedMinor: 10000, attributedRemainderMinor: 40000 });
    expect(summarizeOwnTeamBudget([slice(), second], "2026-12-31")).toEqual({ kind: "ready", currency: "CHF", approvedMinor: 150000, bookedMinor: 35000, committedMinor: 25000, remainderMinor: 90000, currentRemainderMinor: 50000, currentSpendability: "FUNDED", sliceCount: 2 });
    expect(summarizeOwnTeamBudget([slice(), second], "2027-01-01")).toMatchObject({ currentRemainderMinor: 40000, currentSpendability: "FUNDED" });
    expect(summarizeOwnTeamBudget([slice(), second], "2027-07-01")).toMatchObject({ currentRemainderMinor: null, currentSpendability: "UNFUNDED_TODAY" });
  });
  it("holds unresolved current reconciliation and preserves the explicit not-allocated distinction", () => {
    expect(summarizeOwnTeamBudget([slice({ reconciliationPending: true })], "2026-12-31")).toMatchObject({ remainderMinor: 50000, currentRemainderMinor: null, currentSpendability: "REVIEW" });
    expect(summarizeOwnTeamBudget([], "2026-12-31")).toEqual({ kind: "unallocated" });
  });
  it("fails closed for duplicate slices, mixed currencies, inconsistent or unsafe amounts and malformed dates", () => {
    for (const slices of [[slice(),slice()], [slice(),slice({ id: "b", currency: "EUR" })], [slice({ bookedMinor: 36000 })], [slice({ approvedMinor: Number.MAX_SAFE_INTEGER + 1 })], [slice({ from: "2026-02-30" })]]) {
      expect(summarizeOwnTeamBudget(slices, "2026-12-31")).toEqual({ kind: "unavailable" });
    }
  });
});
