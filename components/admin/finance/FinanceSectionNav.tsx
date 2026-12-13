import { getTranslations } from "next-intl/server";
import { loadFinanceWorkspaceContext } from "@/lib/finance/server/finance-page-context";
import { FinanceWorkspaceTabs } from "./FinanceWorkspaceTabs";

export async function FinanceSectionNav({workspace}: {
  workspace?: Awaited<ReturnType<typeof loadFinanceWorkspaceContext>>
}) {
  workspace ??= await loadFinanceWorkspaceContext();
  const t = await getTranslations("Finance");
  return (<FinanceWorkspaceTabs
            showInvoices={workspace.canAdmin}
            showStructure={workspace.canStructure}
            showReporting={workspace.showReportingNav}
            showBudget={workspace.showBudgetNav}
            showActuals={workspace.showActualsNav}
            showForecast={workspace.showForecastNav}
            showCommitments={workspace.showCommitmentsNav}
            showSettings={workspace.canAdmin || workspace.canStructure}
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
          />);
}
