import type { ContextTabNavigationConfig } from "@/lib/context-tabs/types";

export type FinanceWorkspaceTabId = "overview" | "invoices" | "banking" | "planning" | "commitments" | "reporting" | "settings";

export function buildFinanceTabNavigationConfig(input: {
  showStructure: boolean;
  showReporting?: boolean;
  showBudget: boolean;
  showActuals: boolean;
  showForecast: boolean;
  showCommitments: boolean;
  showSettings: boolean;
  showInvoices?: boolean;
  labels: {
    overview: string; structure: string; reporting?: string; budget: string;
    actuals: string; forecast: string; commitments: string; settings: string;
    invoices?: string; banking?: string; planning?: string;
  };
}) {
  const root = "/dashboard/finance";
  const { labels } = input;
  const editors = [
    ...(input.showBudget ? [["budget", labels.budget]] : []),
    ...(input.showActuals ? [["actuals", labels.actuals]] : []),
    ...(input.showForecast ? [["forecast", labels.forecast]] : []),
  ];
  const plan = input.showReporting && editors.length ? "planning" : editors[0]?.[0];
  const tabRoutes = {
    overview: root, invoices: root + "/invoices", banking: root + "/banking",
    planning: plan ? root + "/" + plan : root,
    commitments: root + "/commitments", reporting: root + "/reports",
    settings: root + (input.showSettings ? "/settings" : "/structure"),
  };
  const tabs: ContextTabNavigationConfig<FinanceWorkspaceTabId>["tabs"] = [];
  function add(key: FinanceWorkspaceTabId, label: string) {
    tabs.push({key, label, placement: "primary"});
  }
  add("overview", labels.overview);
  if (input.showInvoices) {
    add("invoices", labels.invoices ?? "Invoices");
    add("banking", labels.banking ?? "Banking");
  }
  if (plan) add("planning", labels.planning ?? editors[0][1]);
  if (input.showCommitments) add("commitments", labels.commitments);
  if (input.showReporting) add("reporting", labels.reporting ?? "Reports");
  if (input.showSettings || input.showStructure) add("settings", labels.settings);
  function resolveActiveTabFromPathname(path: string, visible: readonly FinanceWorkspaceTabId[]) {
    const part = path.split("/")[3];
    const key: FinanceWorkspaceTabId =
      ["budget","forecast","actuals","planning"].includes(part) ? "planning" :
      ["settings","structure"].includes(part) ? "settings" :
      ["reports","publishing","income_statement"].includes(part) ? "reporting" :
      part === "banking" || part === "invoices" || part === "commitments" ? part : "overview";
    return visible.includes(key) ? key : "overview";
  }
  return { contextKind: "FINANCE_WORKSPACE", defaultTab: "overview" as const,
    tabs, tabRoutes, resolveActiveTabFromPathname, editors };
}
