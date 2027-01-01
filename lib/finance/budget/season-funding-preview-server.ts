import type { Prisma, PrismaClient } from "@prisma/client";
import { hasOwnTeamBudgetScope } from "./own-team-budget-authority";
import type { OwnTeamBudgetActor } from "./own-team-budget";
import { createHash } from "node:crypto";
import { z } from "zod";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { requireFinanceBudgetView, requireFinanceBudgetManage, requireFinanceBudgetApprove, canManageDraftBudget, canApproveBudget, type FinanceAuthContext } from "../finance-authorization";
import { FinanceDomainError } from "../errors";
import { isSupportedIso4217CurrencyCode } from "../currency/iso4217-currency";
import { allocationProblem, distribution } from "./allocations";
import { computeBudgetPlanningTotals } from "./budget-planning-totals";
import { isoDate, previewSeasonFunding, SEASON_FUNDING_LIMIT, SEASON_FUNDING_DRAFT_LIMIT, type SeasonFundingPlanningContext, type SeasonFundingTeam, type SeasonFundingDraft } from "./season-funding-preview";

const date = (value: Date) => value.toISOString().slice(0, 10);
const denied = () => new FinanceDomainError("FINANCE_BUDGET_NOT_READY", "Budget nicht verfügbar. Bitte neu laden.", 409);

/** Read-only, consistent snapshot of one explicit approved annual baseline and the overlapping canonical team-seasons. */
export async function loadSeasonFundingPlanningContext(
  db: PrismaClient,
  ctx: FinanceAuthContext,
  financeYearId: string,
  expectedBaselineId: string,
): Promise<SeasonFundingPlanningContext> {
  return db.$transaction(tx => readSeasonFundingContext(tx, ctx, financeYearId, expectedBaselineId), { isolationLevel: "RepeatableRead" });
}

export async function readSeasonFundingContext(
  tx: Prisma.TransactionClient, ctx: FinanceAuthContext, financeYearId: string, expectedBaselineId: string,
): Promise<SeasonFundingPlanningContext> {
  requireFinanceBudgetView(ctx);
  return readSeasonFundingContextAfterAuthorization(tx, ctx.tenantId, canManageDraftBudget(ctx) && canApproveBudget(ctx), financeYearId, expectedBaselineId);
}

/** Internal finance-domain reader, used only by the own-team aggregate service.
 * Never bind this function to a client action or return its unprojected content.
 * Its separate authority is exact, and it cannot review/edit funding. */
export async function readOwnTeamFundingContext(tx: Prisma.TransactionClient, actor: OwnTeamBudgetActor, teamSeasonId: string, financeYearId: string, expectedBaselineId: string): Promise<SeasonFundingPlanningContext> {
  if (!await hasOwnTeamBudgetScope(tx, actor, teamSeasonId)) throw new FinanceDomainError("FINANCE_FORBIDDEN", "Kein Zugriff.", 403);
  const slice = await tx.financeSeasonFundingSlice.findFirst({ where: { tenantId: actor.tenantId, teamSeasonId, plan: { tenantId: actor.tenantId, budgetVersionId: expectedBaselineId, budgetVersion: { budget: { tenantId: actor.tenantId, financeYearId, financeYear: { tenantId: actor.tenantId } } } } }, select: { id: true } });
  if (!slice) throw new FinanceDomainError("FINANCE_FORBIDDEN", "Kein Zugriff.", 403);
  return readSeasonFundingContextAfterAuthorization(tx, actor.tenantId, false, financeYearId, expectedBaselineId);
}
async function readSeasonFundingContextAfterAuthorization(
  tx: Prisma.TransactionClient, tenantId: string, canReviewFunding: boolean, financeYearId: string, expectedBaselineId: string,
): Promise<SeasonFundingPlanningContext> {
  if (typeof financeYearId !== "string" || !financeYearId || financeYearId.length > 128 || typeof expectedBaselineId !== "string" || !expectedBaselineId || expectedBaselineId.length > 128) throw denied();
    const budget = await tx.financeBudget.findFirst({
      where: { tenantId, financeYearId, financeYear: { tenantId } },
      select: {
        id: true, currentBaselineVersionId: true,
        financeYear: { select: { name: true, startDate: true, endDate: true, status: true, archivedAt: true } },
        currentBaselineVersion: { select: { id: true, budgetId: true, status: true, approvedAt: true, baseCurrency: true, allocations: true } },
      },
    });
    if (!budget) throw denied();
    const baseline = budget.currentBaselineVersion;
    if (!baseline || budget.currentBaselineVersionId !== expectedBaselineId || baseline.id !== expectedBaselineId || baseline.budgetId !== budget.id || baseline.status !== "APPROVED" || !baseline.approvedAt) {
      return { kind: "unavailable", reason: "BASELINE" };
    }
    const year = budget.financeYear;
    const yearFrom = date(year.startDate);
    const yearThrough = date(year.endDate);
    if (year.status !== "ACTIVE" || year.archivedAt || !isoDate(yearFrom) || !isoDate(yearThrough) || yearFrom > yearThrough) return { kind: "unavailable", reason: "YEAR" };
    if (!baseline.baseCurrency || !/^[A-Z]{3}$/.test(baseline.baseCurrency) || !isSupportedIso4217CurrencyCode(baseline.baseCurrency)) return { kind: "unavailable", reason: "CURRENCY" };
    const budgetLines = await tx.financeBudgetLine.findMany({
        where: { budgetVersionId: baseline.id },
        select: { id: true, amountMinor: true, financialAccount: { select: {
          name: true, tenantId: true, canonicalSemantic: true, lifecycle: true, archivedAt: true, nodeKind: true,
          reportingGroup: { select: { tenantId: true, lifecycle: true, archivedAt: true } },
        } } },
        orderBy: [{ financialAccount: { name: "asc" } }, { id: "asc" }], take: SEASON_FUNDING_LIMIT + 1,
      });
    if (budgetLines.length > SEASON_FUNDING_LIMIT) return { kind: "unavailable", reason: "LIMIT" };
    const teamSeasons = await tx.teamSeason.findMany({
        where: { team: { tenantId }, season: { startDate: { lte: year.endDate }, endDate: { gte: year.startDate } } },
        select: {
          id: true, teamId: true, displayName: true, status: true,
          team: { select: { isActive: true } },
          season: { select: { id: true, name: true, startDate: true, endDate: true } },
          // Two distinct primary rows are already ambiguous; do not pick the first.
          orgUnits: { where: { isPrimary: true }, take: 2, select: { tenantId: true, orgUnit: { select: { id: true, name: true, tenantId: true, status: true, archivedAt: true } } } },
        },
        orderBy: [{ season: { startDate: "asc" } }, { displayName: "asc" }, { id: "asc" }], take: SEASON_FUNDING_LIMIT + 1,
      });
    if (teamSeasons.length > SEASON_FUNDING_LIMIT) return { kind: "unavailable", reason: "LIMIT" };
    if (budgetLines.some(line => line.financialAccount.tenantId !== tenantId || line.financialAccount.reportingGroup.tenantId !== tenantId)) return { kind: "unavailable", reason: "PLAN" };
    const parsed = distribution.safeParse(baseline.allocations ?? []);
    const annualExpense = computeBudgetPlanningTotals(budgetLines).totalExpenseMinor;
    if (!parsed.success || !Number.isSafeInteger(annualExpense) || allocationProblem(parsed.data, annualExpense)) return { kind: "unavailable", reason: "PLAN" };
    const shares = new Map(parsed.data.flatMap(row => row.teams.map(team => [team.id, team.amountMinor] as const)));
    const teams: SeasonFundingTeam[] = teamSeasons.map(team => {
      const primary = team.orgUnits.length === 1 ? team.orgUnits[0] : undefined;
      const ownPrimary = primary?.tenantId === tenantId && primary.orgUnit.tenantId === tenantId ? primary.orgUnit : null;
      const from = date(team.season.startDate) > yearFrom ? date(team.season.startDate) : yearFrom;
      const through = date(team.season.endDate) < yearThrough ? date(team.season.endDate) : yearThrough;
      const state = !team.team.isActive ? "TEAM_INACTIVE" : team.status !== "ACTIVE" ? "SEASON_INACTIVE" :
        !ownPrimary || ownPrimary.status !== "ACTIVE" || ownPrimary.archivedAt || from > through ? "PRIMARY_REVIEW" : "ELIGIBLE";
      return {
        id: team.id, name: team.displayName, teamId: team.teamId,
        seasonId: team.season.id, seasonName: team.season.name, from, through,
        primaryOrgUnit: ownPrimary ? { id: ownPrimary.id, name: ownPrimary.name } : null,
        state, annualShareMinor: shares.get(team.teamId) ?? null,
      };
    });
    const context = {
      kind: "ready" as const, baselineId: baseline.id, financeYearName: year.name, currency: baseline.baseCurrency, teams,
      lines: budgetLines.filter(line => line.financialAccount.canonicalSemantic === "EXPENSE" && line.financialAccount.nodeKind === "POSTING" && line.financialAccount.lifecycle === "ACTIVE" && !line.financialAccount.archivedAt && line.financialAccount.reportingGroup.lifecycle === "ACTIVE" && !line.financialAccount.reportingGroup.archivedAt && line.amountMinor > 0)
        .map(line => ({ id: line.id, name: line.financialAccount.name, amountMinor: line.amountMinor })),
    };
    const contextRevision = createHash("sha256").update(JSON.stringify(context)).digest("hex");
    const plan = await tx.financeSeasonFundingPlan.findFirst({
      where: { tenantId, budgetVersionId: baseline.id, budgetVersion: { budget: { tenantId } } },
      select: { contextRevision: true, currency: true, revision: true, reviewedAt: true,
        slices: { select: { teamSeasonId: true, budgetLineId: true, amountMinor: true, fundingFrom: true, fundingThrough: true },
          orderBy: [{ teamSeasonId: "asc" }, { budgetLineId: "asc" }], take: SEASON_FUNDING_DRAFT_LIMIT + 1 },
      },
    });
    const drafts = plan?.slices.map(slice => ({
      teamSeasonId: slice.teamSeasonId, budgetLineId: slice.budgetLineId, amountMinor: slice.amountMinor,
      from: date(slice.fundingFrom), through: date(slice.fundingThrough),
    })) ?? [];
    const valid = previewSeasonFunding(context, drafts);
    const current = !!plan && plan.contextRevision === contextRevision && plan.currency === context.currency
      && valid.kind === "valid" && !valid.needsAnnualShareReview;
    return {
      ...context, contextRevision,
      canReviewFunding,
      saved: plan ? { revision: plan.revision, reviewedAt: plan.reviewedAt.toISOString(), current, drafts: current ? drafts : [] } : null,
    };
}

const id = z.string().min(1).max(128);
const dateOnly = z.string().refine(isoDate);
const saveInput = z.object({
  financeYearId: id, baselineId: id,
  contextRevision: z.string().regex(/^[a-f0-9]{64}$/),
  expectedRevision: z.number().int().min(0).max(2147483646),
  drafts: z.array(z.object({
    teamSeasonId: id, budgetLineId: id, amountMinor: z.number().int().positive().max(2147483647),
    from: dateOnly, through: dateOnly,
  }).strict()).min(1).max(SEASON_FUNDING_DRAFT_LIMIT),
}).strict();
const forbidden = () => new FinanceDomainError("FINANCE_FORBIDDEN", "Kein Zugriff auf die Saisonbudget-Freigabe.", 403);
const asDate = (value: string) => new Date(value + "T00:00:00Z");

/** Explicit complete-set review, never a spending grant. Membership and current permissions
 * are reloaded within the same serializable write as the exact baseline, caps and audit. */
export async function saveReviewedSeasonFunding(
  db: PrismaClient,
  actor: { tenantId: string; userId: string; membershipId: string },
  input: unknown,
): Promise<SeasonFundingPlanningContext> {
  const parsed = saveInput.safeParse(input);
  if (!parsed.success) throw new FinanceDomainError("FINANCE_BUDGET_NOT_READY", "Ungültige Zuteilung. Bitte prüfen.", 400);
  const value = parsed.data;
  try {
    return await db.$transaction(async tx => {
      const membership = await tx.$queryRaw<Array<{ tenantKey: string }>>`
        SELECT t."key" AS "tenantKey" FROM "TenantMembership" m
        JOIN "Tenant" t ON t.id = m."tenantId"
        JOIN "User" u ON u.id = m."userId"
        WHERE m.id = ${actor.membershipId} AND m."tenantId" = ${actor.tenantId}
          AND m."userId" = ${actor.userId} AND m."isActive" AND u."isActive" AND t.status = 'ACTIVE'
        FOR SHARE OF m, t, u
      `;
      if (membership.length !== 1) throw forbidden();
      const fresh = await readFreshRecordSources(tx, { tenantId: actor.tenantId, userId: actor.userId, tenantKey: membership[0].tenantKey });
      if (!fresh) throw forbidden();
      const ctx: FinanceAuthContext = { tenantId: actor.tenantId, userId: actor.userId,
        permissionKeys: new Set([...fresh.platform, ...fresh.tenant].filter(key => !fresh.denied.has(key))),
        deniedPermissionKeys: fresh.denied };
      requireFinanceBudgetView(ctx);
      requireFinanceBudgetManage(ctx);
      requireFinanceBudgetApprove(ctx);
      const context = await readSeasonFundingContext(tx, ctx, value.financeYearId, value.baselineId);
      if (context.kind !== "ready" || context.contextRevision !== value.contextRevision ||
        (context.saved?.revision ?? 0) !== value.expectedRevision) throw denied();
      const preview = previewSeasonFunding(context, value.drafts);
      if (preview.kind !== "valid" || preview.needsAnnualShareReview)
        throw new FinanceDomainError("FINANCE_BUDGET_NOT_READY", "Jahresanteile und Zuteilungen müssen vollständig geprüft werden.", 409);
      const previous = await tx.financeSeasonFundingPlan.findFirst({
        where: { tenantId: ctx.tenantId, budgetVersionId: context.baselineId },
        include: { slices: { take: SEASON_FUNDING_DRAFT_LIMIT + 1 } },
      });
      if (previous && previous.slices.length > SEASON_FUNDING_DRAFT_LIMIT) throw denied();
      const now = new Date();
      let planId: string;
      if (previous) {
        const update = await tx.financeSeasonFundingPlan.updateMany({
          where: { id: previous.id, tenantId: ctx.tenantId, revision: value.expectedRevision },
          data: { revision: { increment: 1 }, contextRevision: value.contextRevision,
            currency: context.currency, reviewedByUserId: ctx.userId, reviewedAt: now },
        });
        if (update.count !== 1) throw denied();
        planId = previous.id;
      } else {
        const plan = await tx.financeSeasonFundingPlan.create({ data: {
          tenantId: ctx.tenantId, budgetVersionId: context.baselineId, contextRevision: value.contextRevision,
          currency: context.currency, reviewedByUserId: ctx.userId, reviewedAt: now,
        } });
        planId = plan.id;
      }
      // A slice with an economic allocation is part of the immutable history.
      // Keep its identity and period, and do not reduce its reviewed allowance.
      // Released balances and baseline carry-forward require a separate explicit reconciliation.
      const assigned = previous?.slices.length ? await tx.financeSeasonCommitmentAllocation.findMany({
        where: { tenantId: ctx.tenantId, fundingSliceId: { in: previous.slices.map(slice => slice.id) } },
        distinct: ["fundingSliceId"], select: { fundingSliceId: true },
      }) : [];
      const assignedIds = new Set(assigned.map(item => item.fundingSliceId));
      for (const slice of previous?.slices ?? []) {
        if (!assignedIds.has(slice.id)) continue;
        const replacement = value.drafts.find(draft => draft.teamSeasonId === slice.teamSeasonId && draft.budgetLineId === slice.budgetLineId);
        if (!replacement || replacement.amountMinor < slice.amountMinor ||
          replacement.from !== date(slice.fundingFrom) || replacement.through !== date(slice.fundingThrough)) {
          throw new FinanceDomainError("FINANCE_BUDGET_NOT_READY", "Zuteilung ist bereits mit wirtschaftlichen Verpflichtungen verbunden. Zuerst ausdrücklich abstimmen.", 409);
        }
      }
      const keys = new Set(value.drafts.map(draft => JSON.stringify([draft.teamSeasonId, draft.budgetLineId])));
      const removed = previous?.slices.filter(slice => !keys.has(JSON.stringify([slice.teamSeasonId, slice.budgetLineId]))).map(slice => slice.id) ?? [];
      if (removed.length) await tx.financeSeasonFundingSlice.deleteMany({ where: { id: { in: removed }, tenantId: ctx.tenantId, planId } });
      for (const draft of value.drafts) {
        const amounts = { amountMinor: draft.amountMinor, fundingFrom: asDate(draft.from), fundingThrough: asDate(draft.through) };
        await tx.financeSeasonFundingSlice.upsert({
          where: { planId_teamSeasonId_budgetLineId: { planId, teamSeasonId: draft.teamSeasonId, budgetLineId: draft.budgetLineId } },
          create: { tenantId: ctx.tenantId, planId, teamSeasonId: draft.teamSeasonId, budgetLineId: draft.budgetLineId, ...amounts },
          update: amounts,
        });
      }
      const before = previous?.slices.map(slice => ({ teamSeasonId: slice.teamSeasonId, budgetLineId: slice.budgetLineId,
        amountMinor: slice.amountMinor, from: date(slice.fundingFrom), through: date(slice.fundingThrough) } satisfies SeasonFundingDraft));
      await writeAuditRecord(tx, { tenantId: ctx.tenantId, actorUserId: ctx.userId, moduleKey: "finance",
        entityType: "FinanceSeasonFundingPlan", entityId: planId, action: previous ? "UPDATE" : "CREATE",
        beforeJson: previous ? { revision: previous.revision, drafts: before } : undefined,
        afterJson: { revision: value.expectedRevision + 1, drafts: value.drafts, baselineId: context.baselineId, currency: context.currency } });
      return readSeasonFundingContext(tx, ctx, value.financeYearId, value.baselineId);
    }, { isolationLevel: "Serializable" });
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? error.code : undefined;
    if (code === "P2034" || code === "P2002") throw denied();
    throw error;
  }
}
