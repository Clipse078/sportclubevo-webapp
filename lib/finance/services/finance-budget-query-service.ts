import type { PrismaClient } from "@prisma/client";
import {
  canManageDraftBudget,
  type FinanceAuthContext,
} from "@/lib/finance/finance-authorization";
import {
  buildBudgetPlanningRows,
  buildBudgetVersionHistory,
  budgetTotalsFromRows,
  type BudgetWorkspaceSnapshot,
} from "@/lib/finance/budget/budget-presentation";
import { evaluateBudgetApprovalReadiness } from "@/lib/finance/budget/budget-approval-readiness";
import { resolveCurrentGovernanceBaselineVersion } from "@/lib/finance/budget/current-governance-baseline";
import { resolveBudgetSelectedYearId } from "@/lib/finance/budget/resolve-budget-selected-year";
import {
  listFinanceYearsForBudget,
  type loadBudgetForYear,
} from "@/lib/finance/services/finance-budget-service";
import {
  loadAnnualBudgetCreationContext,
  type AnnualBudgetCreationContext,
} from "@/lib/finance/services/finance-annual-budget-service";

type Db = Pick<PrismaClient, "financialAccount" | "financeYear" | "financeConfiguration"> &
  Parameters<typeof loadBudgetForYear>[0];

export async function loadBudgetWorkspaceSnapshot(
  db: Db,
  ctx: FinanceAuthContext,
  financeYearId: string | null,
  setup?: { tenantId: string; currentFinanceYearId: string | null; baseCurrency: string | null } | null,
): Promise<{
  years: Awaited<ReturnType<typeof listFinanceYearsForBudget>>;
  snapshot: BudgetWorkspaceSnapshot | null;
  hasAccounts: boolean;
  selectedYearId: string | null;
  baseCurrency: string | null;
  annualCreation: AnnualBudgetCreationContext | null;
}> {
  // Year and configuration resolve the tenant-owned budget identity without
  // waiting for the separate account projection. Fetch version data while
  // account labels are loading, then assemble the same authorised snapshot.
  const yearContext = Promise.all([
    listFinanceYearsForBudget(db, ctx),
    setup?.tenantId === ctx.tenantId ? setup : db.financeConfiguration.findUnique({
      where: { tenantId: ctx.tenantId },
      select: { currentFinanceYearId: true, baseCurrency: true },
    }),
  ]).then(([years, financeConfig]) => {
    const selectedYearId = resolveBudgetSelectedYearId({
      requestedYearId: financeYearId,
      years,
      currentFinanceYearId: financeConfig?.currentFinanceYearId ?? null,
    });
    return {years, financeConfig, selectedYearId, year: years.find(y => y.id === selectedYearId) ?? null};
  });
  const accountsRead = db.financialAccount.findMany({
    where: { tenantId: ctx.tenantId },
    select: { id: true, name: true, lifecycle: true, canonicalSemantic: true, reportingGroup: { select: { name: true } } },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
  });
  // The selected year has been resolved from this tenant's authorised year list.
  const budgetRead = yearContext.then(({year}) => year ? db.financeBudget.findUnique({
    where: { tenantId_financeYearId: { tenantId: ctx.tenantId, financeYearId: year.id } },
    select: {
      id: true, currentBaselineVersionId: true,
      versions: {
        orderBy: { versionNumber: "desc" },
        select: {
          id: true, status: true, versionNumber: true, baseCurrency: true,
          approvedAt: true, createdAt: true,
          approvedBy: { select: { firstName: true, lastName: true } },
          lines: { select: { id: true, financialAccountId: true, amountMinor: true } },
        },
      },
    },
  }) : null);
  const [{years, financeConfig, selectedYearId, year}, accounts, budget] =
    await Promise.all([yearContext, accountsRead, budgetRead]);
  const baseCurrency = financeConfig?.baseCurrency ?? null;
  const hasAccounts = accounts.some(
    (a) => a.canonicalSemantic === "INCOME" || a.canonicalSemantic === "EXPENSE",
  );
  if (!selectedYearId || !year) {
    return {
      years,
      snapshot: null,
      hasAccounts,
      selectedYearId: null,
      baseCurrency,
      annualCreation: null,
    };
  }
  const accountById = new Map(accounts.map(a => [a.id, a]));
  function lineAccount(id: string) {
    const account = accountById.get(id);
    if (!account) throw new Error("FINANCE_BUDGET_ACCOUNT_NOT_FOUND");
    return account;
  }
  const draftVersion = budget?.versions.find((v) => v.status === "DRAFT") ?? null;
  const currentBaselineVersion =
    budget && budget.versions.length > 0
      ? resolveCurrentGovernanceBaselineVersion({
          currentBaselineVersionId: budget.currentBaselineVersionId ?? null,
          versions: budget.versions,
        })
      : null;
  const approvedVersion = currentBaselineVersion;
  const workingVersion = draftVersion ?? approvedVersion ?? null;

  const rows = buildBudgetPlanningRows({
    accounts,
    lines: workingVersion?.lines ?? [],
  });

  const approvedRows = approvedVersion
    ? buildBudgetPlanningRows({
        accounts,
        lines: approvedVersion.lines,
      })
    : null;

  const workspaceStatus: BudgetWorkspaceSnapshot["status"] = !workingVersion
    ? "NONE"
    : draftVersion && approvedVersion
      ? "WORKING_REVISION"
      : workingVersion.status === "APPROVED"
        ? "APPROVED"
        : "DRAFT";

  const approvalMode: BudgetWorkspaceSnapshot["approvalMode"] =
    draftVersion && approvedVersion
      ? "REBASELINE"
      : draftVersion && !approvedVersion
        ? "FIRST_APPROVAL"
        : null;

  const approvalReadiness =
    draftVersion && approvalMode
      ? evaluateBudgetApprovalReadiness({
          mode: approvalMode,
          versionStatus: "DRAFT",
          baseCurrency,
          lines: draftVersion.lines.map((line) => ({
            amountMinor: line.amountMinor,
            financialAccountId: line.financialAccountId,
            financialAccount: lineAccount(line.financialAccountId),
          })),
          currentBaselineExists: Boolean(approvedVersion),
        })
      : null;

  const snapshot: BudgetWorkspaceSnapshot = {
    financeYearId: selectedYearId,
    financeYearName: year.name,
    budgetId: budget?.id ?? null,
    versionId: workingVersion?.id ?? null,
    versionNumber: workingVersion?.versionNumber ?? null,
    status: workspaceStatus,
    approvedAt: approvedVersion?.approvedAt ?? null,
    approvedByLabel: approvedVersion?.approvedBy
      ? `${approvedVersion.approvedBy.firstName} ${approvedVersion.approvedBy.lastName}`.trim()
      : null,
    currency: approvedVersion?.baseCurrency ?? baseCurrency,
    rows,
    totals: budgetTotalsFromRows(rows),
    approvedBaseline: approvedVersion
      ? {
          versionId: approvedVersion.id,
          versionNumber: approvedVersion.versionNumber,
          approvedAt: approvedVersion.approvedAt,
          approvedByLabel: approvedVersion.approvedBy
            ? `${approvedVersion.approvedBy.firstName} ${approvedVersion.approvedBy.lastName}`.trim()
            : null,
          currency: approvedVersion.baseCurrency ?? baseCurrency,
          totals: budgetTotalsFromRows(approvedRows ?? []),
        }
      : null,
    versionHistory: budget
      ? buildBudgetVersionHistory({
          versions: budget.versions.map((v) => ({
            id: v.id,
            versionNumber: v.versionNumber,
            status: v.status,
            approvedAt: v.approvedAt,
            approvedBy: v.approvedBy,
            createdAt: v.createdAt,
          })),
          governanceBaselineVersionId: approvedVersion?.id ?? null,
        })
      : [],
    approvalReadiness,
    approvalMode,
  };

  const annualCreation =
    !budget && canManageDraftBudget(ctx)
      ? await loadAnnualBudgetCreationContext(db, ctx, selectedYearId)
      : null;

  return { years, snapshot, hasAccounts, selectedYearId, baseCurrency, annualCreation };
}
