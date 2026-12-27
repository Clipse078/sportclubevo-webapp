import {currentFinanceSeason} from "@/lib/finance/server/current-finance-season";
import financeStyles from "@/components/admin/finance/overview.module.css";
import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/ui/page";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { FinanceActualsWorkspacePanel } from "@/components/admin/finance/FinanceActualsWorkspacePanel";
import { FinanceWorkspaceTabs } from "@/components/admin/finance/FinanceWorkspaceTabs";
import { loadFinanceWorkspaceContext } from "@/lib/finance/server/finance-page-context";
import { parseMeasurementModeFromSearchParam } from "@/lib/finance/actual/finance-measurement-period";
import { parseFinanceMeasurementPeriodFromSearchParams } from "@/lib/finance/actual/finance-measurement-period-url";
import { loadActualsWorkspaceSnapshot } from "@/lib/finance/services/finance-actual-query-service";
import { prisma } from "@/lib/db/prisma";
import { redirect } from "next/navigation";



type PageProps = {
  searchParams: Promise<{
    yearId?: string;
    mode?: string;
    periodIndex?: string;
    periodStart?: string;
    periodEnd?: string;
  }>;
};

export async function FinanceActualsPage({ inline=false, SceWorkspaceChrome:FrameSceWorkspaceChrome=SceWorkspaceChrome, FinanceWorkspaceTabs:FrameFinanceWorkspaceTabs=FinanceWorkspaceTabs, searchParams }: PageProps & {inline?:boolean;SceWorkspaceChrome?:typeof SceWorkspaceChrome;FinanceWorkspaceTabs?:typeof FinanceWorkspaceTabs}) {
  const t = await getTranslations("Finance");
  const workspace = await loadFinanceWorkspaceContext();
  const params = await searchParams;

  const actualsEnabled = workspace.enabledCapabilities.has("ACTUALS");
  if (!actualsEnabled || !workspace.canActualView) {
    redirect("/dashboard/finance");
  }

  const measurementMode = parseMeasurementModeFromSearchParam(params.mode);
  const periodParams = parseFinanceMeasurementPeriodFromSearchParams(params);

  const { years, snapshot } = await loadActualsWorkspaceSnapshot(prisma, workspace.ctx, {
    requestedYearId: params.yearId ?? null,
    defaultSeason: !params.mode&&!params.periodStart&&!params.periodIndex&&!params.periodEnd?(await currentFinanceSeason()).season:null,
    measurementMode,
    requestedPeriodStartIndex: periodParams.periodStartIndex,
    requestedPeriodEndIndex: periodParams.periodEndIndex,
    formattingLocale: workspace.formattingLocale,
  });

  const content = <>
        <FinanceActualsWorkspacePanel
          inline={inline}
          years={years}
          snapshot={snapshot}
          canMutate={workspace.canActualManage}
          formattingLocale={workspace.formattingLocale}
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
          { label: t("breadcrumbs.actuals") },
        ]}
        header={{
          title: t("actuals.pageTitle"),
          description: t("actuals.pageDescription"),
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
