import { FinanceActivity } from "@/components/admin/finance/FinanceActivity";
import { listFinanceYears } from "@/lib/finance/services/finance-year-service";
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


export async function PlanningPage({ inline=false, header, SceWorkspaceChrome:FrameSceWorkspaceChrome=SceWorkspaceChrome,searchParams}:{searchParams:Promise<{yearId?:string}>} & {inline?:boolean;header?:{title:string};SceWorkspaceChrome?:typeof SceWorkspaceChrome}) {
  const workspace = await loadFinanceWorkspaceContext();
  if (!workspace.showReportingNav || !(workspace.showBudgetNav || workspace.showActualsNav || workspace.showForecastNav))
    redirect("/dashboard/finance");
  const t = await getTranslations("Finance");
  const {yearId} = await searchParams;
  const years = (await listFinanceYears(prisma,workspace.ctx)).map(({id,name})=>({id,name}));
  if(yearId && !years.some(y=>y.id===yearId)) redirect("/dashboard/finance/planning");
  const model = await loadFinanceManagementPnlReadModel(prisma,workspace.ctx,{
    financeYearId:yearId || null,actualGrain:"ANNUAL_FULL_YEAR",
  });
  const content = <>
      <FinanceActivity workspace={workspace} yearId={model.financeYearId}/>
        <PlanningComparison enabled={[workspace.showBudgetNav,workspace.showActualsNav,workspace.showForecastNav]} key={model.financeYearId} years={years} model={serializeFinanceManagementPnlReadModel(model)} locale={workspace.formattingLocale}/>
    </>;
  if (inline) return content;
  return <PageShell>
    <FrameSceWorkspaceChrome className={styles.overview}
      breadcrumbs={[{label:t("breadcrumbs.dashboard"),href:"/dashboard"},
        {label:t("breadcrumbs.finance"),href:"/dashboard/finance"},{label:t("financeHub.planning")}]}
      header={header}
      contextTabs={<FinanceSectionNav workspace={workspace}/>}>
      {content}
    </FrameSceWorkspaceChrome>
  </PageShell>;
}
