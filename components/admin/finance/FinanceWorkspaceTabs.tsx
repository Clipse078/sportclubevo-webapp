"use client";

import { Settings } from "lucide-react";
import { financeWorkspaceHref } from "@/lib/finance/navigation/finance-hub-route";
import Link from "@/components/sce/navigation/IntentLink";
import { usePathname, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import bar from "./financeWorkspaceChrome.module.css";
import s from "./financeTabs.module.css";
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
  const periodQuery = new URLSearchParams(year ? {yearId:year} : {});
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
          <Link className={bar.brand} href="/dashboard"><b>S</b> SportClubEvo <span>/ {labels.overview==="Übersicht"?"Finanzen":"Finance"}</span></Link>
          <Link href={"/dashboard/finance"+period}>{labels.overview}</Link>
          {showInvoices && <><Link href={financeWorkspaceHref("invoices",periodQuery,true)} aria-current={register?"page":undefined}>{t("invoices")}</Link>
          <Link href={financeWorkspaceHref("banking",periodQuery,true)}>{t("banking")}</Link></>}
          {(showBudget||showActuals||showForecast)&&<Link href={financeWorkspaceHref(showReporting?"planning":showBudget?"budget":showActuals?"actuals":"forecast",periodQuery,true)}>{t("planning")}</Link>}
          {showCommitments&&<Link href={financeWorkspaceHref("commitments",periodQuery,true)}>{labels.commitments}</Link>}
          {showReporting&&<Link href={config.tabRoutes.reporting} aria-current={section==="reporting"?"page":undefined}>{labels.reporting}</Link>}
          {(showSettings||showStructure)&&<Link className={bar.gear} aria-label={labels.settings} title={labels.settings} aria-current={section==="settings"?"page":undefined} href="/dashboard/finance/settings"><Settings size={19} aria-hidden/></Link>}
        </nav>
      ) : (<SceContextTabs<FinanceWorkspaceTabId>
        config={config}
        ariaLabel={ariaLabel}
        testId="finance-workspace-tabs"
        idPrefix="finance-tab"
      />)}
      {section==="reporting"&&(showBudget||showActuals||showForecast)&&<nav className={bar.switches} aria-label={t("planning")}>
        {[[showBudget||showActuals||showForecast,"planning",t("comparison")],[showBudget,"budget",labels.budget],[showActuals,"actuals",labels.actuals],[showForecast,"forecast",labels.forecast]].map(([visible,id,label])=>visible?<Link key={String(id)} prefetch={false} href={"/dashboard/finance?work="+id+period.replace("?","&")+"#finance-work"}>{label}</Link>:null)}
      </nav>}
      {showInvoices && (section==="invoices" || section==="commitments") && (
        <nav className={bar.switches} aria-label="Nebenbücher">
          {section==="commitments" && <Link href={"/dashboard/finance/commitments"+period} aria-current="page">{labels.commitments}</Link>}
          {section==="invoices" && <Link href={financeWorkspaceHref("invoices",periodQuery,true)} aria-current={!register?"page":undefined}>{t("invoices")}</Link>}
          <Link href="/dashboard/finance/invoices?register=customers" aria-current={register==="customers"?"page":undefined}>{t("customers")}</Link>
          <Link href="/dashboard/finance/invoices?register=suppliers" aria-current={register==="suppliers"?"page":undefined}>{t("suppliers")}</Link>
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
