/**
 * Family invoice quote primitive for the Familienbereich workflow.
 *
 * Pure calculation only. The server must supply the current tenant's approved
 * tariffs, verified memberships, offer policy version and confirmed credit grants.
 * No household relationship, supplied key, or quote constitutes payer authority.
 * This module cannot issue an invoice, redeem a grant or disclose a family record.
 *
 * Each step is an explicitly configured stack position. Alternatives in a step
 * compete on actual savings; different steps combine in their configured order.
 * All arithmetic is in integer minor units.
 */
export type FamilyCharge = {
  key: string;
  role: "normal" | "count" | "discount";
  duesMinor: number;
  excludedMinor: number;
};

type RankReduction =
  | { fromRank: number; kind: "percent"; percent: number }
  | { fromRank: number; kind: "fixed"; amountMinor: number };

export type FamilyOffer =
  | { id: string; kind: "ranked"; tiers: readonly RankReduction[] }
  | { id: string; kind: "cap"; amountMinor: number }
  | { id: string; kind: "credit"; grantId: string; amountMinor: number; memberKeys: readonly string[] };

export type FamilyOfferStep = {
  id: string;
  alternatives: readonly FamilyOffer[];
};

type Reduction = { stepId: string; offerId: string; amountMinor: number };
type QuoteRow = FamilyCharge & {
  rank: number | null;
  remainingDuesMinor: number;
  reductions: Reduction[];
};
const MAX_MEMBERS = 10;
const MAX_STEPS = 10;
const MAX_ALTERNATIVES = 10;
const MAX_MINOR = 99_999_999;

function integer(value: number, max: number, min = 0): void {
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error("Invalid family quote amount or rank");
  }
}
function identifier(value: string): void {
  if (typeof value !== "string" || !value.trim() || value.length > 100) {
    throw new Error("Invalid family quote identifier");
  }
}
function unique(values: readonly string[]): void {
  values.forEach(identifier);
  if (new Set(values).size !== values.length) throw new Error("Duplicate family quote identifier");
}
function compareKey(a: string,b: string) { return a < b ? -1 : a > b ? 1 : 0; }
function sum(values: readonly number[]) { return values.reduce((s,n) => s+n,0); }
function roundRatio(value: number, numerator: number, denominator: number): number {
  return Number((BigInt(value)*BigInt(numerator)+BigInt(Math.floor(denominator/2)))/BigInt(denominator));
}

/** Allocate a bounded discount without fractional cents, negative rows or lost cents. */
function proportional(weights: readonly number[], amountMinor: number): number[] {
  const total = sum(weights);
  if (!total || !amountMinor) return weights.map(() => 0);
  const discount = Math.min(amountMinor,total);
  let running = 0, allocated = 0;
  return weights.map(weight => {
    running += weight;
    const through = roundRatio(running, discount, total);
    const share = through-allocated;
    allocated = through;
    return share;
  });
}

function validate(charges: readonly FamilyCharge[], steps: readonly FamilyOfferStep[]) {
  if (!charges.length || charges.length > MAX_MEMBERS || steps.length > MAX_STEPS) {
    throw new Error("Invalid family quote size");
  }
  unique(charges.map(c => c.key));
  const keys = new Set(charges.map(c => c.key));
  for (const c of charges) {
    if (!["normal","count","discount"].includes(c.role)) throw new Error("Invalid family role");
    integer(c.duesMinor,MAX_MINOR);
    integer(c.excludedMinor,MAX_MINOR);
  }
  unique(steps.map(s => s.id));
  const offers: FamilyOffer[] = [];
  for (const step of steps) {
    if (!step.alternatives.length || step.alternatives.length > MAX_ALTERNATIVES) {
      throw new Error("Invalid family offer alternatives");
    }
    offers.push(...step.alternatives);
  }
  unique(offers.map(o => o.id));
  unique(offers.flatMap(o => o.kind === "credit" ? [o.grantId] : []));
  for (const offer of offers) {
    if (offer.kind === "ranked") {
      if (!offer.tiers.length || offer.tiers.length > MAX_MEMBERS) throw new Error("Invalid family tiers");
      const ranks = offer.tiers.map(t => t.fromRank);
      if (new Set(ranks).size !== ranks.length) throw new Error("Duplicate family tier rank");
      for (const t of offer.tiers) {
        integer(t.fromRank,MAX_MEMBERS,1);
        if (t.kind === "percent") integer(t.percent,100);
        else if (t.kind === "fixed") integer(t.amountMinor,MAX_MINOR);
        else throw new Error("Invalid family tier kind");
      }
    } else if (offer.kind === "cap" || offer.kind === "credit") {
      integer(offer.amountMinor,MAX_MINOR);
      if (offer.kind === "credit") {
        unique(offer.memberKeys);
        if (!offer.memberKeys.length || offer.memberKeys.length > MAX_MEMBERS ||
            offer.memberKeys.some(key => !keys.has(key))) throw new Error("Invalid credit member scope");
      }
    } else {
      throw new Error("Invalid family offer kind");
    }
  }
}

function savings(rows: readonly QuoteRow[], offer: FamilyOffer): number[] {
  if (offer.kind === "ranked") {
    const tiers = [...offer.tiers].sort((a,b) => b.fromRank-a.fromRank);
    return rows.map(r => {
      if (r.role !== "discount" || r.rank === null) return 0;
      const rank = r.rank;
      const tier = tiers.find(t => t.fromRank <= rank);
      if (!tier) return 0;
      const amount = tier.kind === "percent"
        ? roundRatio(r.remainingDuesMinor,tier.percent,100)
        : tier.amountMinor;
      return Math.min(r.remainingDuesMinor,amount);
    });
  }
  if (offer.kind === "cap") {
    // Count-only people contribute to rank and the applicable family dues cap,
    // while normal memberships and non-dues charges remain outside the cap.
    const weights = rows.map(r => r.role === "normal" ? 0 : r.remainingDuesMinor);
    return proportional(weights,Math.max(0,sum(weights)-offer.amountMinor));
  }
  const eligible = new Set(offer.memberKeys);
  return proportional(rows.map(r => eligible.has(r.key) ? r.remainingDuesMinor : 0),offer.amountMinor);
}

export function quoteHouseholdOffers(charges: readonly FamilyCharge[], steps: readonly FamilyOfferStep[]) {
  validate(charges,steps);
  // Immutable base-dues ranking, including explicit count-only members.
  // Never rank on equipment, later credits, payer, name or current input order.
  let rank = 0;
  const rows: QuoteRow[] = [...charges]
    .sort((a,b) => b.duesMinor-a.duesMinor || compareKey(a.key,b.key))
    .map(c => ({
      key: c.key, role: c.role, duesMinor: c.duesMinor, excludedMinor: c.excludedMinor,
      rank: c.role === "normal" ? null : ++rank,
      remainingDuesMinor: c.duesMinor, reductions: [],
    }));
  const applied = steps.map(step => {
    const candidates = step.alternatives.map(offer => {
      const shares = savings(rows,offer);
      return { offerId: offer.id, shares, amountMinor: sum(shares) };
    }).sort((a,b) => b.amountMinor-a.amountMinor || compareKey(a.offerId,b.offerId));
    const winner = candidates[0];
    if (winner.amountMinor > 0) {
      rows.forEach((r,i) => {
        const amountMinor = winner.shares[i];
        if (!amountMinor) return;
        r.remainingDuesMinor -= amountMinor;
        r.reductions.push({stepId:step.id,offerId:winner.offerId,amountMinor});
      });
    }
    return {
      stepId: step.id,
      selectedOfferId: winner.amountMinor > 0 ? winner.offerId : null,
      amountMinor: winner.amountMinor,
      alternatives: candidates.map(({offerId,amountMinor}) => ({offerId,amountMinor})),
    };
  });
  const duesMinor = sum(rows.map(r => r.duesMinor));
  const excludedMinor = sum(rows.map(r => r.excludedMinor));
  const remainingDuesMinor = sum(rows.map(r => r.remainingDuesMinor));
  return {
    rows: rows.map(r => ({ ...r, totalMinor: r.remainingDuesMinor+r.excludedMinor })),
    applied, duesMinor, excludedMinor, grossMinor: duesMinor+excludedMinor,
    savingsMinor: duesMinor-remainingDuesMinor, totalMinor: remainingDuesMinor+excludedMinor,
  };
}
