import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { PageShell } from "@/components/ui/page";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { FinanceSectionNav } from "@/components/admin/finance/FinanceSectionNav";
import { PlanningComparison } from "@/components/admin/finance/PlanningComparison";
import styles from "@/components/admin/finance/overview.module.css";
import { loadFinanceWorkspaceContext } from "@/lib/finance/server/finance-page-context";
import { serializeFinanceManagementPnlReadModel } from "@/lib/finance/presentation/serialize-management-pnl-read-model";
import { loadFinanceManagementPnlReadModel } from "@/lib/finance/services/finance-management-reporting-query-service";
import { prisma } from "@/lib/db/prisma";

export const dynamic = "force-dynamic";
export default async function PlanningPage() {
  const workspace = await loadFinanceWorkspaceContext();
  if (!workspace.showReportingNav || !(workspace.showBudgetNav || workspace.showActualsNav || workspace.showForecastNav))
    redirect("/dashboard/finance");
  const t = await getTranslations("Finance");
  const model = await loadFinanceManagementPnlReadModel(prisma,workspace.ctx,{
    financeYearId:null,actualGrain:"ANNUAL_FULL_YEAR",
  });
  return <PageShell>
    <SceWorkspaceChrome className={styles.overview}
      breadcrumbs={[{label:t("breadcrumbs.dashboard"),href:"/dashboard"},
        {label:t("breadcrumbs.finance"),href:"/dashboard/finance"},{label:t("financeHub.planning")}]}
      header={{title:t("financeHub.planning")}}
      contextTabs={<FinanceSectionNav workspace={workspace}/>}>
      <PlanningComparison model={serializeFinanceManagementPnlReadModel(model)} locale={workspace.formattingLocale}/>
    </SceWorkspaceChrome>
  </PageShell>;
}
