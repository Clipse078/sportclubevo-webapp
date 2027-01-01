// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { BudgetSection } from "../FinanceBudgetWorkspacePanel";
import type { BudgetWorkspaceSnapshot } from "@/lib/finance/budget/budget-presentation";
import { formatBudgetPlanningMinor } from "@/lib/finance/budget/budget-amount-presentation";

vi.mock("next-intl",()=>({useTranslations:()=> (key:string,params?:{account?:string;count?:number})=>key==="plannedAmountLabel"?"Plan "+params?.account:key==="archivedAccount"?"Archiviert":key==="moreAccounts"?"Mehr "+params?.count:key}));
vi.mock("@/app/(admin)/dashboard/finance/budget/actions",()=>({
  approveBudgetAction:vi.fn(),createAnnualBudgetAction:vi.fn(),saveBudgetLineAction:vi.fn(),
  readPlan:vi.fn(),savePlan:vi.fn(),readSeasonFundingPlanningContext:vi.fn(),reviewSeasonFundingAction:vi.fn(),
  readFundingAttributionAction:vi.fn(),assignFundingAttributionAction:vi.fn(),
  readCrossYearFundingOptions:vi.fn(),readCrossYearFundingContexts:vi.fn(),
  evaluateCrossYearFundingScenario:vi.fn(),startWorkingRevisionAction:vi.fn(),
}));
afterEach(cleanup);
const rows:BudgetWorkspaceSnapshot["rows"]=Array.from({length:26},(_,i)=>({
  accountId:"a"+i,accountName:"Konto "+i,reportingGroupName:"Synthetic group",semantic:"EXPENSE",
  lifecycle:i===0?"ARCHIVED":"ACTIVE",lineId:i===1?null:"line"+i,amountMinor:i===1?null:123456+i,
}));
const edit=vi.fn(),persist=vi.fn();
const props={title:"Ausgaben",rows,currency:"CHF",formattingLocale:"de-CH",draftAmounts:{},lineErrors:{},onLocalDraftChange:edit,onPersist:persist};

it("renders identical complete read-only currency values without editable controls, while retaining paging and edit behavior",()=>{
  const {rerender}=render(<BudgetSection {...props} readOnly/>);
  const first=screen.getByRole("row",{name:/Konto 0/});
  expect(first.textContent).toContain("Archiviert");
  expect(first.textContent).toContain(formatBudgetPlanningMinor(123456,"CHF","de-CH"));
  expect(screen.getByRole("row",{name:/Konto 1 Synthetic group/}).textContent).toContain("—");
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.queryByRole("row",{name:/Konto 25 Synthetic group/})).toBeNull();
  fireEvent.click(screen.getByRole("button",{name:"Mehr 1"}));
  expect(screen.getByRole("row",{name:/Konto 25 Synthetic group/})).toBeTruthy();
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(edit).not.toHaveBeenCalled();expect(persist).not.toHaveBeenCalled();
  rerender(<BudgetSection {...props} rows={rows.slice(0,2)} readOnly={false}/>);
  const input=within(screen.getByRole("row",{name:/Konto 1 Synthetic group/})).getByRole("textbox",{name:"Plan Konto 1"});
  fireEvent.focus(input);fireEvent.change(input,{target:{value:"82"}});fireEvent.blur(input);
  expect(edit).toHaveBeenCalledWith("a1",8200);expect(persist).toHaveBeenCalledWith("a1",8200);
});
