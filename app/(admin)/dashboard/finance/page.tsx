import { localDay } from "@/lib/finance/finance-season";
import { Settings } from "lucide-react";
import InvoiceChoices, { invoiceLabels } from "./InvoiceChoices";
import styles from "@/components/admin/finance/overview.module.css";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/ui/page";
import { SceWorkspaceChrome } from "@/components/sce/workspace/SceWorkspaceChrome";
import { FinanceOverviewPanel } from "@/components/admin/finance/FinanceOverviewPanel";
import { ClubInvoicesPage } from "./invoices/WorkspaceView";
import { BankingPage } from "./banking/WorkspaceView";
import { FinanceBudgetPage } from "./budget/WorkspaceView";
import { FinanceActualsPage } from "./actuals/WorkspaceView";
import { FinanceForecastPage } from "./forecast/WorkspaceView";
import { FinanceCommitmentsPage } from "./commitments/WorkspaceView";
import { PlanningPage } from "./planning/WorkspaceView";
import { loadFinanceWorkspaceContext } from "@/lib/finance/server/finance-page-context";
import { FINANCE_WORKSPACE_ROUTE_V1 } from "@/lib/finance/finance-architecture";
import { serializeFinanceOverviewDecisionIntelligenceReadModel } from "@/lib/finance/presentation/serialize-finance-overview-decision-intelligence-read-model";
import { loadFinanceOverviewDecisionIntelligenceReadModel } from "@/lib/finance/services/finance-overview-decision-intelligence-query-service";
import FinanceDesk from "@/components/admin/finance/FinanceDesk";
import { prisma } from "@/lib/db/prisma";

const planningIds = ["planning","budget","actuals","forecast","commitments"];
function FinanceWorkspaceTabsInline({actions,active,yearId,workspace,t}:{
  yearId?:string;
  actions:Array<{id:string;label:string}>;
  active?:{id:string};
  workspace:Awaited<ReturnType<typeof loadFinanceWorkspaceContext>>;
  t:(key:"nav.overview"|"financeHub.planning"|"contextTabsAria"|"nav.reports"|"nav.structure_settings")=>string;
}) {
  const plans=planningIds.flatMap(id=>actions.filter(a=>a.id===id));
  const inPlan=plans.some(a=>a.id===active?.id);
  const primary=actions.filter(a=>!["invoice","fees",...planningIds].includes(a.id));
  if(plans.length) primary.push({id:plans[0].id,label:t("financeHub.planning")});
  const period=yearId?"?yearId="+encodeURIComponent(yearId):"";
  return (
        <nav id="finance-work" className={styles.oneBar} aria-label={t("contextTabsAria")}>
          <Link className={styles.brand} href="/dashboard"><b>S</b> SportClubEvo <span>/ {t("nav.overview") === "Übersicht" ? "Finanzen" : "Finance"}</span></Link>
          <Link href={"/dashboard/finance"+period} aria-current={!active?"page":undefined} prefetch={false}>{t("nav.overview")}</Link>
          {primary.map(a=><Link key={a.id} prefetch={false} aria-current={(active?.id===a.id||(inPlan&&a.id===plans[0]?.id)||(a.id==="invoices"&&["invoice","fees"].includes(active?.id??"")))?"true":undefined} href={"/dashboard/finance?work="+a.id+(yearId?"&yearId="+encodeURIComponent(yearId):"")+"#finance-work"}>{a.label}</Link>)}
          {!plans.length&&workspace.showReportingNav&&<Link href={"/dashboard/finance/reports"+period}>{t("nav.reports")}</Link>}
          {(workspace.canAdmin || workspace.canStructure) && <Link className={styles.gear} href="/dashboard/finance/settings" aria-label={t("nav.structure_settings")} title={t("nav.structure_settings")}><Settings size={19} aria-hidden/></Link>}
        </nav>
  );
}

export const dynamic = "force-dynamic";

export default async function FinanceOverviewPage({searchParams}:{searchParams:Promise<{work?:string;yearId?:string}>}) {
  const {work,yearId}=await searchParams;
  const [t, workspace] = await Promise.all([getTranslations("Finance"), loadFinanceWorkspaceContext()]);

  const labels = invoiceLabels(workspace.formattingLocale);
  const copy = labels.create;
  const feeYear = work==="fees" && workspace.canAdmin
    ? await prisma.financeConfiguration.findUnique({
      where:{tenantId:workspace.ctx.tenantId},select:{currentFinanceYearId:true}
    }).then(c=>c?.currentFinanceYearId ? prisma.financeYear.findFirst({
      where:{tenantId:workspace.ctx.tenantId,id:c.currentFinanceYearId,archivedAt:null,status:"ACTIVE"},select:{name:true}
    }):null) : null;
  const decisionModel = feeYear || (work&&["budget","actuals","forecast","planning","commitments","invoices","invoice","banking"].includes(work)) ? null : await loadFinanceOverviewDecisionIntelligenceReadModel(
    prisma,
    workspace.ctx,
    {
      financeYearId: null,
      includeTrends:true,
      includeDraftTotals: workspace.showBudgetNav,
      trendDay: localDay(new Date(), workspace.tenant.timezone),
      forecastingCapabilityEnabled: workspace.enabledCapabilities.has("FORECASTING"),
      reportingCapabilityEnabled: workspace.enabledCapabilities.has("REPORTING"),
      canBudgetManage: workspace.canBudgetManage,
      canStructure: workspace.canStructure,
    },
  );

  const serialized = decisionModel && serializeFinanceOverviewDecisionIntelligenceReadModel(decisionModel);

  const params = Promise.resolve({yearId});
  const season = feeYear?.name ?? serialized?.management.financeYearName ?? "";
  const actions = [
    {id:"fees",label:labels.fees,enabled:workspace.canAdmin,view:<ClubInvoicesPage inline memberSeason={season} searchParams={Promise.resolve({compose:"invoice"})}/>},
    {id:"invoice",label:copy,enabled:workspace.canAdmin,view:<ClubInvoicesPage inline searchParams={Promise.resolve({compose:"invoice"})}/>},
    {id:"invoices",label:t("overview.decision.invoicesLink"),enabled:workspace.canAdmin,view:<ClubInvoicesPage inline searchParams={Promise.resolve({})}/>},
    {id:"banking",label:t("financeHub.banking"),enabled:workspace.canAdmin,view:<BankingPage inline/>},
    {id:"budget",label:t("nav.budget"),enabled:workspace.showBudgetNav,view:<FinanceBudgetPage inline searchParams={params}/>},
    {id:"actuals",label:t("nav.actuals"),enabled:workspace.showActualsNav,view:<FinanceActualsPage inline searchParams={params}/>},
    {id:"forecast",label:t("nav.forecast"),enabled:workspace.showForecastNav,view:<FinanceForecastPage inline searchParams={params}/>},
    {id:"commitments",label:t("nav.commitments"),enabled:workspace.showCommitmentsNav,view:<FinanceCommitmentsPage inline searchParams={params}/>},
    {id:"planning",label:t("financeHub.planning"),enabled:workspace.showReportingNav&&(workspace.showBudgetNav||workspace.showActualsNav||workspace.showForecastNav),view:<PlanningPage inline searchParams={params}/>},
  ].filter(a=>a.enabled);
  const active=actions.find(a=>a.id===work);
  return (
    <PageShell>
      <SceWorkspaceChrome
        className={styles.overview}
      >
        <FinanceWorkspaceTabsInline actions={actions} active={active} yearId={yearId} workspace={workspace} t={t} />
        {!active && <h1 className={styles.displayTitle}>{t("nav.overview")}</h1>}
        {workspace.canAdmin && !active && <InvoiceChoices locale={workspace.formattingLocale} tenantId={workspace.ctx.tenantId} season={season}/>}
        {active && <section data-view={active.id} key={active.id} className={styles.inlineWork}>
          <header><h1 className={styles.displayTitle}>{active.label}</h1>{workspace.canStructure&&["planning","budget","actuals","forecast"].includes(active.id)&&<Link className="ms-auto me-4" href="/dashboard/finance/structure" prefetch={false}>{t("financeHub.accounts")}</Link>}{workspace.canStructure&&active.id==="planning"&&<a className={styles.addLine} href="#new-plan-line">{workspace.formattingLocale.startsWith("de")?"+ Unterposition":"+ Add line"}</a>}</header>
          {planningIds.includes(active.id)&&<div className={styles.switches}>
            {planningIds.map(id=>actions.find(a=>a.id===id)).map(item=>item&&<Link key={item.id} prefetch={false} aria-current={active.id===item.id?"page":undefined}
              href={"/dashboard/finance?work="+item.id+(yearId?"&yearId="+encodeURIComponent(yearId):"")+"#finance-work"}>
              {item.id==="planning"?(({de:"Vergleich",en:"Compare",fr:"Comparatif",it:"Confronto"} as Record<string,string>)[workspace.formattingLocale.slice(0,2)]??"Compare"):item.label}</Link>)}
            {workspace.showReportingNav&&<Link prefetch={false} href={"/dashboard/finance/reports"+(yearId?"?yearId="+encodeURIComponent(yearId):"")}>{t("nav.reports")}</Link>}
          </div>}
          {workspace.canAdmin&&["fees","invoice","invoices"].includes(active.id)&&<nav className={styles.switches} aria-label={labels.title}>
            {["invoices","fees","invoice"].map(id=>actions.find(a=>a.id===id)).map(a=>a&&<Link key={a.id} prefetch={false} aria-current={active.id===a.id?"page":undefined} href={"/dashboard/finance?work="+a.id+"#finance-work"}>{a.id==="invoice"?labels.other:a.label}</Link>)}
            <Link prefetch={false} href="/dashboard/finance/invoices?register=customers">Debitoren</Link>
            <Link prefetch={false} href="/dashboard/finance/invoices?register=suppliers">Kreditoren</Link>
          </nav>}
          {active.view}
        </section>}
        {!active && serialized && <FinanceOverviewPanel
          state={workspace.overviewState}
          canAdmin={workspace.canAdmin}
          model={serialized}
          formattingLocale={workspace.formattingLocale}
          labels={{
            notConfiguredTitle: t("overview.notConfiguredTitle"),
            notConfiguredBody: t("overview.notConfiguredBody"),
            incompleteTitle: t("overview.incompleteTitle"),
            incompleteBody: t("overview.incompleteBody"),
            configuredNoDataTitle: t("overview.configuredNoDataTitle"),
            configuredNoDataBody: t("overview.configuredNoDataBody"),
            configuredCapabilitiesTitle: t("overview.configuredCapabilitiesTitle"),
            configuredCapabilitiesBody: t("overview.configuredCapabilitiesBody"),
            openSetup: t("overview.openSetup"),
            setupWorkflowSubordinateTitle: t("overview.setupWorkflowSubordinateTitle"),
            setupWorkflowSubordinateBody: t("overview.setupWorkflowSubordinateBody"),
            noCurrencyTitle: t("overview.reportingNoCurrencyTitle"),
            noCurrencyBody: t("overview.reportingNoCurrencyBody"),
            noFinanceYearTitle: t("overview.reportingNoFinanceYearTitle"),
            noFinanceYearBody: t("overview.reportingNoFinanceYearBody"),
            noStructureTitle: t("overview.reportingNoStructureTitle"),
            noStructureBody: t("overview.reportingNoStructureBody"),
            openStructure: t("overview.openStructure"),
            noBaselineTitle: t("overview.reportingNoBaselineTitle"),
            noBaselineBody: t("overview.reportingNoBaselineBody"),
            openBudget: t("overview.openBudget"),
            compareIncome: t("overview.decision.compareIncome"),
            compareExpense: t("overview.decision.compareExpense"),
            compareResult: t("overview.decision.compareResult"),
            approvedLabel: t("overview.decision.approvedLabel"),
            forecastLabel: t("nav.forecast"),
            outlookTitle: t("overview.decision.outlookTitle"),
            expectedResult: t("overview.decision.expectedResult"),
            varianceAgainstApprovedBudget: t("overview.decision.varianceAgainstApprovedBudget"),
            actualLabel: t("overview.decision.actualLabel"),
            actualYtdThrough: t("overview.decision.actualYtdThrough"),
            conclusionOnTrack: t("overview.decision.conclusionOnTrack"),
            conclusionAboveBudget: t("overview.decision.conclusionAboveBudget"),
            conclusionBelowBudget: t("overview.decision.conclusionBelowBudget"),
            conclusionForecastUnavailable: t("overview.decision.conclusionForecastUnavailable"),
            conclusionBudgetUnavailable: t("overview.decision.conclusionBudgetUnavailable"),
            conclusionNoConclusion: t("overview.decision.conclusionNoConclusion"),
            attentionTitle: t("overview.decision.attentionTitle"),
            attentionMissingBudget: t("overview.decision.attentionMissingBudget"),
            attentionMissingForecast: t("overview.decision.attentionMissingForecast"),
            attentionUnfavorableVariance: t("overview.decision.attentionUnfavorableVariance"),
            attentionTimingOverallocated: t("overview.decision.attentionTimingOverallocated"),
            attentionTimingAmbiguous: t("overview.decision.attentionTimingAmbiguous"),
            attentionPartialTimingTitle: t("overview.decision.attentionPartialTimingTitle"),
            attentionPartialTimingBody: t("overview.decision.attentionPartialTimingBody"),
            attentionNoStructure: t("overview.decision.attentionNoStructure"),
            driversTitle: t("overview.decision.driversTitle"),
            driversFavourable: t("overview.decision.driversFavourable"),
            driversUnfavourable: t("overview.decision.driversUnfavourable"),
            openReports: t("overview.decision.openReports"),
            expectedMovementTitle: t("overview.decision.expectedMovementTitle"),
            expectedMovementZeroTiming: t("overview.decision.expectedMovementZeroTiming"),
            expectedMovementZeroTimingAction: t("overview.decision.expectedMovementZeroTimingAction"),
            timingCoverageShort: t("overview.decision.timingCoverageShort"),
            untimedFooterTitle: t("overview.decision.untimedFooterTitle"),
            untimedFooterIncome: t("overview.decision.untimedFooterIncome"),
            untimedFooterExpense: t("overview.decision.untimedFooterExpense"),
            movementSemanticClarification: t("overview.decision.movementSemanticClarification"),
            timelineMonthPrecision: t("overview.decision.timelineMonthPrecision"),
            timelineRangePrecision: t("overview.decision.timelineRangePrecision"),
            timelineMoreEvents: t("overview.decision.timelineMoreEvents"),
            openTiming: t("overview.decision.openTiming"),
            openForecast: t("overview.openForecast"),
            openActuals: t("nav.actuals"),
            favorabilityFavorable: t("actuals.favorabilityFavorable"),
            favorabilityUnfavorable: t("actuals.favorabilityUnfavorable"),
            favorabilityOnPlan: t("actuals.favorabilityOnPlan"),
            measureUnavailable: t("overview.decision.measureUnavailable"),
          }}
        />}
        {!active && workspace.canAdmin && <FinanceDesk ctx={workspace.ctx} locale={workspace.formattingLocale} />}
        <p className="sr-only" data-finance-route={FINANCE_WORKSPACE_ROUTE_V1} />
      </SceWorkspaceChrome>
    </PageShell>
  );
}
