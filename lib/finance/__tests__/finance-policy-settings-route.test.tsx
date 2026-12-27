// @vitest-environment jsdom
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { canManageFinanceCommitmentPolicy } from "@/lib/finance/commitment/finance-commitment-authorization";
import { financeEffectiveAccess } from "@/lib/finance/finance-effective-access";

const mock = vi.hoisted(() => ({
  workspace:vi.fn(), bank:vi.fn(), appearance:vi.fn(), years:vi.fn(),
  policy:vi.fn(), configuration:vi.fn(), panel:vi.fn(), policySection:vi.fn(),
  path:"/dashboard/finance/settings",
}));
vi.mock("next/navigation",()=>({
  notFound:()=>{throw new Error("NOT_FOUND");},
  usePathname:()=>mock.path,
  useSearchParams:()=>new URLSearchParams("yearId=year-test"),
}));
vi.mock("next-intl/server",()=>({getTranslations:async()=> (key:string)=>key}));
vi.mock("next-intl",()=>({useTranslations:()=> (key:string)=>key}));
vi.mock("next/link",()=>({default:({children,href,prefetch,...props}:React.AnchorHTMLAttributes<HTMLAnchorElement>&{prefetch?:boolean})=>{
  void prefetch; return <a href={href} {...props}>{children}</a>;
}}));
vi.mock("@/lib/finance/server/finance-page-context",()=>({loadFinanceWorkspaceContext:mock.workspace}));
vi.mock("@/app/(admin)/dashboard/finance/invoices/BankSetup",()=>({BankSetup:()=> <div data-testid="bank-setup"/>}));
vi.mock("@/lib/finance/invoicing/appearance",()=>({invoiceAppearance:mock.appearance}));
vi.mock("@/lib/finance/services/finance-year-service",()=>({listFinanceYearsForSettings:mock.years}));
vi.mock("@/lib/db/prisma",()=>({prisma:{
  clubInvoiceProfile:{findUnique:mock.bank},
  financeCommitmentApprovalPolicy:{findUnique:mock.policy},
  financeConfiguration:{findUnique:mock.configuration},
}}));
vi.mock("@/components/ui/page",()=>({PageShell:({children}:{children:React.ReactNode})=><main>{children}</main>}));
vi.mock("@/components/sce/workspace/SceWorkspaceChrome",()=>({SceWorkspaceChrome:({children,contextTabs}:{children:React.ReactNode;contextTabs:React.ReactNode})=><section>{contextTabs}{children}</section>}));
vi.mock("@/components/admin/finance/FinanceSettingsPanel",()=>({FinanceSettingsPanel:(props:unknown)=>{mock.panel(props);return <div data-testid="admin-panel"/>;}}));
vi.mock("@/components/admin/finance/commitment/FinanceCommitmentApprovalPolicySettingsSection",()=>({
  FinanceCommitmentApprovalPolicySettingsSection:(props:unknown)=>{mock.policySection(props);return <div data-testid="policy-section"/>;},
}));
vi.mock("@/components/sce/context-tabs/SceContextTabs",()=>({default:()=>null}));
vi.mock("@/lib/context-tabs/use-context-detail-tab",()=>({SceContextTabProvider:({children}:{children:React.ReactNode})=><>{children}</>}));

import FinanceSettingsPage from "@/app/(admin)/dashboard/finance/settings/page";
import { FinanceWorkspaceTabs } from "@/components/admin/finance/FinanceWorkspaceTabs";

function setWorkspace(keys: string[], denied: string[] = []) {
  const access=financeEffectiveAccess({tenant:keys,denied:new Set(denied)});
  const ctx={
    tenantId:"tenant-test",userId:"fictional",
    permissionKeys:new Set(keys.filter(k=>!denied.includes(k))),
    deniedPermissionKeys:new Set(denied),
  };
  mock.workspace.mockResolvedValue({
    ctx,canAdmin:access.invoices,canStructure:access.structure,
    canPolicyManage:canManageFinanceCommitmentPolicy(ctx),
    enabledCapabilities:new Set(),showReportingNav:true,showCommitmentsNav:false,
    tenant:{name:"Fiktiver Verein"},snapshot:{configuration:{baseCurrency:"CHF",setupStatus:"CONFIGURED"}},
  });
}
beforeEach(()=>{
  vi.clearAllMocks();
  mock.path="/dashboard/finance/settings";
  mock.policy.mockResolvedValue({id:"policy-test",enabled:true,thresholdAmountMinor:2500,thresholdCurrency:"CHF"});
  mock.configuration.mockResolvedValue({baseCurrency:"CHF"});
  mock.bank.mockResolvedValue(null);
  mock.appearance.mockResolvedValue({});
  mock.years.mockResolvedValue([]);
});
describe("Finance settings use the same granular authority as policy actions",()=>{
  it("shows only the explicitly granted policy editor; never queries bank/year data",async()=>{
    setWorkspace([P.FINANCE_VIEW,P.FINANCE_COMMITMENT_POLICY_MANAGE]);
    render(await FinanceSettingsPage());
    expect(screen.getByTestId("policy-section")).toBeInTheDocument();
    expect(screen.queryByTestId("admin-panel")).not.toBeInTheDocument();
    expect(mock.policySection).toHaveBeenCalledWith(expect.objectContaining({canManage:true,thresholdAmountMinor:2500,baseCurrency:"CHF"}));
    expect(mock.policy).toHaveBeenCalledWith({where:{tenantId:"tenant-test"}});
    expect(mock.bank).not.toHaveBeenCalled();
    expect(mock.appearance).not.toHaveBeenCalled();
    expect(mock.years).not.toHaveBeenCalled();
  });
  it("explicit commitment-source denial blocks the bookmarked policy view before queries",async()=>{
    setWorkspace([P.FINANCE_VIEW,P.FINANCE_COMMITMENT_POLICY_MANAGE],[P.FINANCE_COMMITMENT_VIEW]);
    await expect(FinanceSettingsPage()).rejects.toThrow("NOT_FOUND");
    expect(mock.policy).not.toHaveBeenCalled();
    expect(mock.bank).not.toHaveBeenCalled();
  });
  it("an ordinary finance viewer cannot access settings just by bookmarking it",async()=>{
    setWorkspace([P.FINANCE_VIEW]);
    await expect(FinanceSettingsPage()).rejects.toThrow("NOT_FOUND");
    expect(mock.policy).not.toHaveBeenCalled();
  });
  it("admin without explicit manage keeps read-only policy and original configuration",async()=>{
    setWorkspace([P.FINANCE_VIEW,P.FINANCE_ADMIN]);
    render(await FinanceSettingsPage());
    expect(screen.getByTestId("admin-panel")).toBeInTheDocument();
    expect(mock.panel).toHaveBeenCalledWith(expect.objectContaining({commitmentApprovalPolicy:expect.objectContaining({canManage:false})}));
    expect(mock.bank).toHaveBeenCalledOnce();
    expect(mock.years).toHaveBeenCalledOnce();
  });
  it("structure-only rights do not grant access to the policy, bank or years",async()=>{
    setWorkspace([P.FINANCE_VIEW,P.FINANCE_STRUCTURE_MANAGE]);
    render(await FinanceSettingsPage());
    expect(screen.getByText("settings.structureOnlyHint")).toBeInTheDocument();
    expect(screen.queryByTestId("policy-section")).not.toBeInTheDocument();
    expect(mock.policy).not.toHaveBeenCalled();
    expect(mock.bank).not.toHaveBeenCalled();
    expect(mock.years).not.toHaveBeenCalled();
  });
  it("report-only + commitments has both reachable destinations, no false planning tab",()=>{
    mock.path="/dashboard/finance/reports";
    render(<FinanceWorkspaceTabs showStructure={false} showReporting showBudget={false} showActuals={false}
      showForecast={false} showCommitments showSettings={false} labels={{overview:"Übersicht",structure:"Struktur",
      reporting:"Berichte",budget:"Budget",actuals:"Ist",forecast:"Prognose",commitments:"Verpflichtungen",settings:"Einstellungen"}} ariaLabel="Finanzen"/>);
    expect(screen.getByRole("link",{name:"Berichte"})).toHaveAttribute("href","/dashboard/finance/reports?yearId=year-test");
    expect(screen.getByRole("link",{name:"Verpflichtungen"})).toHaveAttribute("href","/dashboard/finance?work=commitments&yearId=year-test#finance-work");
    expect(screen.queryByRole("link",{name:"planning"})).not.toBeInTheDocument();
  });
});
