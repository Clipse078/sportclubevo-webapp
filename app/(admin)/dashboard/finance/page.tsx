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
import { financeWorkspaceHref, normalizeFinanceHubQuery, resolveFinanceHubWork, type FinanceHubWork } from "@/lib/finance/navigation/finance-hub-route";

const planningIds: FinanceHubWork[] = ["planning","budget","actuals","forecast","commitments"];
function FinanceWorkspaceTabsInline({actions,active,yearId,workspace,t}:{
  yearId?:string;
  actions:Array<{id:FinanceHubWork;label:string}>;
  active?:{id:FinanceHubWork};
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
          {primary.map(a=><Link key={a.id} prefetch={false} aria-current={(active?.id===a.id||(inPlan&&a.id===plans[0]?.id)||(a.id==="invoices"&&["invoice","fees"].includes(active?.id??"")))?"page":undefined} href={financeWorkspaceHref(a.id,new URLSearchParams(yearId?{yearId}:{}),true)}>{a.label}</Link>)}
          {!plans.length&&workspace.showReportingNav&&<Link href={"/dashboard/finance/reports"+period}>{t("nav.reports")}</Link>}
          {(workspace.canAdmin || workspace.canStructure || workspace.canPolicyManage) && <Link className={styles.gear} href="/dashboard/finance/settings" aria-label={t("nav.structure_settings")} title={t("nav.structure_settings")}><Settings size={19} aria-hidden/></Link>}
        </nav>
  );
}

export const dynamic = "force-dynamic";

export default async function FinanceOverviewPage({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}) {
  const query=normalizeFinanceHubQuery(await searchParams);
  const {work,yearId}=query;
  const [t, workspace] = await Promise.all([getTranslations("Finance"), loadFinanceWorkspaceContext()]);

  const labels = invoiceLabels(workspace.formattingLocale);
  const copy = labels.create;
  const actions: Array<{id:FinanceHubWork;label:string;enabled:boolean}> = [
    {id:"fees",label:labels.fees,enabled:workspace.canAdmin},
    {id:"invoice",label:copy,enabled:workspace.canAdmin},
    {id:"invoices",label:t("overview.decision.invoicesLink"),enabled:workspace.canAdmin},
    {id:"banking",label:t("financeHub.banking"),enabled:workspace.canAdmin},
    {id:"budget",label:t("nav.budget"),enabled:workspace.showBudgetNav},
    {id:"actuals",label:t("nav.actuals"),enabled:workspace.showActualsNav},
    {id:"forecast",label:t("nav.forecast"),enabled:workspace.showForecastNav},
    {id:"commitments",label:t("nav.commitments"),enabled:workspace.showCommitmentsNav},
    {id:"planning",label:t("financeHub.planning"),enabled:workspace.showReportingNav&&(workspace.showBudgetNav||workspace.showActualsNav||workspace.showForecastNav)},
  ];
  const available=actions.filter(a=>a.enabled);
  const activeId=resolveFinanceHubWork(work,available.map(a=>a.id));
  const active=available.find(a=>a.id===activeId);
  const register=activeId==="invoices"&&(query.register==="customers"||query.register==="suppliers")?query.register:undefined;

  // Resolve an eligible view before any domain-specific read. A denied or unknown
  // bookmark renders the ordinary overview, not a blank page or a forbidden view.
  const currentYearId=workspace.snapshot.configuration?.currentFinanceYearId;
  const [feeYear, decisionModel] = await Promise.all([
    workspace.canAdmin && (!active || activeId==="fees") && currentYearId
      ? prisma.financeYear.findFirst({
        where:{tenantId:workspace.ctx.tenantId,id:currentYearId,archivedAt:null,status:"ACTIVE"},
        select:{name:true},
      }) : null,
    !active ? loadFinanceOverviewDecisionIntelligenceReadModel(prisma,workspace.ctx,{
      financeYearId:yearId??null,
      includeTrends:true,
      includeDraftTotals:workspace.showBudgetNav,
      trendDay:localDay(new Date(),workspace.tenant.timezone),
      forecastingCapabilityEnabled:workspace.enabledCapabilities.has("FORECASTING"),
      reportingCapabilityEnabled:workspace.enabledCapabilities.has("REPORTING"),
      canBudgetManage:workspace.canBudgetManage,
      canStructure:workspace.canStructure,
    }) : null,
  ]);
  const serialized = decisionModel && serializeFinanceOverviewDecisionIntelligenceReadModel(decisionModel);
  const params = Promise.resolve(query);
  const season = feeYear?.name ?? "";
  const views: Record<FinanceHubWork,React.ReactNode> = {
    fees: feeYear ? <ClubInvoicesPage inline memberSeason={season} searchParams={Promise.resolve({compose:"invoice",recipient:query.recipient})}/> :
      <section className="rounded-2xl border border-[var(--border)] p-5">
        <h2 className="font-semibold">{t("overview.reportingNoFinanceYearTitle")}</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">{t("financeHub.feesNeedCurrentYear")}</p>
        <Link prefetch={false} className="mt-3 inline-flex min-h-11 items-center font-semibold text-[var(--sce-accent)]" href="/dashboard/finance/settings">{t("nav.structure_settings")}</Link>
      </section>,
    invoice:<ClubInvoicesPage inline searchParams={Promise.resolve({compose:"invoice",recipient:query.recipient})}/>,
    invoices:<ClubInvoicesPage inline searchParams={Promise.resolve({register,recipient:query.recipient,compose:query.compose})}/>,
    banking:<BankingPage inline/>,
    budget:<FinanceBudgetPage inline searchParams={params}/>,
    actuals:<FinanceActualsPage inline searchParams={params}/>,
    forecast:<FinanceForecastPage inline searchParams={params}/>,
    commitments:<FinanceCommitmentsPage inline searchParams={params}/>,
    planning:<PlanningPage inline searchParams={params}/>,
  };
  return (
    <PageShell>
      <SceWorkspaceChrome
        className={styles.overview}
      >
        <FinanceWorkspaceTabsInline actions={available} active={active} yearId={yearId} workspace={workspace} t={t} />
        {!active && <h1 className={styles.displayTitle}>{t("nav.overview")}</h1>}
        {workspace.canAdmin && !active && <InvoiceChoices locale={workspace.formattingLocale} ctx={workspace.ctx} season={season}/>}
        {active && <section data-view={active.id} key={active.id} className={styles.inlineWork}>
          <header><h1 className={styles.displayTitle}>{register?t(register==="customers"?"financeHub.customers":"financeHub.suppliers"):active.label}</h1>{workspace.canStructure&&["planning","budget","actuals","forecast"].includes(active.id)&&<Link className="ms-auto me-4" href="/dashboard/finance/structure" prefetch={false}>{t("financeHub.accounts")}</Link>}{workspace.canStructure&&active.id==="planning"&&<a className={styles.addLine} href="#new-plan-line">{workspace.formattingLocale.startsWith("de")?"+ Unterposition":"+ Add line"}</a>}</header>
          {planningIds.includes(active.id)&&<div className={styles.switches}>
            {planningIds.map(id=>available.find(a=>a.id===id)).map(item=>item&&<Link key={item.id} prefetch={false} aria-current={active.id===item.id?"page":undefined}
              href={"/dashboard/finance?work="+item.id+(yearId?"&yearId="+encodeURIComponent(yearId):"")+"#finance-work"}>
              {item.id==="planning"?(({de:"Vergleich",en:"Compare",fr:"Comparatif",it:"Confronto"} as Record<string,string>)[workspace.formattingLocale.slice(0,2)]??"Compare"):item.label}</Link>)}
            {workspace.showReportingNav&&<Link prefetch={false} href={"/dashboard/finance/reports"+(yearId?"?yearId="+encodeURIComponent(yearId):"")}>{t("nav.reports")}</Link>}
          </div>}
          {workspace.canAdmin&&["fees","invoice","invoices"].includes(active.id)&&<nav className={styles.switches} aria-label={labels.title}>
            {["invoices","fees","invoice"].map(id=>available.find(a=>a.id===id)).map(a=>a&&<Link key={a.id} prefetch={false} aria-current={active.id===a.id&&!register?"page":undefined} href={financeWorkspaceHref(a.id,new URLSearchParams(),true)}>{a.id==="invoice"?labels.other:a.label}</Link>)}
            <Link prefetch={false} aria-current={register==="customers"?"page":undefined} href={financeWorkspaceHref("invoices",new URLSearchParams({register:"customers"}),true)}>{t("financeHub.customers")}</Link>
            <Link prefetch={false} aria-current={register==="suppliers"?"page":undefined} href={financeWorkspaceHref("invoices",new URLSearchParams({register:"suppliers"}),true)}>{t("financeHub.suppliers")}</Link>
          </nav>}
          {views[active.id]}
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
