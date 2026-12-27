import { computeBudgetPlanningTotals } from "../budget/budget-planning-totals";
import {buildTrends, comparableYear, priorDate} from "../reporting/overview-trends";
import type { PrismaClient } from "@prisma/client";
import { resolveBudgetSelectedYearId } from "@/lib/finance/budget/resolve-budget-selected-year";
import {
  canViewFinanceActualMeasures,
  canViewFinanceBudgetMeasures,
  canViewFinanceForecastMeasures,
  hasFinancePermission,
  type FinanceAuthContext,
} from "@/lib/finance/finance-authorization";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { resolveActualMeasure } from "@/lib/finance/reporting/actual-measure-provider";
import { resolveApprovedBudgetMeasure } from "@/lib/finance/reporting/approved-budget-measure-provider";
import { buildFinanceManagementOverviewReadModel } from "@/lib/finance/reporting/build-finance-management-overview-read-model";
import {
  buildFinanceManagementPnlReadModel,
  emptyFinanceManagementPnlReadModel,
} from "@/lib/finance/reporting/build-finance-management-pnl-read-model";
import { buildFinanceVarianceAnalysisReadModel } from "@/lib/finance/reporting/build-finance-variance-analysis-read-model";
import {
  buildFinanceManagementReportingDetailReadModel,
  type FinanceActualEntryDetailRow,
} from "@/lib/finance/reporting/build-finance-management-reporting-detail-read-model";
import type { FinanceManagementReportingDetailReadModel } from "@/lib/finance/reporting/finance-management-reporting-detail-read-model";
import type { FinanceManagementPnlReadModel } from "@/lib/finance/reporting/finance-management-pnl-read-model";
import type { FinanceManagementOverviewReadModel } from "@/lib/finance/reporting/finance-management-overview-read-model";
import type { FinanceVarianceAnalysisReadModel } from "@/lib/finance/reporting/finance-variance-analysis-read-model";
import { resolveCurrentForecastMeasure } from "@/lib/finance/reporting/current-forecast-measure-provider";
import type { FinanceReportingComparisonGrain } from "@/lib/finance/reporting/reporting-comparison-model";
import { FinanceDomainError } from "@/lib/finance/errors";
import { assertSameTenant } from "@/lib/finance/tenant-scope";

type Db = Pick<
  PrismaClient,
  | "financeYear"
  | "financeConfiguration"
  | "financeBudget"
  | "financeActualEntry"
  | "financeForecast"
  | "financialReportingGroup"
  | "financialAccount"
>;

export type LoadFinanceManagementReportingInput = {
  financeYearId: string | null;
  includeTrends?: boolean;
  includeDraftTotals?: boolean;
  trendDay?: string;
  actualGrain?: "ANNUAL_FULL_YEAR" | "YTD";
  actualYtdCutoffDate?: Date | null;
};

export type LoadFinanceManagementReportingDetailInput = LoadFinanceManagementReportingInput & {
  accountId: string | null;
  groupId: string | null;
  timingNavEnabled: boolean;
};

type ReportingStructureContext = {
  financeYearId: string;
  financeYearName: string;
  baseCurrency: string;
  groups: Awaited<ReturnType<Db["financialReportingGroup"]["findMany"]>>;
  accounts: Awaited<ReturnType<Db["financialAccount"]["findMany"]>>;
  year: {id:string;startDate:Date;endDate:Date};
  previousId?: string;
  hasStructure: boolean;
};

async function loadReportingStructureContext(
  db: Db,
  ctx: FinanceAuthContext,
  financeYearId: string | null,
): Promise<
  | { ok: false; partial: Pick<FinanceManagementOverviewReadModel, "availability" | "baseCurrency"> }
  | { ok: true; context: ReportingStructureContext }
> {
  const [config, years, groups, accounts] = await Promise.all([
    db.financeConfiguration.findUnique({
      where: { tenantId: ctx.tenantId },
      select: { baseCurrency: true, currentFinanceYearId: true },
    }),
    db.financeYear.findMany({
      where: { tenantId: ctx.tenantId },
      orderBy: { startDate: "desc" },
    }),
    db.financialReportingGroup.findMany({
      where: { tenantId: ctx.tenantId },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
    db.financialAccount.findMany({
      where: { tenantId: ctx.tenantId },
      orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    }),
  ]);

  const baseCurrency = config?.baseCurrency?.trim().toUpperCase() ?? null;
  if (!baseCurrency) {
    return { ok: false, partial: { availability: "NO_BASE_CURRENCY", baseCurrency: null } };
  }

  const selectedYearId = resolveBudgetSelectedYearId({
    requestedYearId: financeYearId,
    years,
    currentFinanceYearId: config?.currentFinanceYearId ?? null,
  });

  if (!selectedYearId) {
    return { ok: false, partial: { availability: "NO_FINANCE_YEAR", baseCurrency } };
  }

  const year = years.find((y) => y.id === selectedYearId)!;
  assertSameTenant(year.tenantId, ctx.tenantId, "Financial year");

  const hasStructure =
    groups.length > 0 ||
    accounts.some((a) => a.canonicalSemantic === "INCOME" || a.canonicalSemantic === "EXPENSE");

  return {
    ok: true,
    context: {
      financeYearId: selectedYearId,
      financeYearName: year.name,
      baseCurrency,
      groups,
      accounts,
      year,
      previousId: years.length > 1 ? comparableYear(year, years)?.id : undefined,
      hasStructure,
    },
  };
}

async function loadCanonicalMeasures(
  db: Db,
  ctx: FinanceAuthContext,
  financeYearId: string,
  input: LoadFinanceManagementReportingInput,
) {
  const sourceVisibility = {
    approvedBudget: canViewFinanceBudgetMeasures(ctx),
    actual: canViewFinanceActualMeasures(ctx),
    currentForecast: canViewFinanceForecastMeasures(ctx),
  };

  const [budget, forecast, actualEntries] = await Promise.all([
    sourceVisibility.approvedBudget
      ? db.financeBudget.findUnique({
          where: {
            tenantId_financeYearId: { tenantId: ctx.tenantId, financeYearId },
          },
          select: {
            currentBaselineVersionId: true,
            versions: { select: {
              id: true, status: true, approvedAt: true, baseCurrency: true,
              lines: { select: { financialAccountId: true, amountMinor: true } },
            } },
          },
        })
      : Promise.resolve(null),
    sourceVisibility.currentForecast
      ? db.financeForecast.findUnique({
          where: {
            tenantId_financeYearId: { tenantId: ctx.tenantId, financeYearId },
          },
          select: {
            id: true,
            currentVersionId: true,
            currentVersion: {
              select: {
                id: true,
                forecastId: true,
                status: true,
                actualsThroughDate: true,
                lines: { select: { financialAccountId: true, amountMinor: true } },
              },
            },
          },
        })
      : Promise.resolve(null),
    sourceVisibility.actual
      ? db.financeActualEntry.findMany({
          where: { tenantId: ctx.tenantId, financeYearId },
          select: {
            financialAccountId: true,
            amountMinor: true,
            effectiveDate: true,
          },
        })
      : Promise.resolve([]),
  ]);

  const approvedMeasure = budget
    ? resolveApprovedBudgetMeasure({
        currentBaselineVersionId: budget.currentBaselineVersionId ?? null,
        versions: budget.versions,
      })
    : null;

  // A version pointer alone does not establish ownership. Guard both amounts and cutoff.
  const currentForecastVersion =
    forecast?.currentVersion &&
    forecast.currentVersion.id === forecast.currentVersionId &&
    forecast.currentVersion.forecastId === forecast.id
      ? forecast.currentVersion
      : null;
  const forecastMeasure =
    forecast && currentForecastVersion
      ? resolveCurrentForecastMeasure({
          forecastId: forecast.id,
          currentVersionId: forecast.currentVersionId,
          versions: [currentForecastVersion],
        })
      : null;
  const forecastActualsThroughDate = currentForecastVersion?.actualsThroughDate ?? null;

  let actualGrain = input.actualGrain ?? (forecastActualsThroughDate ? "YTD" : "ANNUAL_FULL_YEAR");
  let actualYtdCutoff = input.actualYtdCutoffDate ?? forecastActualsThroughDate;
  if (actualGrain === "YTD" && !actualYtdCutoff) {
    actualGrain = "ANNUAL_FULL_YEAR";
    actualYtdCutoff = null;
  }

  const actualMeasure = sourceVisibility.actual
    ? resolveActualMeasure({
        entries: actualEntries,
        grain: actualGrain,
        ytdCutoffDate: actualYtdCutoff,
      })
    : null;

  return {
    // Keep drafts outside all approved comparisons, reports and trend data.
    firstDraft: input.includeDraftTotals && budget && !approvedMeasure &&
      !budget.currentBaselineVersionId && budget.versions.length === 1 &&
      budget.versions[0]?.status === "DRAFT" ? budget.versions[0] : null,
    actualEntries,
    sourceVisibility,
    approvedMeasure,
    forecastMeasure,
    actualMeasure,
  };
}

function emptyOverview(
  ctx: FinanceAuthContext,
  partial: Partial<FinanceManagementOverviewReadModel>,
): FinanceManagementOverviewReadModel {
  return {
    tenantId: ctx.tenantId,
    financeYearId: partial.financeYearId ?? "",
    financeYearName: partial.financeYearName ?? "",
    mode: "LIVE",
    baseCurrency: partial.baseCurrency ?? null,
    availability: partial.availability ?? "NO_FINANCE_YEAR",
    actualCutoffDate: null,
    approvedBudget: {
      availability: "NOT_VISIBLE",
      summary: null,
      approvedBudgetVersionId: null,
    },
    actual: { availability: "NOT_VISIBLE", summary: null, grain: null },
    currentForecast: {
      availability: "NOT_VISIBLE",
      summary: null,
      currentForecastVersionId: null,
    },
    forecastVsBudgetVariance: {
      availability: "BOTH_MISSING",
      baselineMinor: null,
      comparisonMinor: null,
      rawDeltaMinor: null,
      variancePercent: null,
      favorability: null,
      absoluteVarianceMagnitudeMinor: null,
    },
    actualVsBudgetVariance: {
      availability: "BOTH_MISSING",
      baselineMinor: null,
      comparisonMinor: null,
      rawDeltaMinor: null,
      variancePercent: null,
      favorability: null,
      absoluteVarianceMagnitudeMinor: null,
    },
    topFavourableDrivers: [],
    topUnfavourableDrivers: [],
    attention: {
      hasUnfavourableManagementResultVariance: false,
      hasMissingApprovedBudget: true,
      hasMissingCurrentForecast: true,
    },
  };
}

export async function loadFinanceManagementOverviewReadModel(
  db: Db,
  ctx: FinanceAuthContext,
  input: LoadFinanceManagementReportingInput,
): Promise<FinanceManagementOverviewReadModel> {
  requireFinanceReportingAccess(ctx);

  const structure = await loadReportingStructureContext(db, ctx, input.financeYearId);
  if (!structure.ok) {
    return emptyOverview(ctx, structure.partial);
  }

  const { context } = structure;
  if (!context.hasStructure) {
    return emptyOverview(ctx, {
      financeYearId: context.financeYearId,
      financeYearName: context.financeYearName,
      baseCurrency: context.baseCurrency,
      availability: "NO_STRUCTURE",
    });
  }

  const measures = await loadCanonicalMeasures(db, ctx, context.financeYearId, input);

  const overview=buildFinanceManagementOverviewReadModel({
    tenantId: ctx.tenantId,
    financeYearId: context.financeYearId,
    financeYearName: context.financeYearName,
    baseCurrency: context.baseCurrency,
    structureAvailability: "AVAILABLE",
    actualCutoffDate: measures.actualMeasure?.cutoffDate ?? null,
    groups: context.groups,
    accounts: context.accounts,
    approvedMeasure: measures.approvedMeasure,
    actualMeasure: measures.actualMeasure,
    forecastMeasure: measures.forecastMeasure,
    sourceVisibility: measures.sourceVisibility,
  });
  const draft = measures.firstDraft;
  if (draft?.lines.length && overview.approvedBudget.availability === "NO_APPROVED_BUDGET" &&
      (!draft.baseCurrency || draft.baseCurrency === context.baseCurrency)) {
    const accounts = new Map(context.accounts.map(account => [account.id, account]));
    const lines = draft.lines.flatMap(line => {
      const financialAccount = accounts.get(line.financialAccountId);
      return financialAccount && financialAccount.tenantId === ctx.tenantId &&
        (financialAccount.canonicalSemantic === "INCOME" || financialAccount.canonicalSemantic === "EXPENSE")
        ? [{ amountMinor: line.amountMinor, financialAccount }] : [];
    });
    // Suppress an incomplete summary if an account cannot be resolved in this tenant.
    if (lines.length === draft.lines.length) overview.draftTotals = computeBudgetPlanningTotals(lines);
  }
  if(input.includeTrends && measures.sourceVisibility.actual && overview.actual.availability==="AVAILABLE"){
    // Forecast snapshots stay frozen. The independent actuals series follows the tenant's calendar.
    const today=input.trendDay ? new Date(input.trendDay+"T00:00:00Z") : null;
    const through=today && today>=context.year.startDate
      ? (today<context.year.endDate ? today : context.year.endDate)
      : overview.actualCutoffDate;
    const previous=context.previousId ? await db.financeActualEntry.findMany({
      where:{tenantId:ctx.tenantId,financeYearId:context.previousId,effectiveDate:{lte:priorDate(through??context.year.endDate)}},
      select:{financialAccountId:true,amountMinor:true,effectiveDate:true}
    }):[]
    overview.trends=buildTrends({year:context.year,cutoff:through,accounts:context.accounts,groups:context.groups,entries:measures.actualEntries,previous,budget:overview.approvedBudget.availability==="AVAILABLE"?measures.approvedMeasure?.valuesByAccountId??null:null})
    overview.trends.throughDay=through?.toISOString().slice(0,10);
  }
  return overview;
}

export async function loadFinanceManagementPnlWorkspace(
  db: Db,
  ctx: FinanceAuthContext,
  input: LoadFinanceManagementReportingInput,
  includeActivity = true,
): Promise<{model:FinanceManagementPnlReadModel; activity:ReturnType<typeof buildPeriodActivityFromEntries>}> {
  requireFinanceReportingAccess(ctx);

  const structure = await loadReportingStructureContext(db, ctx, input.financeYearId);
  if (!structure.ok) {
    return {activity:null,model:emptyFinanceManagementPnlReadModel({
      tenantId: ctx.tenantId,
      financeYearId: "",
      financeYearName: "",
      baseCurrency: structure.partial.baseCurrency,
      availability:
        structure.partial.availability === "NO_BASE_CURRENCY"
          ? "NO_BASE_CURRENCY"
          : "NO_FINANCE_YEAR",
    })};
  }

  const { context } = structure;
  if (!context.hasStructure) {
    return {activity:null,model:emptyFinanceManagementPnlReadModel({
      tenantId: ctx.tenantId,
      financeYearId: context.financeYearId,
      financeYearName: context.financeYearName,
      baseCurrency: context.baseCurrency,
      availability: "NO_STRUCTURE",
    })};
  }

  const measures = await loadCanonicalMeasures(db, ctx, context.financeYearId, input);

  const model = buildFinanceManagementPnlReadModel({
    tenantId: ctx.tenantId,
    financeYearId: context.financeYearId,
    financeYearName: context.financeYearName,
    baseCurrency: context.baseCurrency,
    structureAvailability: "AVAILABLE",
    actualCutoffDate: measures.actualMeasure?.cutoffDate ?? null,
    groups: context.groups,
    accounts: context.accounts,
    approvedMeasure: measures.approvedMeasure,
    actualMeasure: measures.actualMeasure,
    forecastMeasure: measures.forecastMeasure,
    sourceVisibility: measures.sourceVisibility,
  });
  // Reuse the authorized annual entries and exact selected year rather than
  // issuing a second copy of the structure and actuals queries.
  const activity = includeActivity && measures.sourceVisibility.actual
    ? buildPeriodActivityFromEntries(context,measures.actualEntries)
    : null;
  return {model,activity};
}

export async function loadFinanceManagementPnlReadModel(
  db: Db,
  ctx: FinanceAuthContext,
  input: LoadFinanceManagementReportingInput,
): Promise<FinanceManagementPnlReadModel> {
  return (await loadFinanceManagementPnlWorkspace(db,ctx,input,false)).model;
}

export async function loadFinanceVarianceAnalysisReadModel(
  db: Db,
  ctx: FinanceAuthContext,
  input: LoadFinanceManagementReportingInput & {
    comparison: FinanceVarianceAnalysisReadModel["comparison"];
    grain?: FinanceReportingComparisonGrain;
  },
): Promise<FinanceVarianceAnalysisReadModel> {
  requireFinanceReportingAccess(ctx);

  const structure = await loadReportingStructureContext(db, ctx, input.financeYearId);
  if (!structure.ok) {
    return {
      tenantId: ctx.tenantId,
      financeYearId: "",
      financeYearName: "",
      mode: "LIVE",
      comparison: input.comparison,
      grain: input.grain ?? "ANNUAL_FULL_YEAR",
      baseCurrency: structure.partial.baseCurrency,
      availability: structure.partial.availability === "NO_BASE_CURRENCY"
        ? "NO_BASE_CURRENCY"
        : "NO_FINANCE_YEAR",
      actualCutoffDate: null,
      approvedBudgetVersionId: null,
      currentForecastVersionId: null,
      baselineSummary: null,
      comparisonSummary: null,
      managementResultComparison: {
        availability: "BOTH_MISSING",
        baselineMinor: null,
        comparisonMinor: null,
        rawDeltaMinor: null,
        variancePercent: null,
        favorability: null,
        absoluteVarianceMagnitudeMinor: null,
      },
      tree: [],
      topFavourableDrivers: [],
      topUnfavourableDrivers: [],
      sourceVisibility: {
        approvedBudget: canViewFinanceBudgetMeasures(ctx),
        actual: canViewFinanceActualMeasures(ctx),
        currentForecast: canViewFinanceForecastMeasures(ctx),
      },
    };
  }

  const { context } = structure;
  const measures = await loadCanonicalMeasures(db, ctx, context.financeYearId, input);

  const model = buildFinanceVarianceAnalysisReadModel({
    tenantId: ctx.tenantId,
    financeYearId: context.financeYearId,
    financeYearName: context.financeYearName,
    baseCurrency: context.baseCurrency,
    comparison: input.comparison,
    grain: input.grain ?? "ANNUAL_FULL_YEAR",
    actualCutoffDate: measures.actualMeasure?.cutoffDate ?? null,
    groups: context.groups,
    accounts: context.accounts,
    approvedMeasure: measures.approvedMeasure,
    actualMeasure: measures.actualMeasure,
    forecastMeasure: measures.forecastMeasure,
    sourceVisibility: measures.sourceVisibility,
  });

  if (!context.hasStructure) {
    return { ...model, availability: "NO_STRUCTURE", tree: [] };
  }

  return model;
}

export async function loadFinanceManagementReportingDetailReadModel(
  db: Db,
  ctx: FinanceAuthContext,
  input: LoadFinanceManagementReportingDetailInput,
): Promise<FinanceManagementReportingDetailReadModel> {
  requireFinanceReportingAccess(ctx);

  if (input.accountId && input.groupId) {
    return buildFinanceManagementReportingDetailReadModel({
      ctx,
      tenantId: ctx.tenantId,
      financeYearId: "",
      financeYearName: "",
      baseCurrency: null,
      structureAvailability: "NO_STRUCTURE",
      groups: [],
      accounts: [],
      approvedMeasure: null,
      actualMeasure: null,
      forecastMeasure: null,
      sourceVisibility: {
        approvedBudget: canViewFinanceBudgetMeasures(ctx),
        actual: canViewFinanceActualMeasures(ctx),
        currentForecast: canViewFinanceForecastMeasures(ctx),
      },
      actualCutoffDate: null,
      accountId: null,
      groupId: null,
      actualEntryRows: [],
      timingNavEnabled: input.timingNavEnabled,
    });
  }

  const structure = await loadReportingStructureContext(db, ctx, input.financeYearId);
  if (!structure.ok) {
    return buildFinanceManagementReportingDetailReadModel({
      ctx,
      tenantId: ctx.tenantId,
      financeYearId: "",
      financeYearName: "",
      baseCurrency: structure.partial.baseCurrency,
      structureAvailability: "NO_STRUCTURE",
      groups: [],
      accounts: [],
      approvedMeasure: null,
      actualMeasure: null,
      forecastMeasure: null,
      sourceVisibility: {
        approvedBudget: canViewFinanceBudgetMeasures(ctx),
        actual: canViewFinanceActualMeasures(ctx),
        currentForecast: canViewFinanceForecastMeasures(ctx),
      },
      actualCutoffDate: null,
      accountId: input.accountId,
      groupId: input.groupId,
      actualEntryRows: [],
      timingNavEnabled: input.timingNavEnabled,
    });
  }

  const { context } = structure;

  if (input.accountId) {
    const account = context.accounts.find((a) => a.id === input.accountId);
    if (!account) {
      return buildFinanceManagementReportingDetailReadModel({
        ctx,
        tenantId: ctx.tenantId,
        financeYearId: context.financeYearId,
        financeYearName: context.financeYearName,
        baseCurrency: context.baseCurrency,
        structureAvailability: "AVAILABLE",
        groups: context.groups,
        accounts: context.accounts,
        approvedMeasure: null,
        actualMeasure: null,
        forecastMeasure: null,
        sourceVisibility: {
          approvedBudget: canViewFinanceBudgetMeasures(ctx),
          actual: canViewFinanceActualMeasures(ctx),
          currentForecast: canViewFinanceForecastMeasures(ctx),
        },
        actualCutoffDate: null,
        accountId: input.accountId,
        groupId: null,
        actualEntryRows: [],
        timingNavEnabled: input.timingNavEnabled,
      });
    }
    assertSameTenant(account.tenantId, ctx.tenantId, "Financial account");
  }

  if (input.groupId) {
    const group = context.groups.find((g) => g.id === input.groupId);
    if (!group) {
      return buildFinanceManagementReportingDetailReadModel({
        ctx,
        tenantId: ctx.tenantId,
        financeYearId: context.financeYearId,
        financeYearName: context.financeYearName,
        baseCurrency: context.baseCurrency,
        structureAvailability: "AVAILABLE",
        groups: context.groups,
        accounts: context.accounts,
        approvedMeasure: null,
        actualMeasure: null,
        forecastMeasure: null,
        sourceVisibility: {
          approvedBudget: canViewFinanceBudgetMeasures(ctx),
          actual: canViewFinanceActualMeasures(ctx),
          currentForecast: canViewFinanceForecastMeasures(ctx),
        },
        actualCutoffDate: null,
        accountId: null,
        groupId: input.groupId,
        actualEntryRows: [],
        timingNavEnabled: input.timingNavEnabled,
      });
    }
    assertSameTenant(group.tenantId, ctx.tenantId, "Reporting group");
  }

  const measures = await loadCanonicalMeasures(db, ctx, context.financeYearId, input);

  let actualEntryRows: FinanceActualEntryDetailRow[] = [];
  if (input.accountId && canViewFinanceActualMeasures(ctx)) {
    actualEntryRows = await db.financeActualEntry.findMany({
      where: {
        tenantId: ctx.tenantId,
        financeYearId: context.financeYearId,
        financialAccountId: input.accountId,
      },
      select: {
        id: true,
        effectiveDate: true,
        amountMinor: true,
        currency: true,
        description: true,
      },
      orderBy: [{ effectiveDate: "asc" }, { id: "asc" }],
    });
  }

  if (!context.hasStructure) {
    return buildFinanceManagementReportingDetailReadModel({
      ctx,
      tenantId: ctx.tenantId,
      financeYearId: context.financeYearId,
      financeYearName: context.financeYearName,
      baseCurrency: context.baseCurrency,
      structureAvailability: "NO_STRUCTURE",
      groups: context.groups,
      accounts: context.accounts,
      approvedMeasure: measures.approvedMeasure,
      actualMeasure: measures.actualMeasure,
      forecastMeasure: measures.forecastMeasure,
      sourceVisibility: measures.sourceVisibility,
      actualCutoffDate: measures.actualMeasure?.cutoffDate ?? null,
      accountId: input.accountId,
      groupId: input.groupId,
      actualEntryRows,
      timingNavEnabled: input.timingNavEnabled,
    });
  }

  return buildFinanceManagementReportingDetailReadModel({
    ctx,
    tenantId: ctx.tenantId,
    financeYearId: context.financeYearId,
    financeYearName: context.financeYearName,
    baseCurrency: context.baseCurrency,
    structureAvailability: "AVAILABLE",
    groups: context.groups,
    accounts: context.accounts,
    approvedMeasure: measures.approvedMeasure,
    actualMeasure: measures.actualMeasure,
    forecastMeasure: measures.forecastMeasure,
    sourceVisibility: measures.sourceVisibility,
    actualCutoffDate: measures.actualMeasure?.cutoffDate ?? null,
    accountId: input.accountId,
    groupId: input.groupId,
    actualEntryRows,
    timingNavEnabled: input.timingNavEnabled,
  });
}

/** FIN-05B query-shape guard — bounded loads per request (no per-row queries). */
export const FINANCE_MANAGEMENT_REPORTING_QUERY_SHAPE = {
  structureLoads: 4,
  measureLoads: 3,
  perAccountQueryLoopForbidden: true,
} as const;

/** FIN-05E — detail load reuses PnL composition; actual evidence is one bounded query per open. */
export const FINANCE_MANAGEMENT_REPORTING_DETAIL_QUERY_SHAPE = {
  reusesManagementReportingMeasureLoads: true,
  lazyActualEvidenceQuery: 1,
  perEvidenceRowQueryForbidden: true,
} as const;

function requireFinanceReportingAccess(ctx: FinanceAuthContext): void {
  if (
    !hasFinancePermission(ctx, PERMISSIONS.FINANCE_VIEW) &&
    !canViewFinanceBudgetMeasures(ctx) &&
    !canViewFinanceActualMeasures(ctx) &&
    !canViewFinanceForecastMeasures(ctx)
  ) {
    throw new FinanceDomainError(
      "FINANCE_FORBIDDEN",
      "Insufficient permission to view finance reporting.",
      403,
    );
  }
}

// Only aggregate authorised actuals. Annual baselines and published reports are independent.
export async function loadPeriodActivity(db:Db,ctx:FinanceAuthContext,yearId:string|null) {
  if(!canViewFinanceActualMeasures(ctx)) return null;
  const structure=await loadReportingStructureContext(db,ctx,yearId);
  if(!structure.ok || !structure.context.hasStructure) return null;
  const entries=await db.financeActualEntry.findMany({
    where:{tenantId:ctx.tenantId,financeYearId:structure.context.financeYearId},
    select:{financialAccountId:true,amountMinor:true,effectiveDate:true},
  });
  return buildPeriodActivityFromEntries(structure.context,entries);
}

function buildPeriodActivityFromEntries(
  {year,financeYearId,financeYearName,baseCurrency,accounts,groups}:ReportingStructureContext,
  entries:Parameters<typeof buildTrends>[0]["entries"],
) {
  const data=buildTrends({year,accounts,groups,entries,previous:[],budget:null,cutoff:null});
  if(!data.series.length) return null;
  return {id:financeYearId,year:financeYearName,currency:baseCurrency,data};
}
