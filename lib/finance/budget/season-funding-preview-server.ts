import type { Prisma, PrismaClient } from "@prisma/client";
import { requireFinanceBudgetView, type FinanceAuthContext } from "../finance-authorization";
import { FinanceDomainError } from "../errors";
import { isSupportedIso4217CurrencyCode } from "../currency/iso4217-currency";
import { allocationProblem, distribution } from "./allocations";
import { computeBudgetPlanningTotals } from "./budget-planning-totals";
import { isoDate, SEASON_FUNDING_LIMIT, type SeasonFundingPlanningContext, type SeasonFundingTeam } from "./season-funding-preview";

const date = (value: Date) => value.toISOString().slice(0, 10);
const denied = () => new FinanceDomainError("FINANCE_BUDGET_NOT_READY", "Budget nicht verfügbar. Bitte neu laden.", 409);

/** Read-only, consistent snapshot of one explicit approved annual baseline and the overlapping canonical team-seasons. */
export async function loadSeasonFundingPlanningContext(
  db: PrismaClient,
  ctx: FinanceAuthContext,
  financeYearId: string,
  expectedBaselineId: string,
): Promise<SeasonFundingPlanningContext> {
  requireFinanceBudgetView(ctx);
  if (typeof financeYearId !== "string" || !financeYearId || financeYearId.length > 128 || typeof expectedBaselineId !== "string" || !expectedBaselineId || expectedBaselineId.length > 128) throw denied();
  return db.$transaction(tx => readSeasonFundingPlanningContext(tx, ctx, financeYearId, expectedBaselineId), { isolationLevel: "RepeatableRead" });
}

/** Share one exact transaction when comparing multiple annual baselines. */
export async function readSeasonFundingPlanningContext(
  tx: Prisma.TransactionClient,
  ctx: FinanceAuthContext,
  financeYearId: string,
  expectedBaselineId: string,
): Promise<SeasonFundingPlanningContext> {
  requireFinanceBudgetView(ctx);
  if (typeof financeYearId !== "string" || !financeYearId || financeYearId.length > 128 || typeof expectedBaselineId !== "string" || !expectedBaselineId || expectedBaselineId.length > 128) throw denied();
  const tenantId = ctx.tenantId;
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
    return {
      kind: "ready", baselineId: baseline.id, financeYearName: year.name, currency: baseline.baseCurrency, teams,
      lines: budgetLines.filter(line => line.financialAccount.canonicalSemantic === "EXPENSE" && line.financialAccount.nodeKind === "POSTING" && line.financialAccount.lifecycle === "ACTIVE" && !line.financialAccount.archivedAt && line.financialAccount.reportingGroup.lifecycle === "ACTIVE" && !line.financialAccount.reportingGroup.archivedAt && line.amountMinor > 0)
        .map(line => ({ id: line.id, name: line.financialAccount.name, amountMinor: line.amountMinor })),
    };
}
