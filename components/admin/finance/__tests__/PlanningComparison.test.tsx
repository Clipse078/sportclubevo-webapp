// @vitest-environment jsdom
import { expect, it } from "vitest";
import { fireEvent, render, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { PlanningComparison } from "../PlanningComparison";
import messages from "@/messages/de.json";
import { buildFinanceTabNavigationConfig } from "@/lib/finance/finance-tab-config";
import type { SerializedFinanceManagementPnlReadModel as Model } from "@/lib/finance/presentation/serialize-management-pnl-read-model";

it("groups existing routes and limits invoice and comparison access",()=>{
  const props={showReporting:true,showBudget:true,showForecast:true,showActuals:true,
    showCommitments:true,showSettings:true,showStructure:true,showInvoices:true,
    labels:{overview:"O",structure:"S",budget:"B",actuals:"A",forecast:"F",commitments:"C",settings:"E"}};
  const config=buildFinanceTabNavigationConfig(props);
  const keys=config.tabs.map(t=>t.key);
  expect(keys).toEqual(["overview","invoices","banking","planning","commitments","reporting","settings"]);
  expect(config.resolveActiveTabFromPathname("/dashboard/finance/forecast/scenarios",keys)).toBe("planning");
  expect(config.resolveActiveTabFromPathname("/dashboard/finance/structure",keys)).toBe("settings");
  const limited=buildFinanceTabNavigationConfig({...props,showInvoices:false,showReporting:false,showBudget:false});
  expect(limited.tabRoutes.planning).toBe("/dashboard/finance/actuals");
  expect(limited.tabs.map(t=>t.key)).toEqual(["overview","planning","commitments","settings"]);
});

it("distinguishes missing measures from zero, reverses expense impact and expands accounts",()=>{
  const cell=(amountMinor:number)=>({amountMinor,availability:"AVAILABLE"});
  const measures={approvedBudget:cell(10000),actual:cell(0),currentForecast:cell(11500)};
  const model={...measures,financeYearName:"2026",financeYearId:"fy",baseCurrency:"CHF",
    sourceVisibility:{approvedBudget:true,actual:true,currentForecast:true},
    incomeSection:{semantic:"INCOME",sectionTotal:measures,nodes:[]},
    expenseSection:{semantic:"EXPENSE",sectionTotal:measures,nodes:[{...measures,kind:"account",name:"Platz",accountId:"a"}]},
    managementResult:measures} as unknown as Model;
  const view=()=> <NextIntlClientProvider locale="de" messages={messages}>
    <PlanningComparison model={model} locale="de-CH"/></NextIntlClientProvider>;
  const ui=render(view());
  expect(within(ui.getByRole("table")).getAllByText("0.00")).toHaveLength(4);
  expect(ui.getAllByText("0.00")).toHaveLength(5); // also the newly visible result strip
  expect(ui.container.querySelector('[data-tone="bad"]')?.textContent).toBe("+15.00");
  fireEvent.click(ui.getByText("Ausgaben"));
  expect(ui.queryByText("Platz")).toBeNull();
  fireEvent.click(ui.getByText("Alle öffnen"));
  expect(ui.getByText("Platz").getAttribute("href")).toContain("yearId=fy&account=a");
  model.sourceVisibility.currentForecast=false;
  ui.rerender(view());
  expect(ui.queryByText("115.00")).toBeNull();
  expect(ui.queryByText("+15.00")).toBeNull();
});
