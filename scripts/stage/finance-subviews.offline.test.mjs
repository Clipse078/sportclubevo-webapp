// Synthetic schema-only PGlite test. No database URL, provider or hosted fixture.
import { afterAll,beforeAll,expect,test } from "vitest";
import { accessDatabase } from "./access-memory.mjs";
import { loadForecastWorkspaceReference } from "../../lib/finance/services/finance-forecast-query-service";
import { loadFinanceCommitmentApprovalPolicyReadModel } from "../../lib/finance/services/finance-commitment-approval-policy-service";
import { loadFinanceManagementPnlWorkspace,loadFinanceManagementPnlReadModel,loadPeriodActivity } from "../../lib/finance/services/finance-management-reporting-query-service";
const ctx={tenantId:"a",userId:"fictional",permissionKeys:new Set(["finance.view","finance.admin"])};
let fixture,db;
beforeAll(async()=>{
 fixture=await accessDatabase(); db=fixture.db;
 for(const tenantId of ["a","b"]){
  await db.tenant.create({data:{id:tenantId,key:tenantId,name:"Fictional "+tenantId}});
  const yearId="year-"+tenantId, forecastId="forecast-"+tenantId;
  await db.financeYear.create({data:{id:yearId,tenantId,name:"Fictional year",startDate:new Date("2026-01-01"),endDate:new Date("2026-12-31"),status:"ACTIVE"}});
  await db.financeConfiguration.create({data:{tenantId,baseCurrency:tenantId==="a"?"CHF":"EUR",currentFinanceYearId:yearId}});
  await db.financialReportingGroup.create({data:{id:"group-"+tenantId,tenantId,name:"Fictional group"}});
  await db.financialAccount.create({data:{id:"account-"+tenantId,tenantId,reportingGroupId:"group-"+tenantId,name:"Fictional account",canonicalSemantic:"INCOME"}});
  await db.financeActualEntry.create({data:{tenantId,financeYearId:yearId,financialAccountId:"account-"+tenantId,effectiveDate:new Date("2026-03-15"),amountMinor:tenantId==="a"?12345:98765,currency:tenantId==="a"?"CHF":"EUR"}});
  await db.financeForecast.create({data:{id:forecastId,tenantId,financeYearId:yearId}});
  await db.financeForecastVersion.create({data:{id:"version-"+tenantId,forecastId}});
  await db.financeCommitmentApprovalPolicy.create({data:{tenantId,thresholdCurrency:tenantId==="a"?"CHF":"EUR",thresholdAmountMinor:tenantId==="a"?5000:9000}});
 }
 await db.financeForecast.update({where:{id:"forecast-a"},data:{currentVersionId:"version-a"}});
});
afterAll(async()=>fixture?.close());
test("reference returns only the exact tenant year/account/version even with a foreign requested year",async()=>{
 const r=await loadForecastWorkspaceReference(db,ctx,null);
 expect(r).toMatchObject({selectedYearId:"year-a",baseCurrency:"CHF",forecastId:"forecast-a",currentVersionId:"version-a"});
 expect(r.years.map(year=>year.id)).toEqual(["year-a"]);
 expect(await loadForecastWorkspaceReference(db,ctx,"year-b")).toMatchObject({selectedYearId:null,currentVersionId:null,forecastId:null});
 expect(await loadForecastWorkspaceReference(db,ctx,null,false)).toMatchObject({selectedYearId:"year-a",forecastId:null});
});
test("malformed foreign forecast pointer is not accepted as the current revision",async()=>{
 await db.financeForecast.update({where:{id:"forecast-a"},data:{currentVersionId:"version-b"}});
 expect(await loadForecastWorkspaceReference(db,ctx,null)).toMatchObject({forecastId:"forecast-a",currentVersionId:null});
 await expect(loadForecastWorkspaceReference(db,{...ctx,deniedPermissionKeys:new Set(["finance.actual.view"])},null)).rejects.toMatchObject({status:403});
});
test("commitment policy reader is exact-tenant and explicit source denial wins",async()=>{
 expect(await loadFinanceCommitmentApprovalPolicyReadModel(db,ctx)).toMatchObject({thresholdAmountMinor:5000,thresholdCurrency:"CHF",canManage:false});
 await expect(loadFinanceCommitmentApprovalPolicyReadModel(db,{...ctx,deniedPermissionKeys:new Set(["finance.commitment.view"])})).rejects.toMatchObject({status:403});
});

test("combined P&L and period activity have identical values with a tenant-scoped real schema",async()=>{
 const input={financeYearId:"year-a",actualGrain:"ANNUAL_FULL_YEAR"};
 const combined=await loadFinanceManagementPnlWorkspace(db,ctx,input);
 expect(combined.model).toEqual(await loadFinanceManagementPnlReadModel(db,ctx,input));
 expect(combined.activity).toEqual(await loadPeriodActivity(db,ctx,"year-a"));
 expect(combined.activity).toMatchObject({id:"year-a",currency:"CHF"});
 expect(combined.activity.data.series.find(row=>row.key==="2026-03").current.incomeMinor).toBe(12345);
 const forbidden=await loadFinanceManagementPnlWorkspace(db,{...ctx,deniedPermissionKeys:new Set(["finance.actual.view"])},input);
 expect(forbidden.activity).toBeNull();
 expect(forbidden.model.sourceVisibility.actual).toBe(false);
});
test("explicit policy manager can read the policy without general admin",async()=>{
 const policyManager={...ctx,permissionKeys:new Set(["finance.view","finance.commitment.policy.manage"])};
 expect(await loadFinanceCommitmentApprovalPolicyReadModel(db,policyManager)).toMatchObject({thresholdAmountMinor:5000,canManage:true});
});
