"use client";
import { financeWorkspaceHref } from "@/lib/finance/navigation/finance-hub-route";
import forecastStyles from "./forecastAccounts.module.css";
import { usePlanningLineSaves } from "./usePlanningLineSaves";
import { AccountChart } from "@/components/admin/finance/AccountChart";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  useId,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { SceSegmentedControl } from "@/components/admin/shared/SceSegmentedControl";
import SceToolbarSelect from "@/components/ui/SceToolbarSelect";
import { SceFormField } from "@/components/sce/forms/SceFormField";
import { cn } from "@/lib/cn";
import { SCE_DIALOG_ACTIONS_ROW_CLASS } from "@/lib/design-system/sce-action-dialog-micro-ux";
import {
  budgetDraftInputFromMinor,
  formatFinanceManagementPlanningMinor,
  formatFinanceManagementPlanningSignedWholeMajorNumber,
  formatFinanceManagementPlanningWholeMajorNumber,
  normalizeBudgetAmountInput,
  parseBudgetInputToMinor,
} from "@/lib/finance/budget/budget-amount-presentation";
import { computeForecastBudgetComparisonMetrics } from "@/lib/finance/forecast/forecast-budget-comparison";
import {
  buildForecastDraftAmounts,
  forecastTotalsFromDraft,
  mergeForecastDraftAmount,
  type ForecastDraftAmounts,
} from "@/lib/finance/forecast/forecast-draft-editing";
import type { ForecastWorkspaceSnapshot } from "@/lib/finance/forecast/forecast-presentation";
import type { ProjectionWorkspaceViewModel } from "@/lib/finance/projection/projection-workspace-presentation";
import {
  FinanceProjectionWorkspaceSection,
} from "@/components/admin/finance/FinanceProjectionWorkspaceSection";
import { FinanceForecastRollingUxSections } from "@/components/admin/finance/FinanceForecastRollingUxSections";
import { FinanceWorkspaceDisclosure } from "@/components/admin/finance/FinanceWorkspaceDisclosure";
import type { ForecastWorkspaceRollingUxData } from "@/lib/finance/services/finance-forecast-query-service";
import { financeVarianceComparisonSemanticTextClass } from "@/lib/finance/presentation/finance-variance-favorability-presentation";
import { financeResultSemanticTextClass } from "@/lib/finance/presentation/finance-result-presentation";
import {
  createForecastAction,
  saveForecastLineAction,
} from "@/app/(admin)/dashboard/finance/forecast/actions";
import {
  deriveBudgetWorkspacePersistencePhase,
  type BudgetWorkspacePersistencePhase,
} from "@/lib/finance/budget/budget-workspace-persistence";
import {
  FINANCE_BUDGET_PERSISTENCE_INDICATOR_CLASS,
  FINANCE_CONTEXT_STRIP_CLASS,
  FINANCE_CURRENCY_CONTEXT_CLASS,
  FINANCE_EMPTY_DRAFT_SURFACE_CLASS,
  FINANCE_FORECAST_MONEY_CELL_INPUT_CLASS,
  FINANCE_FORECAST_MONEY_CELL_READ_ONLY_CLASS,
  FINANCE_FORECAST_TABLES_STACK_CLASS,
  FINANCE_FORECAST_WORKSPACE_STACK_CLASS,
  FINANCE_FUNCTIONAL_SURFACE_CLASS,
  FINANCE_SECTION_SURFACE_CLASS,
  FINANCE_SUMMARY_LABEL_CLASS,
  FINANCE_SUMMARY_STRIP_GRID_CLASS,
  FINANCE_SUMMARY_STRIP_RESULT_VALUE_CLASS,
  FINANCE_SUMMARY_STRIP_SURFACE_CLASS,
  FINANCE_SUMMARY_STRIP_VALUE_CLASS,
  FINANCE_TABLE_HEAD_ROW_CLASS,
  FINANCE_TABLE_ROW_CLASS,
  FINANCE_WORKSPACE_STACK_CLASS,
} from "@/lib/finance/finance-workspace-surfaces";
import {
  FINANCE_VARIANCE_COMPARISON_ACCOUNT_CELL_CLASS,
  FINANCE_VARIANCE_COMPARISON_HEAD_ACCOUNT_CLASS,
  FINANCE_VARIANCE_COMPARISON_HEAD_NUMERIC_CLASS,
  FINANCE_VARIANCE_COMPARISON_NUMERIC_CELL_CLASS,
  FINANCE_VARIANCE_COMPARISON_TABLE_CLASS,
  FinanceVarianceComparisonColGroup,
} from "@/lib/finance/presentation/finance-variance-comparison-table-layout";

type FinanceYearOption = { id: string; name: string };

type FinanceForecastWorkspacePanelProps = {
  inline?: boolean;
  years: FinanceYearOption[];
  snapshot: ForecastWorkspaceSnapshot | null;
  rollingUx: ForecastWorkspaceRollingUxData | null;
  projection: ProjectionWorkspaceViewModel | null;
  baseCurrency: string | null;
  hasAccounts: boolean;
  canMutate: boolean;
  canGenerateProjection: boolean;
  selectedYearId: string | null;
  formattingLocale: string;
  creation: { canInitializeFromBaseline: boolean };
};

export function FinanceForecastWorkspacePanel({
  inline=false,
  years,
  snapshot,
  rollingUx: comparisonSnapshot,
  projection,
  baseCurrency,
  hasAccounts,
  canMutate,
  canGenerateProjection,
  selectedYearId,
  formattingLocale,
  creation,
}: FinanceForecastWorkspacePanelProps) {
  const t = useTranslations("Finance.forecast");
  const tVariance = useTranslations("Finance.actuals");
  const router = useRouter();
  const [workspacePending, startWorkspaceTransition] = useTransition();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [creationMode, setCreationMode] = useState<"EMPTY" | "FROM_BASELINE">(() =>
    creation.canInitializeFromBaseline ? "FROM_BASELINE" : "EMPTY",
  );
  const [persistencePhase, setPersistencePhase] =
    useState<BudgetWorkspacePersistencePhase>("hidden");
  const yearSelectId = useId();
  const currencyContextId = useId();
  const workspaceCurrency = snapshot?.currency ?? baseCurrency;
  const readOnly = !canMutate;

  const incomeRows = useMemo(
    () => snapshot?.rows.filter((row) => row.semantic === "INCOME") ?? [],
    [snapshot?.rows],
  );
  const expenseRows = useMemo(
    () => snapshot?.rows.filter((row) => row.semantic === "EXPENSE") ?? [],
    [snapshot?.rows],
  );

  const selectedYearName =
    years.find((y) => y.id === selectedYearId)?.name ?? snapshot?.financeYearName ?? "";

  function onYearChange(yearId: string) {
    if (!yearId) return;
    router.push(financeWorkspaceHref("forecast",new URLSearchParams({yearId}),inline));
  }

  function runCreateForecast() {
    if (!selectedYearId) return;
    startWorkspaceTransition(async () => {
      const result = await createForecastAction({
        financeYearId: selectedYearId,
        mode: creationMode,
      });
      if (!result.ok) {
        setFeedback(result.error);
        return;
      }
      setFeedback(null);
      setCreateDialogOpen(false);
      router.refresh();
    });
  }

  const creationModeOptions = useMemo(() => {
    const options: Array<{ value: "EMPTY" | "FROM_BASELINE"; label: string }> = [
      { value: "EMPTY", label: t("createModeEmpty") },
    ];
    if (creation.canInitializeFromBaseline) {
      options.push({ value: "FROM_BASELINE", label: t("createModeFromBaseline") });
    }
    return options;
  }, [creation.canInitializeFromBaseline, t]);

  const [local, setLocal] = useState<{ version: string; amounts: ForecastDraftAmounts } | null>(null);
  const amounts = useMemo(() => {
    if (!snapshot) return {};
    return local && local.version === snapshot.versionId ? local.amounts : buildForecastDraftAmounts(snapshot.rows);
  }, [local, snapshot]);

  if (years.length === 0) {
    return (
      <div className={FINANCE_WORKSPACE_STACK_CLASS}>
        <section className={FINANCE_FUNCTIONAL_SURFACE_CLASS}>
          <h2 className="text-base font-semibold">{t("noYearTitle")}</h2>
          <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">{t("noYearBody")}</p>
        </section>
      </div>
    );
  }

  if (!hasAccounts) {
    return (
      <div className={FINANCE_WORKSPACE_STACK_CLASS}>
        <section className={FINANCE_FUNCTIONAL_SURFACE_CLASS}>
          <h2 className="text-base font-semibold">{t("noAccountsTitle")}</h2>
          <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">{t("noAccountsBody")}</p>
          <Link
            href="/dashboard/finance/structure"
            className="mt-4 inline-flex h-8 items-center rounded-md border border-[var(--sce-color-border-standard)] px-3 text-sm font-medium hover:bg-[var(--surface-2)]"
          >
            {t("openStructure")}
          </Link>
        </section>
      </div>
    );
  }

  const yearSelected = Boolean(selectedYearId);
  const hasForecast = Boolean(snapshot?.versionId);
  const changed = snapshot && local?.version === snapshot.versionId &&
    snapshot.rows.some(row => amounts[row.accountId] !== row.amountMinor);
  // Comparisons and formalisation must refer to the same saved revision as the visible figures.
  const needsRefresh = changed || persistencePhase === "unsaved" ||
    persistencePhase === "saving" || persistencePhase === "error";
  const rollingUx = needsRefresh ? null : comparisonSnapshot;
  const displayTotals = snapshot
    ? forecastTotalsFromDraft(snapshot.rows, amounts)
    : null;

  function openCreateDialog() {
    setCreationMode(creation.canInitializeFromBaseline ? "FROM_BASELINE" : "EMPTY");
    setCreateDialogOpen(true);
  }

  return (
    <div className={FINANCE_FORECAST_WORKSPACE_STACK_CLASS}>
      <div className={FINANCE_CONTEXT_STRIP_CLASS}>
        <SceFormField label={t("yearLabel")} htmlFor={yearSelectId}>
          <SceToolbarSelect
            id={yearSelectId}
            wrapperClassName="min-w-[9rem]"
            className="lg:w-full"
            value={selectedYearId ?? ""}
            onChange={(e) => onYearChange(e.target.value)}
          >
            <option value="" disabled>
              {t("yearPlaceholder")}
            </option>
            {years.map((year) => (
              <option key={year.id} value={year.id}>
                {year.name}
              </option>
            ))}
          </SceToolbarSelect>
        </SceFormField>

        {yearSelected && workspaceCurrency ? (
          <SceFormField label={t("currencyLabel")} htmlFor={currencyContextId}>
            <p id={currencyContextId} className={FINANCE_CURRENCY_CONTEXT_CLASS}>
              {workspaceCurrency}
            </p>
          </SceFormField>
        ) : null}

        {hasForecast && persistencePhase !== "hidden" ? (
          <div className="ms-auto flex max-w-md flex-col items-end gap-0.5 text-end">
            <ForecastPersistenceIndicator phase={persistencePhase} t={t} />
          </div>
        ) : persistencePhase !== "hidden" ? (
          <div className="ms-auto text-end">
            <ForecastPersistenceIndicator phase={persistencePhase} t={t} />
          </div>
        ) : null}
      </div>

      {!canMutate && yearSelected ? (
        <p className="text-sm text-[var(--muted)]">{t("viewOnlyHint")}</p>
      ) : null}

      {successMessage ? (
        <p className="text-sm text-[var(--muted)]" role="status">
          {successMessage}
        </p>
      ) : null}

      {feedback ? (
        <p className="text-sm text-[var(--destructive)]" role="alert">
          {feedback}
        </p>
      ) : null}

      {yearSelected && !hasForecast && canMutate ? (
        <section className={cn(FINANCE_EMPTY_DRAFT_SURFACE_CLASS, "py-4")}>
          <h2 className="text-sm font-semibold">{t("currentForecastSectionTitle")}</h2>
          <p className="mt-1 text-sm font-medium">{t("emptyTitle", { year: selectedYearName })}</p>
          <p className="mt-1.5 max-w-2xl text-sm text-[var(--muted)]">{t("emptyBody")}</p>
          <Button className="mt-3 h-8 px-3 text-sm" onClick={openCreateDialog}>
            {t("createAction")}
          </Button>
        </section>
      ) : null}

      {yearSelected && hasForecast && snapshot && displayTotals ? (
        <>
          {!rollingUx ? (
            <ForecastSummarySection
              totals={displayTotals}
              currency={workspaceCurrency}
              formattingLocale={formattingLocale}
              labels={{
                income: t("totalIncome"),
                expense: t("totalExpense"),
                result: t("plannedResult"),
              }}
            />
          ) : null}
          {/* Keep active inputs above the changing comparison and chart content. */}
          <ForecastEditableSection
            key={snapshot.versionId}
            draftAmounts={amounts}
            onDraftChange={setLocal}
            snapshot={snapshot}
            projection={projection}
            incomeRows={incomeRows}
            expenseRows={expenseRows}
            readOnly={readOnly}
            formattingLocale={formattingLocale}
            workspaceCurrency={workspaceCurrency}
            yearName={selectedYearName}
            onPersistencePhaseChange={setPersistencePhase}
            t={t}
            tVariance={tVariance}
          />

          {rollingUx ? (
            <FinanceForecastRollingUxSections
              snapshot={snapshot}
              rollingUx={rollingUx}
              currency={workspaceCurrency}
              formattingLocale={formattingLocale}
              canFormalize={canMutate}
              currentTotals={displayTotals}
              onFormalizeSuccess={(message) => {
                setSuccessMessage(message);
                setFeedback(null);
              }}
              onFormalizeError={(message) => setFeedback(message)}
            />
          ) : null}


          {comparisonSnapshot && needsRefresh ? (
            <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
              <span>{t("refreshComparisonsHint")}</span>
              <Button variant="secondary" disabled={workspacePending || persistencePhase !== "saved"}
                onClick={() => startWorkspaceTransition(() => router.refresh())}>
                {t("refreshComparisons")}
              </Button>
            </div>
          ) : null}

          <AccountChart
            kind="forecast"
            scope={snapshot.financeYearName}
            currency={workspaceCurrency}
            locale={formattingLocale}
            reference={t("budgetColumn")}
            rows={snapshot.rows
              .filter(row => row.semantic === "INCOME" || row.semantic === "EXPENSE")
              .map(row => ({
                id: row.accountId,
                name: row.accountName,
                context: row.reportingGroupName,
                income: row.semantic === "INCOME",
                value: amounts[row.accountId] === undefined ? row.amountMinor : amounts[row.accountId]!,
                reference: row.approvedBudgetMinor,
              }))}
          />
        </>
      ) : null}

      {yearSelected && projection ? (
        <details className="rounded-xl border border-[var(--border)] p-4"><summary className="cursor-pointer font-semibold">{formattingLocale.startsWith("de")?"Automatische Prognose":"Automatic forecast"}</summary><FinanceProjectionWorkspaceSection
          projection={projection}
          currency={workspaceCurrency}
          formattingLocale={formattingLocale}
          canGenerate={canGenerateProjection}
        /></details>
      ) : null}

      <Dialog
        open={createDialogOpen}
        onClose={() => setCreateDialogOpen(false)}
        title={t("createDialogTitle")}
        description={t("createDialogBody", { year: selectedYearName })}
        footer={
          <div className={SCE_DIALOG_ACTIONS_ROW_CLASS}>
            <Button variant="secondary" onClick={() => setCreateDialogOpen(false)}>
              {t("cancel")}
            </Button>
            <Button disabled={workspacePending} onClick={runCreateForecast}>
              {t("createConfirm")}
            </Button>
          </div>
        }
      >
        <div className="space-y-3">
          <SceFormField label={t("createModeLabel")}>
            <SceSegmentedControl
              aria-label={t("createModeLabel")}
              value={creationMode}
              onChange={setCreationMode}
              options={creationModeOptions}
              disabled={workspacePending}
            />
          </SceFormField>
          <p className="text-sm text-[var(--muted)]">
            {creationMode === "EMPTY"
              ? t("createModeEmptyDescription")
              : t("createModeFromBaselineDescription")}
          </p>
          {!creation.canInitializeFromBaseline ? (
            <p className="text-xs text-[var(--muted)]">{t("baselineUnavailableHint")}</p>
          ) : null}
        </div>
      </Dialog>
    </div>
  );
}

function ForecastPersistenceIndicator(props: {
  phase: Exclude<BudgetWorkspacePersistencePhase, "hidden">;
  t: ReturnType<typeof useTranslations<"Finance.forecast">>;
}) {
  const isError = props.phase === "error";
  return (
    <p
      className={cn(
        FINANCE_BUDGET_PERSISTENCE_INDICATOR_CLASS,
        isError && "text-[var(--destructive)]",
      )}
      data-finance-forecast-persistence={props.phase}
      role={isError ? "alert" : "status"}
      aria-live={isError ? "assertive" : "polite"}
    >
      {props.phase === "saving"
        ? props.t("persistenceSaving")
        : props.phase === "unsaved"
          ? props.t("persistenceUnsaved")
          : props.phase === "error"
            ? props.t("persistenceError")
            : props.t("persistenceSaved")}
    </p>
  );
}

function ForecastSummarySection(props: {
  totals: ReturnType<typeof forecastTotalsFromDraft>;
  currency: string | null;
  formattingLocale: string;
  labels: { income: string; expense: string; result: string };
}) {
  const resultClass = financeResultSemanticTextClass(props.totals.resultMinor);
  return (
    <section className={FINANCE_SUMMARY_STRIP_SURFACE_CLASS} data-finance-surface="forecast-summary">
      <dl className={FINANCE_SUMMARY_STRIP_GRID_CLASS}>
        <div className="sm:px-4 sm:first:ps-0">
          <dt className={FINANCE_SUMMARY_LABEL_CLASS}>{props.labels.income}</dt>
          <dd className={FINANCE_SUMMARY_STRIP_VALUE_CLASS}>
            {formatFinanceManagementPlanningMinor(
              props.totals.totalIncomeMinor,
              props.currency,
              props.formattingLocale,
            )}
          </dd>
        </div>
        <div className="sm:px-4">
          <dt className={FINANCE_SUMMARY_LABEL_CLASS}>{props.labels.expense}</dt>
          <dd className={FINANCE_SUMMARY_STRIP_VALUE_CLASS}>
            {formatFinanceManagementPlanningMinor(
              props.totals.totalExpenseMinor,
              props.currency,
              props.formattingLocale,
            )}
          </dd>
        </div>
        <div className="sm:px-4 sm:last:pe-0">
          <dt className={FINANCE_SUMMARY_LABEL_CLASS}>{props.labels.result}</dt>
          <dd
            className={cn(FINANCE_SUMMARY_STRIP_RESULT_VALUE_CLASS, resultClass)}
            data-finance-forecast-summary="result"
          >
            {formatFinanceManagementPlanningMinor(
              props.totals.resultMinor,
              props.currency,
              props.formattingLocale,
            )}
          </dd>
        </div>
      </dl>
    </section>
  );
}

function ForecastEditableSection(props: {
  draftAmounts: ForecastDraftAmounts;
  onDraftChange: (draft: {version: string; amounts: ForecastDraftAmounts}) => void;
  snapshot: ForecastWorkspaceSnapshot;
  projection: ProjectionWorkspaceViewModel | null;
  incomeRows: ForecastWorkspaceSnapshot["rows"];
  expenseRows: ForecastWorkspaceSnapshot["rows"];
  readOnly: boolean;
  formattingLocale: string;
  workspaceCurrency: string | null;
  yearName: string;
  onPersistencePhaseChange: (phase: BudgetWorkspacePersistencePhase) => void;
  t: ReturnType<typeof useTranslations<"Finance.forecast">>;
  tVariance: ReturnType<typeof useTranslations<"Finance.actuals">>;
}) {
  const { edit, save, lineErrors, dirtyAccountCount, inFlightSaveCount } = usePlanningLineSaves();
  const { draftAmounts, onDraftChange, onPersistencePhaseChange, readOnly, t } = props;
  const versionId = props.snapshot.versionId;
  const phase = deriveBudgetWorkspacePersistencePhase({
    editable: !readOnly,
    dirtyAccountCount,
    inFlightSaveCount,
    failedLineSaveCount: Object.keys(lineErrors).length,
  });
  useEffect(() => { onPersistencePhaseChange(phase); }, [phase, onPersistencePhaseChange]);
  useEffect(() => () => onPersistencePhaseChange("hidden"), [onPersistencePhaseChange]);

  const persistLine = useCallback((accountId: string, amountMinor: number | null, expectedMinor?:number) => {
    if (!versionId || readOnly) return;
    save(accountId, () => saveForecastLineAction({
      forecastVersionId: versionId, financialAccountId: accountId, amountMinor, expectedMinor,
    }), t("persistenceError"));
  }, [versionId, readOnly, save, t]);

  const updateLocalDraftAmount = useCallback((accountId: string, amountMinor: number | null) => {
    if (!versionId || readOnly) return;
    edit(accountId);
    onDraftChange({version: versionId, amounts: mergeForecastDraftAmount(draftAmounts, accountId, amountMinor)});
  }, [versionId, readOnly, edit, draftAmounts, onDraftChange]);

  const accountCount = props.incomeRows.length + props.expenseRows.length;

  return (
    <div className={FINANCE_FORECAST_TABLES_STACK_CLASS} data-finance-forecast-editable>
      <FinanceWorkspaceDisclosure
        variant="row"
        preserveDraft
        className={FINANCE_SECTION_SURFACE_CLASS}
        title={props.t("forecastAccounts")}
        summary={props.t("clarity.accountsSummary", { count: accountCount })}
        expandLabel={props.t("clarity.accountsShowAll")}
        collapseLabel={props.t("clarity.accountsHide")}
        data-finance-disclosure="forecast-accounts"
      >
        <div className={FINANCE_FORECAST_TABLES_STACK_CLASS}>
          <ForecastAccountTable
            title={props.t("incomeSectionWithYear", { year: props.yearName })}
            rows={props.incomeRows}
            projection={props.projection}
            draftAmounts={draftAmounts}
            readOnly={props.readOnly}
            formattingLocale={props.formattingLocale}
            workspaceCurrency={props.workspaceCurrency}
            showComparison={Boolean(props.snapshot.approvedBaselineTotals)}
            onLocalDraftChange={updateLocalDraftAmount}
            onPersist={persistLine}
            t={props.t}
            tVariance={props.tVariance}
            lineErrors={lineErrors}
          />

          <ForecastAccountTable
            title={props.t("expenseSectionWithYear", { year: props.yearName })}
            rows={props.expenseRows}
            projection={props.projection}
            draftAmounts={draftAmounts}
            readOnly={props.readOnly}
            formattingLocale={props.formattingLocale}
            workspaceCurrency={props.workspaceCurrency}
            showComparison={Boolean(props.snapshot.approvedBaselineTotals)}
            onLocalDraftChange={updateLocalDraftAmount}
            onPersist={persistLine}
            t={props.t}
            tVariance={props.tVariance}
            lineErrors={lineErrors}
          />
        </div>
      </FinanceWorkspaceDisclosure>
    </div>
  );
}

function ForecastAccountTable(props: {
  title: string;
  rows: ForecastWorkspaceSnapshot["rows"];
  projection: ProjectionWorkspaceViewModel | null;
  draftAmounts: ForecastDraftAmounts;
  readOnly: boolean;
  formattingLocale: string;
  workspaceCurrency: string | null;
  showComparison: boolean;
  onLocalDraftChange: (accountId: string, amountMinor: number | null) => void;
  onPersist: (accountId: string, amountMinor: number | null, expectedMinor?:number) => void;
  t: ReturnType<typeof useTranslations<"Finance.forecast">>;
  tVariance: ReturnType<typeof useTranslations<"Finance.actuals">>;
  lineErrors: Record<string, string>;
}) {
  const tableClass = props.showComparison
    ? FINANCE_VARIANCE_COMPARISON_TABLE_CLASS
    : "w-full min-w-0 table-fixed text-sm";

  return (
    <section className={cn(FINANCE_SECTION_SURFACE_CLASS, forecastStyles.accounts)} data-finance-surface="forecast-section">
      <h3 className="border-b border-[var(--sce-surface-border-subtle)] px-4 py-2 text-xs font-semibold uppercase tracking-wide text-[var(--muted)]">
        {props.title}
      </h3>
      <div className="min-w-0 overflow-x-auto">
        <table
          className={cn(tableClass, props.showComparison && forecastStyles.compare)}
          data-finance-variance-comparison-table={props.showComparison ? "forecast" : undefined}
        >
          {props.showComparison ? <FinanceVarianceComparisonColGroup mode="FULL_YEAR" /> : null}
          <thead>
            <tr className={FINANCE_TABLE_HEAD_ROW_CLASS}>
              <th className={FINANCE_VARIANCE_COMPARISON_HEAD_ACCOUNT_CLASS}>
                {props.t("accountColumn")}
              </th>
              {props.showComparison ? (
                <>
                  <th className={FINANCE_VARIANCE_COMPARISON_HEAD_NUMERIC_CLASS}>
                    {props.t("budgetColumn")}
                  </th>
                  <th className={FINANCE_VARIANCE_COMPARISON_HEAD_NUMERIC_CLASS}>
                    {props.t("forecastColumn")}
                  </th>
                  <th className={FINANCE_VARIANCE_COMPARISON_HEAD_NUMERIC_CLASS}>
                    {props.t("deltaColumn")}
                  </th>
                  <th className={FINANCE_VARIANCE_COMPARISON_HEAD_NUMERIC_CLASS}>
                    {props.t("ratingColumn")}
                  </th>
                </>
              ) : (
                <th className={FINANCE_VARIANCE_COMPARISON_HEAD_NUMERIC_CLASS}>
                  {props.t("forecastColumn")}
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {props.rows.map((row) => {
              const amountMinor = Object.prototype.hasOwnProperty.call(
                props.draftAmounts,
                row.accountId,
              )
                ? props.draftAmounts[row.accountId]!
                : row.amountMinor;
              const comparison = computeForecastBudgetComparisonMetrics({
                canonicalSemantic: row.semantic as "INCOME" | "EXPENSE",
                approvedBudgetMinor: row.approvedBudgetMinor,
                forecastMinor: amountMinor,
              });
              const hasComparison =
                props.showComparison &&
                comparison.rawForecastDeltaMinor !== null &&
                comparison.favorability !== null;
              const favorability = comparison.favorability;
              const rowReadOnly = props.readOnly || row.lifecycle === "ARCHIVED";

              return (
                <tr
                  key={row.accountId}
                  className={cn(
                    FINANCE_TABLE_ROW_CLASS,
                    row.lifecycle === "ARCHIVED" && "opacity-75",
                  )}
                >
                  <td className={FINANCE_VARIANCE_COMPARISON_ACCOUNT_CELL_CLASS}>
                    <span className="font-medium">{row.accountName}</span>
                    {row.lifecycle === "ARCHIVED" ? (
                      <span className="ms-2 text-xs text-[var(--muted)]">
                        {props.t("archivedAccount")}
                      </span>
                    ) : null}
                  </td>
                  {props.showComparison ? (
                    <>
                      <td data-label={props.t("budgetColumn")} className={FINANCE_VARIANCE_COMPARISON_NUMERIC_CELL_CLASS}>
                        {row.approvedBudgetMinor === null
                          ? "—"
                          : formatFinanceManagementPlanningWholeMajorNumber(
                              row.approvedBudgetMinor,
                              props.workspaceCurrency,
                              props.formattingLocale,
                            )}
                      </td>
                      <td data-label={props.t("forecastColumn")} className={cn(FINANCE_VARIANCE_COMPARISON_NUMERIC_CELL_CLASS, "align-middle")}>
                        <ForecastAmountCell
                          accountId={row.accountId}
                          amountMinor={amountMinor}
                          readOnly={rowReadOnly}
                          formattingLocale={props.formattingLocale}
                          workspaceCurrency={props.workspaceCurrency}
                          error={props.lineErrors[row.accountId]}
                          onLocalDraftChange={props.onLocalDraftChange}
                          onPersist={props.onPersist}
                          label={props.t("forecastAmountLabel", { account: row.accountName })}
                        />
                      </td>
                      <td
                        data-label={props.t("deltaColumn")}
                        className={cn(
                          FINANCE_VARIANCE_COMPARISON_NUMERIC_CELL_CLASS,
                          financeVarianceComparisonSemanticTextClass({
                            favorability,
                            hasComparison,
                          }),
                        )}
                      >
                        {hasComparison
                          ? formatFinanceManagementPlanningSignedWholeMajorNumber(
                              comparison.rawForecastDeltaMinor!,
                              props.workspaceCurrency,
                              props.formattingLocale,
                            )
                          : "—"}
                      </td>
                      <td
                        className={cn(
                          FINANCE_VARIANCE_COMPARISON_NUMERIC_CELL_CLASS,
                          "text-xs",
                          financeVarianceComparisonSemanticTextClass({
                            favorability,
                            hasComparison,
                          }),
                        )}
                      >
                        {hasComparison && favorability
                          ? props.tVariance(
                              favorability === "FAVORABLE"
                                ? "favorabilityFavorable"
                                : favorability === "UNFAVORABLE"
                                  ? "favorabilityUnfavorable"
                                  : "favorabilityOnPlan",
                            )
                          : "—"}
                      </td>
                    </>
                  ) : (
                    <td data-label={props.t("forecastColumn")} className={cn(FINANCE_VARIANCE_COMPARISON_NUMERIC_CELL_CLASS, "align-middle")}>
                      <ForecastAmountCell
                        accountId={row.accountId}
                        amountMinor={amountMinor}
                        readOnly={rowReadOnly}
                        formattingLocale={props.formattingLocale}
                        workspaceCurrency={props.workspaceCurrency}
                        error={props.lineErrors[row.accountId]}
                        onLocalDraftChange={props.onLocalDraftChange}
                        onPersist={props.onPersist}
                        label={props.t("forecastAmountLabel", { account: row.accountName })}
                      />
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ForecastAmountCell(props: {
  accountId: string;
  amountMinor: number | null;
  readOnly: boolean;
  formattingLocale: string;
  workspaceCurrency: string | null;
  label: string;
  error?: string;
  onLocalDraftChange: (accountId: string, amountMinor: number | null) => void;
  onPersist: (accountId: string, amountMinor: number | null, expectedMinor?:number) => void;
}) {
  const inputId = useId();
  const edited = useRef(false);
  const original=useRef(props.amountMinor);
  const lang=props.formattingLocale.slice(0,2);
  const [add,change,remove]=({de:["Hinzufügen","Bearbeiten","Betrag löschen"],fr:["Ajouter","Modifier","Supprimer le montant"],it:["Aggiungi","Modifica","Elimina importo"],en:["Add","Edit","Remove amount"]} as Record<string,string[]>)[lang]??["Add","Edit","Remove amount"];
  const [focused, setFocused] = useState(false);
  const [editValue, setEditValue] = useState(() => budgetDraftInputFromMinor(props.amountMinor));

  const [invalid, setInvalid] = useState(false);
  const hint = useTranslations("Finance.budget");
  const errorText = invalid ? hint("invalidWholeAmount") : props.error;
  const displayValue = focused || invalid
    ? editValue
    : props.amountMinor !== null
      ? formatFinanceManagementPlanningWholeMajorNumber(
          props.amountMinor,
          props.workspaceCurrency,
          props.formattingLocale,
        )
      : "";

  if (props.readOnly) {
    return (
      <span className={FINANCE_FORECAST_MONEY_CELL_READ_ONLY_CLASS}>
        {props.amountMinor !== null
          ? formatFinanceManagementPlanningWholeMajorNumber(
              props.amountMinor,
              props.workspaceCurrency,
              props.formattingLocale,
            )
          : "—"}
      </span>
    );
  }

  return (
    <div className="ms-auto flex max-w-[9rem] flex-col items-end gap-0.5">
      <input
        id={inputId}
        placeholder={add} title={props.amountMinor==null?add:change}
        type="text"
        inputMode="numeric"
        aria-label={props.label}
        aria-invalid={errorText ? true : undefined}
        aria-describedby={errorText ? inputId + "-error" : undefined}
        className={FINANCE_FORECAST_MONEY_CELL_INPUT_CLASS}
        value={displayValue}
        onFocus={() => {
          original.current=props.amountMinor;setFocused(true);
          if (!invalid) setEditValue(budgetDraftInputFromMinor(props.amountMinor));
        }}
        onChange={(e) => {
          edited.current = true;
          const next = normalizeBudgetAmountInput(e.target.value);
          if(!e.target.value.trim()){setEditValue("");setInvalid(false);return}
          const minor = parseBudgetInputToMinor(next);
          setEditValue(minor === null ? e.target.value : next);
          setInvalid(minor === null);
          
        }}
        onBlur={() => {
          setFocused(false);
          if (!edited.current && !errorText) return;
          edited.current = false;
          if (editValue.trim() === "") {
            const prior=original.current;
            if(prior!=null&&window.confirm(remove+" · "+props.label+"?")){
              props.onLocalDraftChange(props.accountId,null);
              props.onPersist(props.accountId,null,prior);
            }else{
              setEditValue(budgetDraftInputFromMinor(prior));
              
            }
            return;
          }
          const minor = parseBudgetInputToMinor(editValue);
          if (minor === null) return;
          props.onLocalDraftChange(props.accountId, minor);
          props.onPersist(props.accountId, minor);
        }}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.currentTarget.blur();
          }
        }}
      />
        {props.amountMinor!=null&&!focused&&!invalid&&<button type="button" className="text-xs font-medium text-[var(--text-2)] hover:underline" aria-label={remove+" · "+props.label} onClick={()=>{
          if(!window.confirm(remove+" · "+props.label+"?"))return;
          setEditValue("");setInvalid(false);edited.current=false;
          props.onLocalDraftChange(props.accountId,null);
          props.onPersist(props.accountId,null,props.amountMinor??undefined);
        }}>{remove}</button>}
      {errorText ? (
        <span role="alert" id={inputId + "-error"} className="text-xs text-[var(--destructive)]">{errorText}</span>
      ) : null}
    </div>
  );
}
