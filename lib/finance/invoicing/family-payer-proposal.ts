import type { Prisma } from "@prisma/client";

import { requiresFamilyInvoiceSplit, type partitionFamilyOfferPreview } from "./family-offer-groups";

type Candidate = {
  groupKey: string;
  payerPersonId: string;
  partyId: string;
  expectedPartyVersion: number;
  expectedPayerUpdatedAt: string;
};

const unavailable = () => new Error("Zahlungspflichtige prüfen. Debitor, Person oder Version ist nicht mehr aktuell.");
const identifier = (value: unknown): value is string =>
  typeof value === "string" && /^[\w-]{1,100}$/.test(value);
const groupKey = (value: unknown): value is string =>
  typeof value === "string" && value.length > 0 && value.length <= 100 && value.trim() === value && !/[\u0000-\u001f\u007f]/.test(value);
function timestamp(value: unknown): value is string {
  return typeof value === "string" && value.length === 24 &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString() === value;
}

/** Validate a complete explicit candidate per existing invoice group.
 * Do not accept recipient details, user IDs, member keys, grants or amounts.
 * Repeated groups must agree on both identities and versions. Only the
 * server-priced quote can determine whether a split is necessary.
 */
export function parseFamilyPayerProposals(input: unknown, groups: readonly { key: string }[]): Candidate[] {
  const allowed = ["groupKey", "payerPersonId", "partyId", "expectedPartyVersion", "expectedPayerUpdatedAt"];
  if (!Array.isArray(input) || input.length < 1 || input.length > 10 ||
      input.length !== groups.length || groups.some(group => !groupKey(group.key)) ||
      new Set(groups.map(group => group.key)).size !== groups.length) throw unavailable();
  const keys = new Set(groups.map(group => group.key));
  const people = new Map<string, Candidate>(), parties = new Set<string>();
  return input.map(item => {
    if (!item || typeof item !== "object" || Array.isArray(item) ||
        Object.keys(item).length !== allowed.length ||
        !Object.keys(item).every(key => allowed.includes(key))) throw unavailable();
    const row = item as Record<string, unknown>;
    if (!groupKey(row.groupKey) || !keys.delete(row.groupKey) ||
        !identifier(row.payerPersonId) ||
        !identifier(row.partyId) ||
        typeof row.expectedPartyVersion !== "number" || !Number.isSafeInteger(row.expectedPartyVersion) ||
        row.expectedPartyVersion < 1 || !timestamp(row.expectedPayerUpdatedAt)) throw unavailable();
    const previous = people.get(row.payerPersonId);
    if (previous && (previous.partyId !== row.partyId ||
        previous.expectedPartyVersion !== row.expectedPartyVersion ||
        previous.expectedPayerUpdatedAt !== row.expectedPayerUpdatedAt)) throw unavailable();
    if (!previous && parties.has(row.partyId)) throw unavailable();
    const candidate = {
      groupKey: row.groupKey, payerPersonId: row.payerPersonId, partyId: row.partyId,
      expectedPartyVersion: row.expectedPartyVersion, expectedPayerUpdatedAt: row.expectedPayerUpdatedAt,
    };
    people.set(row.payerPersonId, candidate);
    parties.add(row.partyId);
    return candidate;
  });
}

type Tx = Pick<Prisma.TransactionClient, "person" | "clubFinanceParty" | "tenantMembership">;

/** Internal staff-only lookup called INSIDE the freshly authorized quotation
 * transaction. It does not establish household membership, financial liability,
 * guardian authority, invoice recipient authority or a family portal grant.
 * Never call it from a member-facing action or use its result to issue a bill.
 */
export async function resolveFamilyPayerProposals(tx: Tx, tenantId: string, candidates: readonly Candidate[],
  groups: ReturnType<typeof partitionFamilyOfferPreview>,
) {
  if (!tenantId || candidates.length < 1 || candidates.length > 10) throw unavailable();
  const byKey = new Map(groups.map(group => [group.key, group]));
  const payerIds = [...new Set(candidates.map(row => row.payerPersonId))];
  const partyIds = [...new Set(candidates.map(row => row.partyId))];
  for (const id of payerIds) {
    const proposed = candidates.filter(row => row.payerPersonId === id).map(row => {
      const group = byKey.get(row.groupKey);
      if (!group || !byKey.delete(row.groupKey)) throw unavailable();
      return group;
    });
    if (proposed.length > 1 && !requiresFamilyInvoiceSplit(proposed)) {
      throw new Error("Rechnungsgruppen für dieselbe zahlungspflichtige Person zusammenfassen oder Aufteilung prüfen.");
    }
  }
  if (byKey.size || payerIds.length !== partyIds.length) throw unavailable();
  const [persons, parties] = await Promise.all([
    tx.person.findMany({
      where: { tenantId, isActive: true, id: { in: payerIds } },
      select: { id: true, tenantId: true, updatedAt: true, userId: true },
    }),
    tx.clubFinanceParty.findMany({
      where: { tenantId, customer: true, archived: false, id: { in: partyIds } },
      select: { id: true, tenantId: true, source: true, identity: true, version: true, customer: true, archived: true },
    }),
  ]);
  if (persons.length !== payerIds.length || parties.length !== partyIds.length) throw unavailable();
  const personById = new Map(persons.map(person => [person.id, person]));
  const partyById = new Map(parties.map(party => [party.id, party]));
  // Check tenant and expected versions again on the actual projected records.
  const pairs = candidates.map(candidate => {
    const person = personById.get(candidate.payerPersonId), party = partyById.get(candidate.partyId);
    if (!person || !party || person.tenantId !== tenantId || party.tenantId !== tenantId ||
        party.archived || !party.customer || party.version !== candidate.expectedPartyVersion ||
        person.updatedAt.toISOString() !== candidate.expectedPayerUpdatedAt) throw unavailable();
    const source = "member:" + person.id;
    const canonicalSource = party.source === source && party.identity === source;
    const manualSource = party.source === null && party.identity.startsWith("custom:");
    // A member/sponsor/other party sourced from a different Person is not a
    // candidate for that payer. A custom debtor still needs human evidence.
    if (!canonicalSource && !manualSource) throw unavailable();
    return { candidate, person, canonicalSource };
  });
  const accountIds = [...new Set(pairs.flatMap(({ person }) => person.userId ? [person.userId] : []))];
  const active = accountIds.length ? await tx.tenantMembership.findMany({
    where: { tenantId, userId: { in: accountIds }, isActive: true, user: { isActive: true }, tenant: { status: "ACTIVE" } },
    select: { userId: true, tenantId: true },
  }) : [];
  const activeUsers = new Set(active.filter(row => row.tenantId === tenantId).map(row => row.userId));
  return pairs.map(({ candidate, person, canonicalSource }) => ({
    groupKey: candidate.groupKey,
    payerPersonId: candidate.payerPersonId,
    partyId: candidate.partyId,
    partyVersion: candidate.expectedPartyVersion,
    payerUpdatedAt: candidate.expectedPayerUpdatedAt,
    partyLink: canonicalSource ? "CANONICAL_MEMBER_SOURCE" as const : "MANUAL_DEBTOR_REVIEW" as const,
    accountState: person.userId && activeUsers.has(person.userId)
      ? "LINKED_ACTIVE_ACCOUNT" as const : "NO_ACTIVE_LINKED_ACCOUNT" as const,
    // Even an active linked account or canonical debtor is NOT approval
    // to see another member's financial data or to pay their contribution.
    status: "PAYER_AUTHORITY_REVIEW_REQUIRED" as const,
    canIssue: false as const,
    canAccessFamilyInvoice: false as const,
  }));
}
