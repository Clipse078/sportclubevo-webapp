import { isoDate } from "./season-funding-preview";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";

export type OwnTeamBudgetActor = { tenantId: string; userId: string; membershipId: string };
type SessionUser = { id: string; activeTenantId?: string | null; activeMembershipId?: string | null; effectiveUserId?: string | null; actorUserId?: string | null; isImpersonating?: boolean };

export function ownTeamBudgetActor(user: SessionUser | null | undefined): OwnTeamBudgetActor | null {
  if (!user?.id || !user.activeTenantId || !user.activeMembershipId || user.isImpersonating ||
      (user.effectiveUserId && user.effectiveUserId !== user.id) || (user.actorUserId && user.actorUserId !== user.id)) return null;
  return { tenantId: user.activeTenantId, userId: user.id, membershipId: user.activeMembershipId };
}

/** An explicit tenant grant is required. Neither the platform role, inherited ordinary
 * Teams/Finance visibility, nor trainer allocation supplies this grant. Source DENY wins. */
export function mayReadOwnTeamBudget(tenantKeys: readonly string[], denied: ReadonlySet<string>) {
  return tenantKeys.includes(P.TEAMS_BUDGET_VIEW) &&
    ![P.TEAMS_BUDGET_VIEW, P.TEAMS_VIEW, P.FINANCE_VIEW, P.FINANCE_BUDGET_VIEW, P.FINANCE_ACTUAL_VIEW,
      P.FINANCE_COMMITMENT_VIEW].some(key => denied.has(key));
}

export type OwnFundingSlice = {
  id: string; currency: string; from: string; through: string;
  approvedMinor: number; bookedMinor: number; committedMinor: number; attributedRemainderMinor: number;
  reconciliationPending: boolean;
};
export type OwnTeamBudgetSnapshot =
 | { kind: "unavailable" | "unallocated" }
 | { kind: "ready"; currency: string; approvedMinor: number; bookedMinor: number; committedMinor: number;
     remainderMinor: number; currentRemainderMinor: number | null; currentSpendability: "FUNDED" | "UNFUNDED_TODAY" | "REVIEW";
     sliceCount: number; };

export function summarizeOwnTeamBudget(slices: readonly OwnFundingSlice[], today: string): OwnTeamBudgetSnapshot {
  if (!isoDate(today)) return { kind: "unavailable" };
  if (!slices.length) return { kind: "unallocated" };
  if (slices.length > 50) return { kind: "unavailable" };
  const currency = slices[0].currency;
  if (!/^[A-Z]{3}$/.test(currency)) return { kind: "unavailable" };
  const seen = new Set<string>();
  let approvedMinor = 0, bookedMinor = 0, committedMinor = 0, remainderMinor = 0, currentMinor = 0, hasCurrent = false, currentHold = false;
  for (const slice of slices) {
    const { id, from, through, approvedMinor: approved, bookedMinor: booked, committedMinor: committed, attributedRemainderMinor: remainder } = slice;
    if (!id || seen.has(id) || slice.currency !== currency || !isoDate(from) || !isoDate(through) || from > through ||
      ![approved, booked, committed, remainder].every(Number.isSafeInteger) || approved <= 0 || booked < 0 || committed < 0 || remainder < 0 ||
      approved - booked - committed !== remainder) return { kind: "unavailable" };
    seen.add(id);
    approvedMinor += approved; bookedMinor += booked; committedMinor += committed; remainderMinor += remainder;
    if (from <= today && today <= through) {
      hasCurrent = true; currentMinor += remainder;
      currentHold ||= slice.reconciliationPending;
    }
    if (![approvedMinor, bookedMinor, committedMinor, remainderMinor, currentMinor].every(Number.isSafeInteger)) return { kind: "unavailable" };
  }
  return { kind: "ready", currency, approvedMinor, bookedMinor, committedMinor, remainderMinor,
    currentRemainderMinor: hasCurrent && !currentHold ? currentMinor : null,
    currentSpendability: !hasCurrent ? "UNFUNDED_TODAY" : currentHold ? "REVIEW" : "FUNDED",
    sliceCount: seen.size };
}
