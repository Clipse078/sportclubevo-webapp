"use client";
import { financeWorkspaceHref } from "@/lib/finance/navigation/finance-hub-route";
import { usePlanningLineSaves } from "./usePlanningLineSaves";
import { DepartmentPlan } from "./DepartmentPlan";
import { SeasonFundingPreview, warmSeasonFundingEditor } from "./SeasonFundingPreview";
import { CrossYearSeasonFundingPreview, warmCrossYearFundingEditor } from "./CrossYearSeasonFundingPreview";
import { BudgetFundingJumpLinks } from "./BudgetFundingJumpLinks";


import {
  lazy,
  Suspense,
  memo,
  useCallback,
  useEffect,
  useMemo,
  useState,
  useTransition,
  useId,
  useRef,
} from "react";
import { useRouter } from "next/navigation";
import Link from "@/components/sce/navigation/IntentLink";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/Button";
import { SceSegmentedControl } from "@/components/admin/shared/SceSegmentedControl";
import SceToolbarSelect from "@/components/ui/SceToolbarSelect";
import { SceFormField } from "@/components/sce/forms/SceFormField";
import { cn } from "@/lib/cn";
import { SCE_DIALOG_ACTIONS_ROW_CLASS } from "@/lib/design-system/sce-action-dialog-micro-ux";
import type { BudgetWorkspaceSnapshot } from "@/lib/finance/budget/budget-presentation";
import {
  budgetDraftInputFromMinor,
  formatBudgetPlanningMinor,
  formatFinanceManagementPlanningMinor,
  formatBudgetPlanningWholeMajorNumber,
  normalizeBudgetAmountInput,
  parseBudgetInputToMinor,
} from "@/lib/finance/budget/budget-amount-presentation";
import {
  budgetTotalsFromDraft,
  mergeBudgetDraftAmount,
  type BudgetDraftAmounts,
} from "@/lib/finance/budget/budget-draft-editing";
import {
  countFailedBudgetLineSaves,
  deriveBudgetWorkspacePersistencePhase,
  type BudgetWorkspacePersistencePhase,
} from "@/lib/finance/budget/budget-workspace-persistence";
import type { BudgetReadinessIssueCode } from "@/lib/finance/budget/budget-approval-readiness";
import {
  approveBudgetAction,
  createAnnualBudgetAction,
  saveBudgetLineAction, readPlan, savePlan, readSeasonFundingPlanningContext, reviewSeasonFundingAction, readFundingAttributionAction, assignFundingAttributionAction,
  readCrossYearFundingOptions, readCrossYearFundingContexts, evaluateCrossYearFundingScenario,
  startWorkingRevisionAction,
  type CreateAnnualBudgetActionResult,
} from "@/app/(admin)/dashboard/finance/budget/actions";
import type { AnnualBudgetCreationContext } from "@/lib/finance/services/finance-annual-budget-service";
import { financeResultSemanticTextClass } from "@/lib/finance/presentation/finance-result-presentation";
import {
  FINANCE_BUDGET_AMOUNT_INPUT_CLASS,
  FINANCE_BUDGET_PERSISTENCE_INDICATOR_CLASS,
  FINANCE_CONTEXT_STRIP_CLASS,
  FINANCE_CURRENCY_CONTEXT_CLASS,
  FINANCE_EMPTY_DRAFT_SURFACE_CLASS,
  FINANCE_FUNCTIONAL_SURFACE_CLASS,
  FINANCE_SECTION_HEADER_CLASS,
  FINANCE_SECTION_SURFACE_CLASS,
  FINANCE_SUMMARY_GRID_CLASS,
  FINANCE_SUMMARY_LABEL_CLASS,
  FINANCE_SUMMARY_RESULT_VALUE_CLASS,
  FINANCE_SUMMARY_SURFACE_CLASS,
  FINANCE_SUMMARY_VALUE_CLASS,
  FINANCE_TABLE_HEAD_ROW_CLASS,
  FINANCE_TABLE_ROW_CLASS,
  FINANCE_WORKSPACE_STACK_CLASS,
} from "@/lib/finance/finance-workspace-surfaces";

const Dialog = lazy(() => import("@/components/ui/Dialog").then(module => ({ default: module.Dialog })));
const AccountChart = lazy(() => import("@/components/admin/finance/AccountChart").then(module => ({ default: module.AccountChart })));

type FinanceYearOption = { id: string; name: string };

type FinanceBudgetWorkspacePanelProps = {
  inline?: boolean;
  years: FinanceYearOption[];
  snapshot: BudgetWorkspaceSnapshot | null;
  baseCurrency: string | null;
  hasAccounts: boolean;
  canMutate: boolean;
  canApprove: boolean;
  selectedYearId: string | null;
  formattingLocale: string;
  annualCreation: AnnualBudgetCreationContext | null;
};

export function FinanceBudgetWorkspacePanel({
  inline=false,
  years,
  snapshot,
  baseCurrency,
  hasAccounts,
  canMutate,
  canApprove,
  selectedYearId,
  formattingLocale,
  annualCreation,
}: FinanceBudgetWorkspacePanelProps) {
  const t = useTranslations("Finance.budget");
  const router = useRouter();
  const [workspacePending, startWorkspaceTransition] = useTransition();
  const [feedback, setFeedback] = useState<string | null>(null);
  const [createSuccess, setCreateSuccess] = useState<string | null>(null);
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [creationMode, setCreationMode] = useState<"EMPTY" | "COPY_FROM_PRIOR">("EMPTY");
  const [copySourceYearId, setCopySourceYearId] = useState<string>("");
  const [persistencePhase, setPersistencePhase] =
    useState<BudgetWorkspacePersistencePhase>("hidden");
  const yearSelectId = useId();
  const currencyContextId = useId();
  const workspaceCurrency = snapshot?.currency ?? baseCurrency;

  const isApprovedOnly = snapshot?.status === "APPROVED";
  const isWorkingRevision = snapshot?.status === "WORKING_REVISION";
  const isDraft = snapshot?.status === "DRAFT";
  const readOnly = !canMutate || isApprovedOnly;

  const incomeRows = useMemo(
    () => snapshot?.rows.filter((row) => row.semantic === "INCOME") ?? [],
    [snapshot?.rows],
  );
  const expenseRows = useMemo(
    () => snapshot?.rows.filter((row) => row.semantic === "EXPENSE") ?? [],
    [snapshot?.rows],
  );

  function onYearChange(yearId: string) {
    if (!yearId) return;
    setCreateSuccess(null);
    router.push(financeWorkspaceHref("budget",new URLSearchParams({yearId}),inline));
  }

  const copySources = annualCreation?.eligibleCopySources ?? [];
  const canChoosePriorCopy = copySources.length > 0;
  const selectedYearName =
    years.find((y) => y.id === selectedYearId)?.name ?? snapshot?.financeYearName ?? "";

  function openCreateBudgetDialog() {
    setCreateSuccess(null);
    setCreationMode("EMPTY");
    setCopySourceYearId(
      annualCreation?.defaultCopySourceFinanceYearId ??
        annualCreation?.eligibleCopySources[0]?.financeYearId ??
        "",
    );
    setCreateDialogOpen(true);
  }

  function runWorkspaceAction(fn: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    startWorkspaceTransition(async () => {
      const result = await fn();
      if (result.ok) {
        setFeedback(null);
        router.refresh();
      } else {
        setFeedback(result.error);
      }
    });
  }

  function runCreateAnnualBudget() {
    if (!selectedYearId) return;
    startWorkspaceTransition(async () => {
      const result: CreateAnnualBudgetActionResult = await createAnnualBudgetAction({
        targetFinanceYearId: selectedYearId,
        mode: creationMode,
        sourceFinanceYearId:
          creationMode === "COPY_FROM_PRIOR" ? copySourceYearId || undefined : undefined,
      });
      if (!result.ok) {
        setFeedback(result.error);
        return;
      }
      setFeedback(null);
      setCreateDialogOpen(false);
      if (result.summary.mode === "EMPTY") {
        setCreateSuccess(t("createSuccessEmpty", { year: selectedYearName }));
      } else {
        const income = formatBudgetPlanningMinor(
          result.summary.totalIncomeMinor,
          workspaceCurrency,
          formattingLocale,
        );
        const expense = formatBudgetPlanningMinor(
          result.summary.totalExpenseMinor,
          workspaceCurrency,
          formattingLocale,
        );
        const base = t("createSuccessCopy", {
          year: selectedYearName,
          count: result.summary.copiedLineCount,
          income,
          expense,
        });
        const excluded =
          result.summary.excludedArchivedLineCount > 0
            ? t("createSuccessCopyExcluded", {
                count: result.summary.excludedArchivedLineCount,
              })
            : "";
        setCreateSuccess(excluded ? `${base} ${excluded}` : base);
      }
      router.refresh();
    });
  }

  const creationModeOptions = useMemo(() => {
    const options: Array<{ value: "EMPTY" | "COPY_FROM_PRIOR"; label: string }> = [
      { value: "EMPTY", label: t("createModeEmpty") },
    ];
    if (canChoosePriorCopy) {
      options.push({ value: "COPY_FROM_PRIOR", label: t("createModeCopy") });
    }
    return options;
  }, [canChoosePriorCopy, t]);

  if (years.length === 0) {
    return (
      <div className={FINANCE_WORKSPACE_STACK_CLASS}>
      <section className={FINANCE_FUNCTIONAL_SURFACE_CLASS} data-finance-surface="prerequisite">
        <h2 className="text-base font-semibold">{t("noYearTitle")}</h2>
        <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">{t("noYearBody")}</p>
        <div className="mt-4">
          <Link
            href="/dashboard/finance/settings"
            className="inline-flex h-8 items-center rounded-md border border-[var(--sce-color-border-standard)] px-3 text-sm font-medium hover:bg-[var(--surface-2)]"
          >
            {t("openSetup")}
          </Link>
        </div>
      </section>
      </div>
    );
  }

  if (!hasAccounts) {
    return (
      <div className={FINANCE_WORKSPACE_STACK_CLASS}>
      <section className={FINANCE_FUNCTIONAL_SURFACE_CLASS} data-finance-surface="prerequisite">
        <h2 className="text-base font-semibold">{t("noAccountsTitle")}</h2>
        <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">{t("noAccountsBody")}</p>
        <div className="mt-4">
          <Link
            href="/dashboard/finance/structure"
            className="inline-flex h-8 items-center rounded-md border border-[var(--sce-color-border-standard)] px-3 text-sm font-medium hover:bg-[var(--surface-2)]"
          >
            {t("openStructure")}
          </Link>
        </div>
      </section>
      </div>
    );
  }

  const yearSelected = Boolean(selectedYearId);

  return (
    <div className={FINANCE_WORKSPACE_STACK_CLASS}>
      <div className={FINANCE_CONTEXT_STRIP_CLASS} data-finance-surface="context">
        <SceFormField label={t("yearLabel")} htmlFor={yearSelectId}>
          <SceToolbarSelect
            id={yearSelectId}
            wrapperClassName="min-w-[12rem]"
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

        {yearSelected ? (
          workspaceCurrency ? (
            <SceFormField label={t("currencyLabel")} htmlFor={currencyContextId}>
              <p
                id={currencyContextId}
                className={FINANCE_CURRENCY_CONTEXT_CLASS}
                data-budget-currency={workspaceCurrency}
                aria-readonly="true"
              >
                {workspaceCurrency}
              </p>
            </SceFormField>
          ) : (
            <div className="max-w-md pb-1 text-sm text-[var(--muted)]">
              <p>{t("currencyUnsetHint")}</p>
              <Link href="/dashboard/finance/settings" className="font-medium underline">
                {t("openSetup")}
              </Link>
            </div>
          )
        ) : null}

        {snapshot?.status && snapshot.status !== "NONE" ? (
          <div className="ms-auto flex max-w-md flex-col items-end gap-0.5 text-end">
            <p className="text-sm text-[var(--muted)]" data-budget-status={snapshot.status}>
              {t(`status.${snapshot.status}`)}
            </p>
            {persistencePhase !== "hidden" ? (
              <FinanceBudgetPersistenceIndicator phase={persistencePhase} />
            ) : null}
          </div>
        ) : persistencePhase !== "hidden" ? (
          <div className="ms-auto text-end">
            <FinanceBudgetPersistenceIndicator phase={persistencePhase} />
          </div>
        ) : null}
      </div>

      {!yearSelected ? (
        <p className="text-sm text-[var(--muted)]">{t("selectYearHint")}</p>
      ) : null}

      {yearSelected && snapshot?.versionId ? <BudgetFundingJumpLinks
        label={t("fundingNavigation")} seasonLabel={t("seasonFundingJump")} crossYearLabel={t("crossYearFundingJump")}
        onSeasonIntent={snapshot.approvedBaseline?.versionId?warmSeasonFundingEditor:undefined} onCrossYearIntent={warmCrossYearFundingEditor} /> : null}

      {!canMutate && !isApprovedOnly && yearSelected ? (
        <p className="text-sm text-[var(--muted)]">{t("viewOnlyHint")}</p>
      ) : null}

      {yearSelected && isApprovedOnly && canMutate && selectedYearId ? (
        <section className={FINANCE_FUNCTIONAL_SURFACE_CLASS} data-finance-surface="revision-start">
          <h2 className="text-base font-semibold">{t("revisionStartTitle")}</h2>
          <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">{t("revisionStartBody")}</p>
          <Button
            className="mt-4"
            disabled={workspacePending}
            onClick={() =>
              runWorkspaceAction(() => startWorkingRevisionAction(selectedYearId))
            }
          >
            {t("revisionStartAction")}
          </Button>
        </section>
      ) : null}

      {feedback ? (
        <p className="text-sm text-[var(--destructive)]" role="alert">
          {feedback}
        </p>
      ) : null}

      {createSuccess ? (
        <p className="text-sm text-[var(--muted)]" role="status">
          {createSuccess}
        </p>
      ) : null}

      {yearSelected && !snapshot?.versionId && canMutate && selectedYearId ? (
        <div className={FINANCE_EMPTY_DRAFT_SURFACE_CLASS} data-finance-surface="empty-draft">
          <h2 className="text-base font-semibold">
            {t("emptyTitle", { year: selectedYearName })}
          </h2>
          <p className="mt-2 max-w-2xl text-sm text-[var(--muted)]">{t("emptyBody")}</p>
          <Button
            className="mt-4"
            disabled={workspacePending}
            onClick={openCreateBudgetDialog}
          >
            {t("createBudgetAction")}
          </Button>
        </div>
      ) : null}

      {createDialogOpen && <Suspense fallback={<p role="status">Dialog wird geladen …</p>}><Dialog
        open={createDialogOpen}
        onClose={() => setCreateDialogOpen(false)}
        title={t("createDialogTitle")}
        description={t("createDialogBody", { year: selectedYearName })}
        footer={
          <div className={SCE_DIALOG_ACTIONS_ROW_CLASS}>
            <Button variant="secondary" onClick={() => setCreateDialogOpen(false)}>
              {t("cancel")}
            </Button>
            <Button
              disabled={
                workspacePending ||
                (creationMode === "COPY_FROM_PRIOR" && !copySourceYearId)
              }
              onClick={runCreateAnnualBudget}
            >
              {t("createBudgetConfirm")}
            </Button>
          </div>
        }
      >
        <div className="space-y-4">
          <SceFormField label={t("createModeLabel")}>
            <SceSegmentedControl
              aria-label={t("createModeLabel")}
              options={creationModeOptions}
              value={creationMode}
              onChange={setCreationMode}
              disabled={workspacePending}
            />
          </SceFormField>

          {creationMode === "COPY_FROM_PRIOR" && canChoosePriorCopy ? (
            <SceFormField label={t("copySourceLabel")} htmlFor="annual-budget-copy-source">
              <SceToolbarSelect
                id="annual-budget-copy-source"
                value={copySourceYearId}
                onChange={(e) => setCopySourceYearId(e.target.value)}
                disabled={workspacePending}
              >
                {copySources.map((source) => (
                  <option key={source.financeYearId} value={source.financeYearId}>
                    {t("copySourceOption", { year: source.financeYearName })}
                  </option>
                ))}
              </SceToolbarSelect>
            </SceFormField>
          ) : null}

          {creationMode === "COPY_FROM_PRIOR" && !canChoosePriorCopy ? (
            <p className="text-sm text-[var(--muted)]">{t("copySourceUnavailable")}</p>
          ) : null}
        </div>
      </Dialog></Suspense>}

      {yearSelected && snapshot?.versionId ? (
        <BudgetWorkspaceEditor
          key={`${selectedYearId}:${snapshot.versionId}:${readOnly ? "read" : "edit"}`}
          snapshot={snapshot}
          workspaceCurrency={workspaceCurrency}
          incomeRows={incomeRows}
          expenseRows={expenseRows}
          formattingLocale={formattingLocale}
          readOnly={readOnly}
          isDraft={isDraft || isWorkingRevision}
          canApprove={canApprove}
          workspacePending={workspacePending}
          onPersistencePhaseChange={setPersistencePhase}
          onApproveBlocked={() => setFeedback(t("approveBlockedPendingSave"))}
          onApprove={() => {
            if (!snapshot?.versionId) return;
            runWorkspaceAction(() => approveBudgetAction(snapshot.versionId!));
          }}
        />
      ) : null}
    </div>
  );
}

function FinanceBudgetPersistenceIndicator({
  phase,
}: {
  phase: Exclude<BudgetWorkspacePersistencePhase, "hidden">;
}) {
  const t = useTranslations("Finance.budget.persistence");
  const isError = phase === "error";
  return (
    <p
      className={cn(
        FINANCE_BUDGET_PERSISTENCE_INDICATOR_CLASS,
        isError && "text-[var(--destructive)]",
      )}
      data-budget-persistence={phase}
      role={isError ? "alert" : "status"}
      aria-live={isError ? "assertive" : "polite"}
    >
      {t(phase)}
    </p>
  );
}

function BudgetWorkspaceEditor(props: {
  snapshot: BudgetWorkspaceSnapshot;
  workspaceCurrency: string | null;
  incomeRows: BudgetWorkspaceSnapshot["rows"];
  expenseRows: BudgetWorkspaceSnapshot["rows"];
  formattingLocale: string;
  readOnly: boolean;
  isDraft: boolean;
  canApprove: boolean;
  workspacePending: boolean;
  onPersistencePhaseChange: (phase: BudgetWorkspacePersistencePhase) => void;
  onApproveBlocked: () => void;
  onApprove: () => void;
}) {
  const t = useTranslations("Finance.budget");
  // Keep only local overrides. Untouched amounts come from the current authorized snapshot.
  // A read-only workspace never rebuilds a draft map or recomputes approved totals.
  const [draftAmounts, setDraftAmounts] = useState<BudgetDraftAmounts>({});
  const [allocationDirty, setAllocationDirty] = useState(false);
  const [accountChartRequested, setAccountChartRequested] = useState(false);
  const [approveOpen, setApproveOpen] = useState(false);
  const { edit, save, readyForApproval: flushPendingLineSaves, lineErrors, dirtyAccountCount, inFlightSaveCount } = usePlanningLineSaves();

  const persistencePhase = useMemo(
    () =>
      deriveBudgetWorkspacePersistencePhase({
        editable: !props.readOnly,
        dirtyAccountCount: dirtyAccountCount + Number(allocationDirty),
        inFlightSaveCount,
        failedLineSaveCount: countFailedBudgetLineSaves(lineErrors),
      }),
    [props.readOnly, dirtyAccountCount, inFlightSaveCount, lineErrors, allocationDirty],
  );

  const { onPersistencePhaseChange } = props;
  useEffect(() => {
    onPersistencePhaseChange(persistencePhase);
  }, [persistencePhase, onPersistencePhaseChange]);

  useEffect(
    () => () => {
      onPersistencePhaseChange("hidden");
    },
    [onPersistencePhaseChange],
  );
  const localTotals = useMemo(
    () => props.readOnly ? props.snapshot.totals : budgetTotalsFromDraft(props.snapshot.rows, draftAmounts),
    [props.readOnly, props.snapshot.totals, props.snapshot.rows, draftAmounts],
  );

  const updateLocalDraftAmount = useCallback(
    (accountId: string, amountMinor: number | null) => {
      edit(accountId);
      setDraftAmounts((prev) => mergeBudgetDraftAmount(prev, accountId, amountMinor));
    },
    [edit],
  );

  const persistDraftAmount = useCallback(
    (accountId: string, amountMinor: number | null, expectedMinor?:number) => {
      const versionId = props.snapshot.versionId;
      if (!versionId || props.readOnly) return;
      save(
        accountId,
        () => saveBudgetLineAction({ budgetVersionId: versionId, financialAccountId: accountId, amountMinor, expectedMinor }),
        t("persistence.error"),
      );
    },
    [props.readOnly, props.snapshot.versionId, save, t],
  );

  const ensurePersistedForApproval = useCallback(async () => {
    (document.activeElement as HTMLElement | null)?.blur?.();
    return !allocationDirty && flushPendingLineSaves();
  }, [allocationDirty, flushPendingLineSaves]);

  const readinessIssues = props.snapshot.approvalReadiness?.issues ?? [];
  const canApproveByReadiness = props.snapshot.approvalReadiness?.canApprove ?? true;

  return (
    <>
      <section
        className={FINANCE_SUMMARY_SURFACE_CLASS}
        data-finance-surface="summary"
        data-budget-editable-scope={
          props.snapshot.status === "WORKING_REVISION"
            ? "working-revision"
            : props.snapshot.status === "DRAFT"
              ? "draft"
              : undefined
        }
      >
        {props.snapshot.status === "WORKING_REVISION" ? (
          <p className="mb-3 text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
            {t("workingRevisionTotalsScope")}
          </p>
        ) : props.snapshot.status === "DRAFT" ? (
          <p className="mb-3 text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
            {t("draftTotalsScope")}
          </p>
        ) : null}
        <dl className={FINANCE_SUMMARY_GRID_CLASS}>
          <div>
            <dt className={FINANCE_SUMMARY_LABEL_CLASS}>{t("totalIncome")}</dt>
            <dd className={FINANCE_SUMMARY_VALUE_CLASS}>
              {formatFinanceManagementPlanningMinor(
                localTotals.totalIncomeMinor,
                props.workspaceCurrency,
                props.formattingLocale,
              )}
            </dd>
          </div>
          <div>
            <dt className={FINANCE_SUMMARY_LABEL_CLASS}>{t("totalExpense")}</dt>
            <dd className={FINANCE_SUMMARY_VALUE_CLASS}>
              {formatFinanceManagementPlanningMinor(
                localTotals.totalExpenseMinor,
                props.workspaceCurrency,
                props.formattingLocale,
              )}
            </dd>
          </div>
          <div className="sm:border-s sm:border-[var(--sce-surface-border-subtle)] sm:ps-4">
            <dt className={FINANCE_SUMMARY_LABEL_CLASS}>{t("plannedResult")}</dt>
            <dd
              className={cn(
                FINANCE_SUMMARY_RESULT_VALUE_CLASS,
                financeResultSemanticTextClass(localTotals.resultMinor),
              )}
              data-budget-summary="result"
              data-finance-result="working-totals"
            >
              {formatFinanceManagementPlanningMinor(
                localTotals.resultMinor,
                props.workspaceCurrency,
                props.formattingLocale,
              )}
            </dd>
          </div>
        </dl>
      </section>
<div data-flow="income">      <BudgetSection
        title={t("incomeSectionWithYear", { year: props.snapshot.financeYearName })}
        rows={props.incomeRows}
        currency={props.workspaceCurrency}
        formattingLocale={props.formattingLocale}
        readOnly={props.readOnly}
        draftAmounts={draftAmounts}
        lineErrors={lineErrors}
        onLocalDraftChange={updateLocalDraftAmount}
        onPersist={persistDraftAmount}
      />
</div><div data-flow="expense">      <BudgetSection
        title={t("expenseSectionWithYear", { year: props.snapshot.financeYearName })}
        rows={props.expenseRows}
        currency={props.workspaceCurrency}
        formattingLocale={props.formattingLocale}
        readOnly={props.readOnly}
        draftAmounts={draftAmounts}
        lineErrors={lineErrors}
        onLocalDraftChange={updateLocalDraftAmount}
        onPersist={persistDraftAmount}
      />

</div>
      {props.workspaceCurrency && props.snapshot.versionId &&
        <DepartmentPlan key={props.snapshot.versionId} load={readPlan} persist={savePlan} onDirty={setAllocationDirty}
          pending={dirtyAccountCount>0||inFlightSaveCount>0||countFailedBudgetLineSaves(lineErrors)>0}
          readOnly={props.readOnly} expenses={localTotals.totalExpenseMinor} version={props.snapshot.versionId}
          currency={props.workspaceCurrency} locale={props.formattingLocale} />}
      <SeasonFundingPreview key={`${props.snapshot.financeYearId}:${props.snapshot.approvedBaseline?.versionId ?? "none"}`}
        yearId={props.snapshot.financeYearId} baselineId={props.snapshot.approvedBaseline?.versionId ?? null}
        locale={props.formattingLocale} load={readSeasonFundingPlanningContext} persist={reviewSeasonFundingAction}
        attribution={{load:readFundingAttributionAction,assign:assignFundingAttributionAction}} />
      <CrossYearSeasonFundingPreview key={`cross:${props.snapshot.financeYearId}:${props.snapshot.approvedBaseline?.versionId ?? "none"}`} locale={props.formattingLocale} loadOptions={readCrossYearFundingOptions} loadContexts={readCrossYearFundingContexts} evaluate={evaluateCrossYearFundingScenario} />
      <details className="rounded-xl border border-[var(--border)] p-3" onToggle={event => { if (event.currentTarget.open) setAccountChartRequested(true); }}><summary className="cursor-pointer text-sm font-semibold">{props.formattingLocale.startsWith("de")?"Diagramm nach Konto":"Chart by account"}</summary>{accountChartRequested && <Suspense fallback={<p role="status">Diagramm wird geladen …</p>}><AccountChart kind="budget" scope={props.snapshot.financeYearName} currency={props.workspaceCurrency} locale={props.formattingLocale}

        rows={props.snapshot.rows.filter(r=>r.semantic==="INCOME"||r.semantic==="EXPENSE").map(r=>({id:r.accountId,name:r.accountName,context:r.reportingGroupName,income:r.semantic==="INCOME",value:props.readOnly||!Object.prototype.hasOwnProperty.call(draftAmounts,r.accountId)?r.amountMinor:draftAmounts[r.accountId]!}))}/></Suspense>}</details>
      {props.snapshot.approvedBaseline && props.snapshot.status === "WORKING_REVISION" ? (
        <section className={FINANCE_FUNCTIONAL_SURFACE_CLASS} data-finance-surface="baseline">
          <h2 className="text-base font-semibold">{t("governanceBaselineTitle")}</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">
            {t("governanceBaselineHint", {
              version: props.snapshot.approvedBaseline.versionNumber,
              date: props.snapshot.approvedBaseline.approvedAt
                ? new Date(props.snapshot.approvedBaseline.approvedAt).toLocaleDateString()
                : "—",
              approver: props.snapshot.approvedBaseline.approvedByLabel ?? "—",
            })}
          </p>
          <dl className={cn(FINANCE_SUMMARY_GRID_CLASS, "mt-4")}>
            <div>
              <dt className={FINANCE_SUMMARY_LABEL_CLASS}>{t("totalIncome")}</dt>
              <dd className={FINANCE_SUMMARY_VALUE_CLASS}>
                {formatFinanceManagementPlanningMinor(
                  props.snapshot.approvedBaseline.totals.totalIncomeMinor,
                  props.snapshot.approvedBaseline.currency,
                  props.formattingLocale,
                )}
              </dd>
            </div>
            <div>
              <dt className={FINANCE_SUMMARY_LABEL_CLASS}>{t("totalExpense")}</dt>
              <dd className={FINANCE_SUMMARY_VALUE_CLASS}>
                {formatFinanceManagementPlanningMinor(
                  props.snapshot.approvedBaseline.totals.totalExpenseMinor,
                  props.snapshot.approvedBaseline.currency,
                  props.formattingLocale,
                )}
              </dd>
            </div>
            <div>
              <dt className={FINANCE_SUMMARY_LABEL_CLASS}>{t("plannedResult")}</dt>
              <dd
                className={cn(
                  FINANCE_SUMMARY_RESULT_VALUE_CLASS,
                  financeResultSemanticTextClass(
                    props.snapshot.approvedBaseline.totals.resultMinor,
                  ),
                )}
                data-finance-result="approved-baseline"
              >
                {formatFinanceManagementPlanningMinor(
                  props.snapshot.approvedBaseline.totals.resultMinor,
                  props.snapshot.approvedBaseline.currency,
                  props.formattingLocale,
                )}
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-sm text-[var(--muted)]">{t("workingRevisionHint")}</p>
        </section>
      ) : null}

      {props.isDraft &&
      props.canApprove &&
      props.snapshot.approvalReadiness &&
      props.snapshot.approvalMode ? (
        <section className={FINANCE_FUNCTIONAL_SURFACE_CLASS} data-finance-surface="readiness">
          <h2 className="text-base font-semibold">
            {props.snapshot.approvalMode === "REBASELINE"
              ? t("rebaselineReadinessTitle")
              : t("readinessTitle")}
          </h2>
          {canApproveByReadiness ? (
            <p className="mt-2 text-sm text-[var(--muted)]">
              {props.snapshot.approvalMode === "REBASELINE"
                ? t("rebaselineReadinessReady")
                : t("readinessReady")}
            </p>
          ) : (
            <ul className="mt-2 list-disc space-y-1 ps-5 text-sm text-[var(--muted)]">
              {readinessIssues
                .filter((issue) => issue.severity === "blocker")
                .map((issue) => (
                  <li key={issue.code}>
                    {t(`readinessIssue.${issue.code}` as `readinessIssue.${BudgetReadinessIssueCode}`)}
                  </li>
                ))}
            </ul>
          )}
          {readinessIssues.some((issue) => issue.severity === "warning") ? (
            <ul className="mt-2 list-disc space-y-1 ps-5 text-sm text-[var(--muted)]">
              {readinessIssues
                .filter((issue) => issue.severity === "warning")
                .map((issue) => (
                  <li key={issue.code}>
                    {t(`readinessIssue.${issue.code}` as `readinessIssue.${BudgetReadinessIssueCode}`)}
                  </li>
                ))}
            </ul>
          ) : null}
        </section>
      ) : null}

      {props.snapshot.versionHistory.length > 0 ? (
        <section className={FINANCE_FUNCTIONAL_SURFACE_CLASS} data-finance-surface="version-history">
          <h2 className="text-base font-semibold">{t("versionHistoryTitle")}</h2>
          <ul className="mt-3 space-y-2 text-sm">
            {props.snapshot.versionHistory.map((entry) => (
              <li
                key={entry.versionId}
                className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[var(--sce-surface-border-subtle)] pb-2 last:border-0"
              >
                <span>
                  {t("versionHistoryEntry", { number: entry.versionNumber })}{" "}
                  <span className="text-[var(--muted)]">
                    {entry.status === "APPROVED" ? t("versionApproved") : t("versionDraft")}
                  </span>
                  {entry.isCurrentBaseline ? (
                    <span className="ms-2 text-xs uppercase tracking-wide text-[var(--muted)]">
                      {t("currentBaselineBadge")}
                    </span>
                  ) : entry.isHistoricalApproved ? (
                    <span className="ms-2 text-xs uppercase tracking-wide text-[var(--muted)]">
                      {t("historicalApprovedBadge")}
                    </span>
                  ) : null}
                </span>
                {entry.approvedAt ? (
                  <span className="text-[var(--muted)]">
                    {new Date(entry.approvedAt).toLocaleDateString()}
                    {entry.approvedByLabel ? ` · ${entry.approvedByLabel}` : ""}
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}



      {props.isDraft &&
      props.canApprove &&
      props.snapshot.approvalMode &&
      (props.snapshot.approvalMode === "FIRST_APPROVAL"
        ? !props.snapshot.approvedBaseline
        : props.snapshot.approvedBaseline) ? (
        <div className="flex flex-wrap items-center justify-end gap-3">
          {allocationDirty && <span>Aufteilung vor der Freigabe speichern oder verwerfen.</span>}
          <Button
            disabled={allocationDirty || props.workspacePending || !canApproveByReadiness}
            onClick={async () => {
              const ready = await ensurePersistedForApproval();
              if (!ready) {
                props.onApproveBlocked();
                return;
              }
              setApproveOpen(true);
            }}
          >
            {props.snapshot.approvalMode === "REBASELINE"
              ? t("rebaselineAction")
              : t("approveAction")}
          </Button>
        </div>
      ) : null}

      {approveOpen && <Suspense fallback={<p role="status">Dialog wird geladen …</p>}><Dialog
        open={approveOpen}
        onClose={() => setApproveOpen(false)}
        title={
          props.snapshot.approvalMode === "REBASELINE"
            ? t("rebaselineDialogTitle")
            : t("approveDialogTitle")
        }
        description={
          props.snapshot.approvalMode === "REBASELINE"
            ? t("rebaselineDialogBody")
            : t("approveDialogBody")
        }
        footer={
          <div className={SCE_DIALOG_ACTIONS_ROW_CLASS}>
            <Button variant="secondary" onClick={() => setApproveOpen(false)}>
              {t("cancel")}
            </Button>
            <Button
              disabled={props.workspacePending}
              onClick={() => {
                void (async () => {
                  setApproveOpen(false);
                  const ready = await ensurePersistedForApproval();
                  if (!ready) {
                    props.onApproveBlocked();
                    return;
                  }
                  props.onApprove();
                })();
              }}
            >
              {props.snapshot.approvalMode === "REBASELINE"
                ? t("rebaselineConfirm")
                : t("approveConfirm")}
            </Button>
          </div>
        }
      /></Suspense>}
    </>
  );
}

export function BudgetSection(props: {
  title: string;
  rows: BudgetWorkspaceSnapshot["rows"];
  currency: string | null;
  formattingLocale: string;
  readOnly: boolean;
  draftAmounts: BudgetDraftAmounts;
  lineErrors: Record<string, string>;
  onLocalDraftChange: (accountId: string, amountMinor: number | null) => void;
  onPersist: (accountId: string, amountMinor: number | null, expectedMinor?:number) => void;
}) {
  const t = useTranslations("Finance.budget");

  // A compact initial set keeps the annual workspace usable while funding
  // loads, especially on phones. Keep entered values and validation errors
  // mounted as the list grows. Totals, approval and chart use the entire draft.
  const [limit, setLimit] = useState(10);
  const visible = props.rows.slice(0, limit);

  return (
    <section className={FINANCE_SECTION_SURFACE_CLASS} data-finance-surface="budget-section">
      <h2 className={cn(FINANCE_SECTION_HEADER_CLASS, "break-words")}>{props.title}</h2>
      <table className="w-full min-w-0 text-sm">
        <thead>
          <tr className={FINANCE_TABLE_HEAD_ROW_CLASS}>
            <th className="px-4 py-2">{t("accountColumn")}</th>
            <th className="hidden px-4 py-2 sm:table-cell">{t("groupColumn")}</th>
            <th className="px-4 py-2 text-end">{t("plannedColumn")}</th>
          </tr>
        </thead>
        <tbody>
          {visible.map((row) => {
            const amountMinor = !props.readOnly && Object.prototype.hasOwnProperty.call(props.draftAmounts, row.accountId)
              ? props.draftAmounts[row.accountId]!
              : row.amountMinor;
            // Read-only annual accounts do not initialize edit refs/state or
            // format an unused input value. Currency and labels stay identical.
            return props.readOnly ? (
              <BudgetReadOnlyAmountRow key={row.accountId} row={row} currency={props.currency}
                formattingLocale={props.formattingLocale} amountMinor={amountMinor}
                archivedLabel={t("archivedAccount")} />
            ) : (
              <BudgetAmountRow key={row.accountId} row={row} currency={props.currency}
                formattingLocale={props.formattingLocale} amountMinor={amountMinor}
                lineError={props.lineErrors[row.accountId]} onLocalDraftChange={props.onLocalDraftChange}
                onPersist={props.onPersist} />
            );
          })}
        </tbody>
      </table>
      {limit < props.rows.length && (
        <div className="flex flex-wrap items-center justify-between gap-2 p-3">
          <span className="text-sm tabular-nums" role="status">{visible.length} / {props.rows.length}</span>
          <Button type="button" variant="secondary" onClick={() => setLimit(n => n + 25)}>
            {t("moreAccounts", { count: Math.min(25, props.rows.length - limit) })}
          </Button>
        </div>
      )}
    </section>
  );
}

type BudgetAccountRow = BudgetWorkspaceSnapshot["rows"][number];

function BudgetAccountIdentityCells({ row, archivedLabel }: { row: BudgetAccountRow; archivedLabel: string }) {
  return <>
      <td className="px-4 py-2">
        <span className="font-medium">{row.accountName}</span>
        {row.lifecycle === "ARCHIVED" ? (
          <span className="ms-2 text-xs text-[var(--muted)]">({archivedLabel})</span>
        ) : null}
      </td>
      <td className="hidden px-4 py-2 text-[var(--muted)] sm:table-cell">
        {row.reportingGroupName}
      </td>
  </>;
}

/** Approved and view-only accounts share the exact display without edit hooks. */
const BudgetReadOnlyAmountRow = memo(function BudgetReadOnlyAmountRow(props: {
  row: BudgetAccountRow;
  currency: string | null;
  formattingLocale: string;
  amountMinor: number | null;
  archivedLabel: string;
}) {
  return (
    <tr className={cn(FINANCE_TABLE_ROW_CLASS, props.row.lifecycle === "ARCHIVED" && "opacity-75")}>
      <BudgetAccountIdentityCells row={props.row} archivedLabel={props.archivedLabel} />
      <td className="px-4 py-2 text-end align-middle">
          <span className="inline-block min-w-[11rem] text-end tabular-nums font-medium">
            {props.amountMinor !== null
              ? formatBudgetPlanningMinor(
                  props.amountMinor,
                  props.currency,
                  props.formattingLocale,
                )
              : "—"}
          </span>
      </td>
    </tr>
  );
});

const BudgetAmountRow = memo(function BudgetAmountRow(props: {
  row: BudgetWorkspaceSnapshot["rows"][number];
  currency: string | null;
  formattingLocale: string;
  amountMinor: number | null;
  lineError: string | undefined;
  onLocalDraftChange: (accountId: string, amountMinor: number | null) => void;
  onPersist: (accountId: string, amountMinor: number | null, expectedMinor?:number) => void;
}) {
  const t = useTranslations("Finance.budget");
  const inputId = useId();
  const edited = useRef(false);
  const original=useRef(props.amountMinor);
  const lang=props.formattingLocale.slice(0,2);
  const [add,change,remove]=({de:["Hinzufügen","Bearbeiten","Betrag löschen"],fr:["Ajouter","Modifier","Supprimer le montant"],it:["Aggiungi","Modifica","Elimina importo"],en:["Add","Edit","Remove amount"]} as Record<string,string[]>)[lang]??["Add","Edit","Remove amount"];
  const [focused, setFocused] = useState(false);
  const [editValue, setEditValue] = useState(() => budgetDraftInputFromMinor(props.amountMinor));

  const [invalid, setInvalid] = useState(false);
  const errorText = invalid ? t("invalidWholeAmount") : props.lineError;
  const displayValue = focused || invalid
    ? editValue
    : props.amountMinor !== null
      ? formatBudgetPlanningWholeMajorNumber(props.amountMinor, props.formattingLocale)
      : "";

  return (
    <tr
      className={cn(
        FINANCE_TABLE_ROW_CLASS,
        props.row.lifecycle === "ARCHIVED" && "opacity-75",
      )}
    >
      <BudgetAccountIdentityCells row={props.row} archivedLabel={t("archivedAccount")} />
      <td className="px-4 py-2 text-end align-middle">
          <div className="ms-auto max-w-[11rem] space-y-1">
            <input
              id={inputId}
        placeholder={add} title={props.amountMinor==null?add:change}
              type="text"
              inputMode="numeric"
              aria-label={t("plannedAmountLabel", { account: props.row.accountName })}
              aria-invalid={errorText ? true : undefined}
              aria-describedby={errorText ? inputId + "-error" : undefined}
              className={FINANCE_BUDGET_AMOUNT_INPUT_CLASS}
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
            if(prior!=null&&window.confirm(remove+" · "+props.row.accountName+"?")){
              props.onLocalDraftChange(props.row.accountId,null);
              props.onPersist(props.row.accountId,null,prior);
            }else{
              setEditValue(budgetDraftInputFromMinor(prior));
              
            }
            return;
          }
          const minor = parseBudgetInputToMinor(editValue);
                if (minor === null) return;
                props.onLocalDraftChange(props.row.accountId, minor);
          props.onPersist(props.row.accountId, minor);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.currentTarget.blur();
                }
              }}
            />
        {props.amountMinor!=null&&!focused&&!invalid&&<button type="button" className="text-xs font-medium text-[var(--text-2)] hover:underline" aria-label={remove+" · "+props.row.accountName} onClick={()=>{
          if(!window.confirm(remove+" · "+props.row.accountName+"?"))return;
          setEditValue("");setInvalid(false);edited.current=false;
          props.onLocalDraftChange(props.row.accountId,null);
          props.onPersist(props.row.accountId,null,props.amountMinor??undefined);
        }}>{remove}</button>}
      {errorText ? (
              <p id={inputId + "-error"} className="text-xs text-[var(--destructive)]" role="alert">
                {errorText}
              </p>
            ) : null}
          </div>
      </td>
    </tr>
  );
});
