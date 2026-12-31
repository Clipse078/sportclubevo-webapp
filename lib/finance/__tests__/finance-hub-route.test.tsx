// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";
import { financeWorkspaceHref, normalizeFinanceHubQuery, resolveFinanceHubWork } from "../navigation/finance-hub-route";

const mock=vi.hoisted(()=>({
  workspace:vi.fn(),
  decision:vi.fn(),
  year:vi.fn(),
  invoice:vi.fn(),
  actuals:vi.fn(),
  commitments:vi.fn(),
  loaded:new Set<string>(),
}));
vi.mock("next-intl/server",()=>({getTranslations:async()=> (key:string)=>key}));
vi.mock("next/link",()=>({default:({children,href,...props}:React.AnchorHTMLAttributes<HTMLAnchorElement> & {prefetch?:boolean})=>{
  const {prefetch:_prefetch,...rest}=props;
  return <a href={href} {...rest}>{children}</a>;
}}));
vi.mock("@/lib/finance/server/finance-page-context",()=>({loadFinanceWorkspaceContext:mock.workspace}));
vi.mock("@/lib/finance/services/finance-overview-decision-intelligence-query-service",()=>({loadFinanceOverviewDecisionIntelligenceReadModel:mock.decision}));
vi.mock("@/lib/finance/presentation/serialize-finance-overview-decision-intelligence-read-model",()=>({serializeFinanceOverviewDecisionIntelligenceReadModel:(data:unknown)=>data}));
vi.mock("@/lib/db/prisma",()=>({prisma:{financeYear:{findFirst:mock.year}}}));
vi.mock("@/components/ui/page",()=>({PageShell:({children}:{children:React.ReactNode})=><main>{children}</main>}));
vi.mock("@/components/sce/workspace/SceWorkspaceChrome",()=>({SceWorkspaceChrome:({children}:{children:React.ReactNode})=><section>{children}</section>}));
vi.mock("@/components/admin/finance/FinanceOverviewPanel",()=>({FinanceOverviewPanel:()=><div data-testid="overview-model"/>}));
vi.mock("@/components/admin/finance/FinanceDesk",()=>({default:()=>null}));
vi.mock("@/app/(admin)/dashboard/finance/InvoiceChoices",()=>({
  default:()=>null, invoiceLabels:()=>({fees:"Mitgliederbeiträge",create:"Rechnung erstellen",other:"Weitere Rechnungen",title:"Rechnungen"}),
}));
vi.mock("@/app/(admin)/dashboard/finance/invoices/WorkspaceView",()=>{mock.loaded.add("invoice");return {ClubInvoicesPage:(props:unknown)=>{mock.invoice(props);return <div data-testid="invoice-view"/>;}};});
vi.mock("@/app/(admin)/dashboard/finance/actuals/WorkspaceView",()=>{mock.loaded.add("actuals");return {FinanceActualsPage:(props:unknown)=>{mock.actuals(props);return <div data-testid="actuals-view"/>;}};});
vi.mock("@/app/(admin)/dashboard/finance/commitments/WorkspaceView",()=>{mock.loaded.add("commitments");return {FinanceCommitmentsPage:(props:unknown)=>{mock.commitments(props);return <div data-testid="commitments-view"/>;}};});
vi.mock("@/app/(admin)/dashboard/finance/banking/WorkspaceView",()=>{mock.loaded.add("banking");return {BankingPage:()=>null};});
vi.mock("@/app/(admin)/dashboard/finance/budget/WorkspaceView",()=>{mock.loaded.add("budget");return {FinanceBudgetPage:()=>null};});
vi.mock("@/app/(admin)/dashboard/finance/forecast/WorkspaceView",()=>{mock.loaded.add("forecast");return {FinanceForecastPage:()=>null};});
vi.mock("@/app/(admin)/dashboard/finance/planning/WorkspaceView",()=>{mock.loaded.add("planning");return {PlanningPage:()=>null};});

import FinanceOverviewPage from "@/app/(admin)/dashboard/finance/page";

function workspace(admin=false){
  return {
    canAdmin:admin, canStructure:admin, showBudgetNav:false, showActualsNav:true,
    showForecastNav:false, showReportingNav:false, showCommitmentsNav:true,
    canBudgetManage:false, enabledCapabilities:new Set(), formattingLocale:"de-CH",
    ctx:{tenantId:"test-tenant"}, tenant:{timezone:"Europe/Zurich"},
    snapshot:{configuration:{currentFinanceYearId:"year-current"}},
  };
}
const mount=async(query:Record<string,string|string[]|undefined>)=>render(await FinanceOverviewPage({searchParams:Promise.resolve(query)}));

beforeEach(()=>{
  vi.clearAllMocks();
  mock.workspace.mockResolvedValue(workspace());
  mock.decision.mockResolvedValue({management:{financeYearName:"2026"}});
  mock.year.mockResolvedValue(null);
});

describe("Finance hub route authority and URL continuity",()=>{
  it("only resolves currently enabled work and normalizes ambiguous or excessive queries",()=>{
    expect(resolveFinanceHubWork("budget",["actuals"])).toBeNull();
    expect(resolveFinanceHubWork("actuals",["actuals"])).toBe("actuals");
    expect(normalizeFinanceHubQuery({work:["budget","actuals"],yearId:"y",q:"x".repeat(251),unknown:"z"})).toEqual({yearId:"y"});
  });
  it("keeps embedded period and search navigation in the hub; legacy path still works",()=>{
    const params=new URLSearchParams({yearId:"fy 1",mode:"month",periodStart:"0",periodEnd:"2",work:"banking",unknown:"drop"});
    expect(financeWorkspaceHref("actuals",params,true)).toBe("/dashboard/finance?work=actuals&yearId=fy+1&mode=month&periodStart=0&periodEnd=2#finance-work");
    expect(financeWorkspaceHref("actuals",params,false)).toBe("/dashboard/finance/actuals?yearId=fy+1&mode=month&periodStart=0&periodEnd=2");
    expect(financeWorkspaceHref("commitments",new URLSearchParams("page=2&q=Ball%20%26%20Netz&page=3"),true)).toBe("/dashboard/finance?work=commitments&q=Ball+%26+Netz#finance-work");
  });
  it("denied/unknown bookmarks load the permitted overview, not a blank or private page",async()=>{
    await mount({work:"banking",yearId:"requested-year"});
    expect(screen.getByTestId("overview-model")).toBeInTheDocument();
    expect(mock.decision).toHaveBeenCalledWith(expect.anything(),expect.anything(),expect.objectContaining({financeYearId:"requested-year"}));
    expect(mock.invoice).not.toHaveBeenCalled();
    expect(mock.year).not.toHaveBeenCalled();
    expect(mock.loaded.size).toBe(0);
  });
  it("only mounts the allowed actuals editor and forwards its whole period",async()=>{
    await mount({work:"actuals",yearId:"y",mode:"month",periodStart:"1",periodEnd:"3"});
    expect(screen.getByTestId("actuals-view")).toBeInTheDocument();
    expect(mock.loaded.has("actuals")).toBe(true);
    expect(mock.loaded.has("banking")).toBe(false);
    await expect(mock.actuals.mock.calls[0][0].searchParams).resolves.toMatchObject({yearId:"y",mode:"month",periodStart:"1",periodEnd:"3"});
    expect(mock.decision).not.toHaveBeenCalled();
    expect(mock.year).not.toHaveBeenCalled();
  });
  it("keeps commitments pagination and filters instead of loading overview",async()=>{
    await mount({work:"commitments",page:"3",q:"Material",lifecycle:"ACTIVE"});
    expect(screen.getByTestId("commitments-view")).toBeInTheDocument();
    await expect(mock.commitments.mock.calls[0][0].searchParams).resolves.toMatchObject({page:"3",q:"Material",lifecycle:"ACTIVE"});
    expect(mock.decision).not.toHaveBeenCalled();
  });
  it("does not open an unlabelled fee composer if the configured year is unavailable",async()=>{
    mock.workspace.mockResolvedValue(workspace(true));
    await mount({work:"fees",yearId:"historical"});
    expect(screen.getByText("financeHub.feesNeedCurrentYear")).toBeInTheDocument();
    expect(mock.year).toHaveBeenCalledWith({where:{tenantId:"test-tenant",id:"year-current",archivedAt:null,status:"ACTIVE"},select:{name:true}});
    expect(mock.invoice).not.toHaveBeenCalled();
    expect(mock.decision).not.toHaveBeenCalled();
  });
  it("uses the explicitly configured active year for fees and skips the overview",async()=>{
    mock.workspace.mockResolvedValue(workspace(true));
    mock.year.mockResolvedValue({name:"2026/27"});
    await mount({work:"fees"});
    expect(screen.getByTestId("invoice-view")).toBeInTheDocument();
    expect(mock.invoice.mock.calls[0][0]).toMatchObject({inline:true,memberSeason:"2026/27"});
    expect(mock.decision).not.toHaveBeenCalled();
  });
  it("keeps the customer register in the single workspace and marks the selected tab",async()=>{
    mock.workspace.mockResolvedValue(workspace(true));
    await mount({work:"invoices",register:"customers"});
    expect(screen.getByTestId("invoice-view")).toBeInTheDocument();
    expect(screen.getByRole("link",{name:"financeHub.customers"})).toHaveAttribute("aria-current","page");
    await expect(mock.invoice.mock.calls[0][0].searchParams).resolves.toMatchObject({register:"customers"});
    expect(mock.decision).not.toHaveBeenCalled();
    expect(mock.year).not.toHaveBeenCalled();
  });
});
