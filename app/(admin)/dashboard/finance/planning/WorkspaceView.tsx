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
import { loadBudgetWorkspaceSnapshot } from "@/lib/finance/services/finance-budget-query-service";
import { loadActualsWorkspaceSnapshot } from "@/lib/finance/services/finance-actual-query-service";
import { loadForecastWorkspaceSnapshot } from "@/lib/finance/services/finance-forecast-query-service";
import { formatFinanceYearDateInputValue } from "@/lib/finance/setup/finance-year-date-input";
import type { Editors } from "@/components/admin/finance/PlanningEntry";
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
  const editors:Editors={budget:null,forecast:null,actual:null};
  const year=model.financeYearId;
  const {ctx}=workspace;
  if(year&&model.baseCurrency){
    const [b,a,f]=await Promise.all([
      workspace.showBudgetNav&&workspace.canBudgetManage&&model.sourceVisibility.approvedBudget
        ?loadBudgetWorkspaceSnapshot(prisma,ctx,year,workspace.snapshot.configuration):null,
      workspace.showActualsNav&&workspace.canActualView&&workspace.canActualManage&&model.sourceVisibility.actual
        ?loadActualsWorkspaceSnapshot(prisma,ctx,{requestedYearId:year,formattingLocale:workspace.formattingLocale}):null,
      workspace.showForecastNav&&workspace.canForecastManage&&model.sourceVisibility.currentForecast&&workspace.canForecastView
        ?loadForecastWorkspaceSnapshot(prisma,ctx,year):null
    ]);
    for(const [kind,snap] of [["budget",b?.snapshot],["forecast",f?.snapshot]] as const){
      if(snap&&snap.financeYearId===year&&snap.currency===model.baseCurrency){
        editors[kind]={version:snap.versionId,locked:snap.status==="APPROVED",
          all:Object.fromEntries(snap.rows.map(r=>[r.accountId,r.amountMinor])),
          lines:Object.fromEntries(snap.rows.filter(r=>r.lifecycle==="ACTIVE").map(r=>[r.accountId,r.amountMinor]))};
      }
    }
    if(a&&a.snapshot.selectedYearId===year&&a.snapshot.baseCurrency===model.baseCurrency){
      const indexed:NonNullable<Editors["actual"]>=Object.fromEntries(a.snapshot.selectableAccounts.map(x=>[x.id,[]]));
      for(const entry of a.snapshot.entries){
        if(Object.hasOwn(indexed,entry.account.id))indexed[entry.account.id]?.push({id:entry.id,date:formatFinanceYearDateInputValue(entry.effectiveDate),description:entry.description??"",amount:entry.amountMinor,manual:entry.source==="MANUAL"});
      }
      editors.actual=indexed;
    }
  }
  const content = <>
      <FinanceActivity workspace={workspace} yearId={model.financeYearId}/>
        <PlanningComparison editors={editors} manage={workspace.canStructure} key={model.financeYearId} years={years} model={serializeFinanceManagementPnlReadModel(model)} locale={workspace.formattingLocale}/>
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
