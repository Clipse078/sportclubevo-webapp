import type { PrismaClient } from "@prisma/client";
import type { FinanceAuthContext } from "@/lib/finance/finance-authorization";
import { hasFinancePermission } from "@/lib/finance/finance-authorization";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { familyOfferForbidden, requireFamilyOfferStaff } from "./family-offer-access";
import { catalog } from "./pricing";
import { parseFamilyPayerProposals, resolveFamilyPayerProposals } from "./family-payer-proposal";
import { familyOfferMembers } from "./family-offer-members";
import { previewFamilyOfferContributions, partitionFamilyOfferPreview, type FamilyOfferPreviewInput, type FamilyOfferPreviewPolicy } from "./household-offer-preview";

export type FamilyOfferStaffReview = {
  selection: FamilyOfferPreviewInput;
  expectedTariffUpdatedAt: string;
  /** Unsaved staff proposal, never an approved/persisted policy. */
  proposedPolicy: FamilyOfferPreviewPolicy;
  /** Opaque rehearsal labels, NOT payer IDs or grants. */
  groups: readonly { key: string; memberKeys: readonly string[] }[];
};

const stale = () => new Error("Tarife oder Saison wurden geändert. Bitte neu laden und erneut prüfen.");
const invalid = () => new Error("Familienangebot: Auswahl prüfen.");

/** Internal staff-only, read-only rehearsal, not a server action or API.
 * The caller provides the authenticated tenant/user and tenant key from the
 * server context. Do not accept an identity, tenant or permission set from a
 * client. One consistent read snapshot uses the live authorization, current
 * member contacts and tariff catalogue. All rows stay private to authorized
 * finance staff. Neither a proposed grouping nor this quote grants payer
 * visibility, persists a policy, reserves a credit or issues an invoice.
 */
async function runReview(
  db: Pick<PrismaClient, "$transaction">,
  ctx: FinanceAuthContext,
  tenantKey: string,
  review: FamilyOfferStaffReview,
  explicitPayers?: { value: unknown },
) {
  if (!ctx.tenantId || !ctx.userId || !tenantKey?.trim()) throw familyOfferForbidden();
  const { selection, proposedPolicy, expectedTariffUpdatedAt, groups } = review;
  if (!Array.isArray(selection.members) || selection.members.length < 1 || selection.members.length > 10 ||
      new Set(selection.members.map(member => member.key)).size !== selection.members.length ||
      selection.members.some(member => typeof member.key !== "string" || member.key.length > 100 || !/^member:[\w-]+$/.test(member.key)) ||
      typeof selection.season !== "string" || !selection.season.trim() || selection.season.length > 30 ||
      selection.season !== proposedPolicy.season ||
      typeof expectedTariffUpdatedAt !== "string" || expectedTariffUpdatedAt.length !== 24 ||
      !Array.isArray(groups) || groups.length < 1 || groups.length > 10 ||
      groups.some(group => !Array.isArray(group.memberKeys) || group.memberKeys.length < 1 || group.memberKeys.length > 10)) throw invalid();

  const payerProposals = explicitPayers ? parseFamilyPayerProposals(explicitPayers.value, groups) : null;
  const keys = selection.members.map(member => member.key);
  return db.$transaction(async tx => {
    const effective = await requireFamilyOfferStaff(tx, ctx, tenantKey);

    const [profile, season] = await Promise.all([
      tx.clubInvoiceProfile.findUnique({ where: { tenantId: effective.tenantId },
        select: { tariffs: true, updatedAt: true } }),
      // Current season key from the canonical shared season record; no
      // historical/future quote or free-form season substitution in this step.
      tx.season.findFirst({ where: { key: selection.season, isActive: true }, select: { key: true, name: true } }),
    ]);
    if (!profile || !season || profile.updatedAt.toISOString() !== expectedTariffUpdatedAt) throw stale();

    const rules = catalog.parse(profile.tariffs);
    if (rules.some(rule => rule.team || rule.group) && !hasFinancePermission(effective, PERMISSIONS.TEAMS_VIEW)) throw familyOfferForbidden();

    // Reuse live exact-tenant, active-person and effective membership filters;
    // NEVER call the household/guardian hint path or look up suggested payers.
    const people = await familyOfferMembers(tx, effective, keys, season.key);
    const chosen = previewFamilyOfferContributions(selection, people, rules, proposedPolicy);
    const drafts = partitionFamilyOfferPreview(chosen, groups);
    const payerCandidates = payerProposals
      ? await resolveFamilyPayerProposals(tx, effective.tenantId, payerProposals, drafts) : null;
    // Mirror the issuer's individual targets and grouped member keys. Never
    // return invoice details or treat a negative snapshot as an issue lock.
    const periods = [...new Set([season.key, season.name].filter(label => label.trim()))];
    const batches = periods.map(label => ("Mitgliederbeitrag " + label).toLowerCase().replace(/\s+/g, " ").trim());
    const prior = await tx.clubInvoice.findFirst({
      where: {
        tenantId: effective.tenantId, status: { not: "VOID" },
        AND: [
          { OR: [
            { batch: { in: batches } },
            ...periods.map(label => ({ snapshot: { path: ["terms", "service"], equals: label } })),
          ] },
          { OR: [
            { batch: { startsWith: "mitgliederbeitrag" }, target: { in: keys } },
            ...keys.map(key => ({ snapshot: { path: ["memberKeys"], array_contains: [key] } })),
          ] },
        ],
      },
      select: { id: true },
    });
    return {
      review: {
        priorContributionFound: Boolean(prior),
        kind: "STAFF_REHEARSAL_ONLY" as const,
        tariffUpdatedAt: profile.updatedAt.toISOString(),
        season: season.key,
        quote: chosen,
        groups: drafts,
        // Even unblocked amount/line limits are not issuer/payer authorization.
        canIssue: false as const,
      },
      payerCandidates,
    };
  }, { isolationLevel: "RepeatableRead" });
}

/** Existing client action uses only this unchanged staff quote projection;
 * it cannot request or disclose the internal payer proposal.
 */
export async function reviewFamilyOffer(
  db: Pick<PrismaClient, "$transaction">, ctx: FinanceAuthContext,
  tenantKey: string, review: FamilyOfferStaffReview,
) {
  return (await runReview(db, ctx, tenantKey, review)).review;
}

/** Next internal staff workflow rehearsal, with explicit payer candidates
 * tied to the exact calculated groups in the same authorized snapshot.
 * No action/route invokes this yet, and no financial grant is created.
 */
export async function reviewFamilyOfferWithPayerCandidates(
  db: Pick<PrismaClient, "$transaction">, ctx: FinanceAuthContext,
  tenantKey: string, review: FamilyOfferStaffReview, payerProposals: unknown,
) {
  const result = await runReview(db, ctx, tenantKey, review, { value: payerProposals });
  if (!result.payerCandidates) throw invalid();
  return { ...result.review, payerCandidates: result.payerCandidates };
}
