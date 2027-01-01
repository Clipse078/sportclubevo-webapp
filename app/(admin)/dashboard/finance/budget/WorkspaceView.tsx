import { FinanceActivityPresentation, readFinanceActivity } from "@/components/admin/finance/FinanceActivity";
import financeStyles from "@/components/admin/finance/financeWorkspaceChrome.module.css";
import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/ui/page";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { FinanceBudgetWorkspacePanel } from "@/components/admin/finance/FinanceBudgetWorkspacePanel";
import { FinanceWorkspaceTabs } from "@/components/admin/finance/FinanceWorkspaceTabs";
import { loadFinanceWorkspaceContext } from "@/lib/finance/server/finance-page-context";
import { loadBudgetWorkspaceSnapshot } from "@/lib/finance/services/finance-budget-query-service";
import { prisma } from "@/lib/db/prisma";
import { redirect } from "next/navigation";
import { canViewFinanceBudgetMeasures } from "@/lib/finance/finance-authorization";



type PageProps = {
  searchParams: Promise<{ yearId?: string }>;
};

export async function loadFinanceBudgetPageNode({ inline=false, SceWorkspaceChrome:FrameSceWorkspaceChrome=SceWorkspaceChrome, FinanceWorkspaceTabs:FrameFinanceWorkspaceTabs=FinanceWorkspaceTabs, searchParams }: PageProps & {inline?:boolean;SceWorkspaceChrome?:typeof SceWorkspaceChrome;FinanceWorkspaceTabs?:typeof FinanceWorkspaceTabs}) {
  const [t, workspace, params] = await Promise.all([getTranslations("Finance"), loadFinanceWorkspaceContext(), searchParams]);

  const budgetingEnabled = workspace.enabledCapabilities.has("BUDGETING");
  if (!budgetingEnabled) {
    redirect("/dashboard/finance");
  }

  const canView = canViewFinanceBudgetMeasures(workspace.ctx);
  if (!canView) {
    redirect("/dashboard/finance");
  }

  // Prepare the authorised activity summary alongside the annual workspace.
  // A separate async child would introduce another streamed content segment.
  const [budget, initialActivity] = await Promise.all([
    loadBudgetWorkspaceSnapshot(prisma, workspace.ctx, params.yearId ?? null, workspace.snapshot.configuration),
    readFinanceActivity(workspace, params.yearId ?? null),
  ]);
  const { years, snapshot, hasAccounts, selectedYearId, baseCurrency, annualCreation } = budget;
  const resolvedActivity = initialActivity && initialActivity.id !== selectedYearId
    ? (selectedYearId ? await readFinanceActivity(workspace, selectedYearId) : null)
    : initialActivity;
  const activity = resolvedActivity?.id === selectedYearId ? resolvedActivity : null;

  const content = <>
        <FinanceActivityPresentation activity={activity} locale={workspace.formattingLocale}/>
        <FinanceBudgetWorkspacePanel
          inline={inline}
          years={years.map((y) => ({ id: y.id, name: y.name }))}
          snapshot={snapshot}
          baseCurrency={baseCurrency}
          hasAccounts={hasAccounts}
          canMutate={workspace.canBudgetManage}
          canApprove={workspace.canBudgetApprove}
          selectedYearId={selectedYearId}
          formattingLocale={workspace.formattingLocale}
          annualCreation={annualCreation}
        />
      </>;
  if (inline) return content;
  return (
    <PageShell>
      <FrameSceWorkspaceChrome
        className={financeStyles.overview}
        breadcrumbs={[
          { label: t("breadcrumbs.dashboard"), href: "/dashboard" },
          { label: t("breadcrumbs.finance"), href: "/dashboard/finance" },
          { label: t("breadcrumbs.budget") },
        ]}
        header={{
          title: t("budget.pageTitle"),
          description: t("budget.pageDescription"),
        }}
        contextTabs={
          <FrameFinanceWorkspaceTabs
            showInvoices={workspace.canAdmin}
            showStructure={workspace.canStructure}
            showReporting={workspace.showReportingNav}
            showBudget={workspace.showBudgetNav}
            showActuals={workspace.showActualsNav}
            showForecast={workspace.showForecastNav}
            showCommitments={workspace.showCommitmentsNav}
            showSettings={workspace.canAdmin || workspace.canStructure || workspace.canPolicyManage}
            labels={{
              overview: t("nav.overview"),
              structure: t("nav.structure"),
              reporting: t("nav.reports"),
              budget: t("nav.budget"),
              actuals: t("nav.actuals"),
              forecast: t("nav.forecast"),
              commitments: t("nav.commitments"),
              settings: t("nav.structure_settings"),
            }}
            ariaLabel={t("contextTabsAria")}
          />
        }
      >
      {content}
    </FrameSceWorkspaceChrome>
    </PageShell>
  );
}

export async function FinanceBudgetPage(props: Parameters<typeof loadFinanceBudgetPageNode>[0]) {
  return loadFinanceBudgetPageNode(props);
}
