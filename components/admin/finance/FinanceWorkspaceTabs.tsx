"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import bar from "./overview.module.css";
import s from "./planning.module.css";
import SceContextTabs from "@/components/sce/context-tabs/SceContextTabs";
import { SceContextTabProvider } from "@/lib/context-tabs/use-context-detail-tab";
import {
  buildFinanceTabNavigationConfig,
  type FinanceWorkspaceTabId,
} from "@/lib/finance/finance-tab-config";

type FinanceWorkspaceTabsProps = {
  showInvoices?: boolean;
  showStructure: boolean;
  showReporting: boolean;
  showBudget: boolean;
  showActuals: boolean;
  showForecast: boolean;
  showCommitments: boolean;
  showSettings: boolean;
  labels: {
    overview: string;
    structure: string;
    reporting: string;
    budget: string;
    actuals: string;
    forecast: string;
    commitments: string;
    settings: string;
  };
  ariaLabel: string;
};

export function FinanceWorkspaceTabs({
  showInvoices,
  showStructure,
  showReporting,
  showBudget,
  showActuals,
  showForecast,
  showCommitments,
  showSettings,
  labels,
  ariaLabel,
}: FinanceWorkspaceTabsProps) {
  const path = usePathname();
  const params=useSearchParams();
  const register=params?.get("register");
  const year = params?.get("yearId");
  const period = year ? "?yearId=" + encodeURIComponent(year) : "";
  const t = useTranslations("Finance.financeHub");
  const config = buildFinanceTabNavigationConfig({
    showStructure,
    showReporting,
    showBudget,
    showActuals,
    showForecast,
    showCommitments,
    showSettings,
    showInvoices,
    labels: { ...labels, invoices:t("invoices"), banking:t("banking"),
      planning:t("planning"), commitments:t("expenses"), settings:t("settings") },
  });
  if (period) {
    for (const key of ["planning","commitments","reporting"] as const) {
      if (config.tabs.some(tab=>tab.key===key)) config.tabRoutes[key]+=period;
    }
  }
  const section = config.resolveActiveTabFromPathname(path, config.tabs.map(x=>x.key));
  const secondary = section === "planning"
    ? [...(showReporting ? [["planning", t("comparison")]] : []), ...config.editors]
    : section === "settings" && showStructure
      ? [["settings", labels.settings], ["structure", t("accounts")]] : [];


  return (
    <SceContextTabProvider config={config}>
      {(register==="customers"||register==="suppliers"||section==="reporting"||section==="settings") ? (
        <nav className={bar.oneBar} aria-label={ariaLabel} data-testid="finance-workspace-tabs">
          <Link href={"/dashboard/finance"+period}>{labels.overview}</Link>
          {showInvoices && <><Link href="/dashboard/finance?work=invoices#finance-work" aria-current={register?"true":undefined}>{t("invoices")}</Link>
          <Link href="/dashboard/finance?work=banking#finance-work">{t("banking")}</Link></>}
          {(showBudget||showActuals||showForecast)&&<Link href={"/dashboard/finance?work="+(showReporting?"planning":showBudget?"budget":showActuals?"actuals":"forecast")+(period?period.replace("?","&"):"")+"#finance-work"}>{t("planning")}</Link>}
          {showCommitments&&<Link href={"/dashboard/finance?work=commitments"+period.replace("?","&")+"#finance-work"}>{labels.commitments}</Link>}
          <details><summary>Mehr</summary><div>{showReporting&&<Link href={"/dashboard/finance/reports"+period}>{labels.reporting}</Link>}
          {showSettings&&<Link href="/dashboard/finance/settings">{labels.settings}</Link>}
          {showStructure&&<Link href="/dashboard/finance/structure">{t("accounts")}</Link>}</div></details>
        </nav>
      ) : (<SceContextTabs<FinanceWorkspaceTabId>
        config={config}
        ariaLabel={ariaLabel}
        testId="finance-workspace-tabs"
        idPrefix="finance-tab"
      />)}
      {showInvoices && (section==="invoices" || section==="commitments") && (
        <nav className={s.subnav} aria-label="Nebenbücher">
          {section==="commitments" && <Link href={"/dashboard/finance/commitments"+period} aria-current="page">{labels.commitments}</Link>}
          {section==="invoices" && <Link href="/dashboard/finance/invoices" aria-current={!register?"page":undefined}>Rechnungen</Link>}
          <Link href="/dashboard/finance/invoices?register=customers" aria-current={register==="customers"?"page":undefined}>Debitoren</Link>
          <Link href="/dashboard/finance/invoices?register=suppliers" aria-current={register==="suppliers"?"page":undefined}>Kreditoren</Link>
        </nav>
      )}
      {secondary.length > 1 && (
        <nav className={s.subnav} aria-label={t(section === "planning" ? "planning" : "settings")}>
          {secondary.map(([key,label]) => (
            <Link key={key} href={"/dashboard/finance/"+key+(section==="planning" ? period : "")}
              aria-current={path.split("/")[3] === key ? "page" : undefined}>{label}</Link>
          ))}
        </nav>
      )}
    </SceContextTabProvider>
  );
}
