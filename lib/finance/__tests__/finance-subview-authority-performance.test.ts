import { describe, expect, it, vi } from "vitest";
import { PERMISSIONS as P } from "@/lib/permissions/permissions";
import { loadForecastWorkspaceReference } from "@/lib/finance/services/finance-forecast-query-service";
import { loadFinanceCommitmentApprovalPolicyReadModel } from "@/lib/finance/services/finance-commitment-approval-policy-service";
import { financeEffectiveAccess } from "@/lib/finance/finance-effective-access";
import { normalizeFinanceHubQuery } from "@/lib/finance/navigation/finance-hub-route";
const identity={tenantId:"a",userId:"fictional",permissionKeys:new Set([P.FINANCE_VIEW,P.FINANCE_ADMIN])};
const db=()=>({
  financeYear:{findMany:vi.fn(async()=>[{id:"year-a",name:"Fictional",status:"ACTIVE",startDate:new Date("2026-01-01"),endDate:new Date("2026-12-31")}])},
  financeConfiguration:{findUnique:vi.fn(async()=>({baseCurrency:"CHF",currentFinanceYearId:"year-a"}))},
  financialAccount:{findFirst:vi.fn(async()=>({id:"account-a"}))},
  financeForecast:{findUnique:vi.fn(async()=>({id:"forecast-a",currentVersionId:"version-a",currentVersion:{id:"version-a",forecastId:"forecast-a"}}))},
  financeCommitmentApprovalPolicy:{findUnique:vi.fn(async()=>({id:"policy-a",enabled:true,thresholdAmountMinor:5000,thresholdCurrency:"CHF"}))},
});
describe("Finance secondary views: bounded query shape and authority",()=>{
  it("loads only a tenant year, configuration, one account and the version pointer for scenario/timing navigation",async()=>{
    const source=db();
    const r=await loadForecastWorkspaceReference(source as never,identity,null);
    expect(r).toMatchObject({hasAccounts:true,selectedYearId:"year-a",baseCurrency:"CHF",forecastId:"forecast-a",currentVersionId:"version-a"});
    expect(source.financeYear.findMany).toHaveBeenCalledWith(expect.objectContaining({where:{tenantId:"a"}}));
    expect(source.financeConfiguration.findUnique).toHaveBeenCalledWith({where:{tenantId:"a"},select:{baseCurrency:true,currentFinanceYearId:true}});
    expect(source.financialAccount.findFirst).toHaveBeenCalledWith({where:{tenantId:"a",canonicalSemantic:{in:["INCOME","EXPENSE"]}},select:{id:true}});
    expect(source.financeForecast.findUnique).toHaveBeenCalledWith({where:{tenantId_financeYearId:{tenantId:"a",financeYearId:"year-a"}},select:{id:true,currentVersionId:true,currentVersion:{select:{id:true,forecastId:true}}}});
    expect(Object.values(source).flatMap(v=>Object.values(v)).reduce((n,f)=>n+f.mock.calls.length,0)).toBe(4);
  });
  it("never fetches an unknown year or an editor snapshot for a scenario detail",async()=>{
    const source=db();
    expect(await loadForecastWorkspaceReference(source as never,identity,"foreign")).toMatchObject({selectedYearId:null,currentVersionId:null});
    expect(await loadForecastWorkspaceReference(source as never,identity,"year-a",false)).toMatchObject({selectedYearId:"year-a",forecastId:null});
    expect(source.financeForecast.findUnique).not.toHaveBeenCalled();
  });
  it("rejects invalid cross-container pointers, and denied derived views before any query",async()=>{
    const source=db();
    source.financeForecast.findUnique.mockResolvedValueOnce({id:"forecast-a",currentVersionId:"version-a",currentVersion:{id:"version-a",forecastId:"foreign"}});
    expect(await loadForecastWorkspaceReference(source as never,identity,"year-a")).toMatchObject({forecastId:"forecast-a",currentVersionId:null});
    vi.clearAllMocks();
    await expect(loadForecastWorkspaceReference(source as never,{...identity,deniedPermissionKeys:new Set([P.FINANCE_BUDGET_VIEW])},null)).rejects.toMatchObject({status:403});
    expect(source.financeYear.findMany).not.toHaveBeenCalled();
  });
  it("ordinary admin can read the policy, denied commitment source cannot even query it",async()=>{
    const source=db();
    expect(await loadFinanceCommitmentApprovalPolicyReadModel(source as never,identity)).toMatchObject({thresholdAmountMinor:5000,canManage:false});
    expect(source.financeConfiguration.findUnique).toHaveBeenCalledWith({where:{tenantId:"a"},select:{baseCurrency:true}});
    vi.clearAllMocks();
    await expect(loadFinanceCommitmentApprovalPolicyReadModel(source as never,{...identity,deniedPermissionKeys:new Set([P.FINANCE_COMMITMENT_VIEW])})).rejects.toMatchObject({status:403});
    expect(source.financeCommitmentApprovalPolicy.findUnique).not.toHaveBeenCalled();
    expect(source.financeConfiguration.findUnique).not.toHaveBeenCalled();
    expect(financeEffectiveAccess({tenant:[P.FINANCE_VIEW,P.FINANCE_ADMIN,P.FINANCE_COMMITMENT_POLICY_MANAGE],denied:new Set([P.FINANCE_COMMITMENT_VIEW])})).toMatchObject({invoices:true,commitmentPolicyRead:false,commitmentPolicyManage:false});
  });
  it("repeated reporting deep-link filters cannot select an arbitrary private account",()=>{
    expect(normalizeFinanceHubQuery({yearId:"year-a",account:["a","b"],group:"g"})).toEqual({yearId:"year-a",group:"g"});
  });
});
