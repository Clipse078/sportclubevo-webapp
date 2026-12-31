import { afterAll, beforeAll, expect, it, vi } from "vitest";
vi.mock("server-only",()=>({}));
import {listCrossYearFundingOptions,loadCrossYearSeasonFundingContext} from "../budget/cross-year-season-funding-server";
import {previewCrossYearSeasonFunding} from "../budget/cross-year-season-funding-preview";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { PERMISSIONS } from "@/lib/permissions/permissions";

let fixture: Awaited<ReturnType<typeof accessDatabase>>;
const tenantId = "funding-alpha";
const foreign = "funding-beta";
const ctx = { tenantId, userId: "synthetic-finance", permissionKeys: new Set<string>([PERMISSIONS.FINANCE_VIEW, PERMISSIONS.FINANCE_BUDGET_VIEW]) };
const d = (date: string) => new Date(date);
beforeAll(async () => {
  fixture = await accessDatabase();
  const { db } = fixture;
  await db.tenant.createMany({ data: [tenantId, foreign].map(id => ({ id, key: id, name: id })) });
  await db.season.createMany({ data: [
    { id: "season-a", key: "season-a", name: "2026/27", startDate: d("2026-07-01"), endDate: d("2027-06-30") },
    { id: "season-b", key: "season-b", name: "2027/28", startDate: d("2027-07-01"), endDate: d("2028-06-30") },
    { id: "season-outside", key: "season-outside", name: "2028/29", startDate: d("2028-07-01"), endDate: d("2029-06-30") },
  ] });
  await db.team.createMany({ data: ["team-a", "team-new", "team-inactive", "team-bad", "team-no-org", "team-season-ended", "team-foreign"].map(id => ({
    id, slug: id, name: id, tenantId: id === "team-foreign" ? foreign : tenantId, isActive: id !== "team-inactive", category: "JUNIOREN" as const,
  })) });
  await db.orgUnit.createMany({ data: [
    { id: "org-a", tenantId, key: "sport", name: "Synthetic Sport" },
    { id: "org-secondary", tenantId, key: "secondary", name: "Synthetic Other" },
    { id: "org-b", tenantId: foreign, key: "private", name: "FOREIGN PRIVATE UNIT" },
  ] });
  const seasons = [
    { id: "a-old", teamId: "team-a", seasonId: "season-a" },
    { id: "a-new", teamId: "team-a", seasonId: "season-b" },
    { id: "a-outside", teamId: "team-a", seasonId: "season-outside" },
    { id: "new", teamId: "team-new", seasonId: "season-b" },
    { id: "disabled", teamId: "team-inactive", seasonId: "season-a" },
    { id: "bad", teamId: "team-bad", seasonId: "season-a" },
    { id: "missing", teamId: "team-no-org", seasonId: "season-a" },
    { id: "ended", teamId: "team-season-ended", seasonId: "season-a" },
    { id: "foreign", teamId: "team-foreign", seasonId: "season-a" },
  ];
  await db.teamSeason.createMany({ data: seasons.map(row => ({ ...row, displayName: row.id, status: row.id === "ended" ? "ARCHIVED" : "ACTIVE" })) });
  await db.teamSeasonOrgUnit.createMany({data: seasons.filter(row => row.id !== "missing").map(row => ({
    id: "link-"+row.id, teamSeasonId: row.id, tenantId: row.id === "foreign" ? foreign : tenantId,
    orgUnitId: ["bad", "foreign"].includes(row.id) ? "org-b" : "org-a", isPrimary: true,
  }))});
  await db.teamSeasonOrgUnit.create({ data: { tenantId, teamSeasonId: "a-old", orgUnitId: "org-secondary", isPrimary: false } });
  await db.financeYear.createMany({ data: [
    { id: "fy-a", tenantId, name: "2027", startDate: d("2027-01-01"), endDate: d("2027-12-31"), status: "ACTIVE" },
    { id: "fy-b", tenantId: foreign, name: "2027", startDate: d("2027-01-01"), endDate: d("2027-12-31"), status: "ACTIVE" },
  ] });
  await db.financeBudget.createMany({ data: [{ id: "budget-a", tenantId, financeYearId: "fy-a" }, { id: "budget-b", tenantId: foreign, financeYearId: "fy-b" }] });
  await db.financeBudgetVersion.createMany({ data: [
    { id: "baseline-a", budgetId: "budget-a", status: "APPROVED", approvedAt: d("2026-12-20"), baseCurrency: "CHF", allocations: [{ name: "Sport", amountMinor: 80000, teams: [{ id: "team-a", name: "Historical", amountMinor: 40000 }] }] },
    { id: "draft-a", budgetId: "budget-a", status: "DRAFT", versionNumber: 2 },
    { id: "baseline-b", budgetId: "budget-b", status: "APPROVED", approvedAt: d("2026-12-20"), baseCurrency: "CHF" },
  ] });
  await db.financeBudget.update({ where: { id: "budget-a" }, data: { currentBaselineVersionId: "baseline-a" } });
  await db.financeBudget.update({ where: { id: "budget-b" }, data: { currentBaselineVersionId: "baseline-b" } });
  await db.financialReportingGroup.createMany({ data: [{ id: "report-a", tenantId, name: "Expenses" }, { id: "report-b", tenantId: foreign, name: "Foreign" }] });
  await db.financialAccount.createMany({ data: [
    { id: "account-e", tenantId, reportingGroupId: "report-a", name: "Material", canonicalSemantic: "EXPENSE" },
    { id: "account-e2", tenantId, reportingGroupId: "report-a", name: "Equipment", canonicalSemantic: "EXPENSE" },
    { id: "account-i", tenantId, reportingGroupId: "report-a", name: "Income", canonicalSemantic: "INCOME" },
    { id: "account-old", tenantId, reportingGroupId: "report-a", name: "Old", canonicalSemantic: "EXPENSE", lifecycle: "ARCHIVED" },
    { id: "account-foreign", tenantId: foreign, reportingGroupId: "report-b", name: "FOREIGN ACCOUNT", canonicalSemantic: "EXPENSE" },
  ] });
  await db.financeBudgetLine.createMany({ data: [
    { id: "line-e", financialAccountId: "account-e", amountMinor: 50000 },
    { id: "line-e2", financialAccountId: "account-e2", amountMinor: 30000 },
    { id: "line-i", financialAccountId: "account-i", amountMinor: 200000 },
    { id: "line-old", financialAccountId: "account-old", amountMinor: 5000 },
  ].map(line => ({...line, budgetVersionId: "baseline-a"})) });
  await db.financeYear.create({data:{id:"fy-next",tenantId,name:"2028",startDate:d("2028-01-01"),endDate:d("2028-12-31"),status:"ACTIVE"}});
  await db.financeBudget.create({data:{id:"budget-next",tenantId,financeYearId:"fy-next"}});
  await db.financeBudgetVersion.create({data:{id:"baseline-next",budgetId:"budget-next",status:"APPROVED",approvedAt:d("2027-12-20"),baseCurrency:"CHF",allocations:[{name:"Sport",amountMinor:70000,teams:[{id:"team-a",name:"Synthetic",amountMinor:30000}]}]}});
  await db.financeBudgetLine.create({data:{id:"line-next",budgetVersionId:"baseline-next",financialAccountId:"account-e",amountMinor:70000}});
  await db.financeBudget.update({where:{id:"budget-next"},data:{currentBaselineVersionId:"baseline-next"}});
}, 45000);
afterAll(async () => fixture?.close());

const selection=[{yearId:"fy-a",baselineId:"baseline-a"},{yearId:"fy-next",baselineId:"baseline-next"}];
it("reads only current own baselines in one coherent cross-year context, no writes",async()=>{
  const {db}=fixture;
  const before=await db.financeBudgetVersion.findMany({orderBy:{id:"asc"}});
  const options=await listCrossYearFundingOptions(db,ctx);
  expect(options.kind==="ready"&&options.years.map(y=>y.yearId)).toEqual(["fy-a","fy-next"]);
  const result=await loadCrossYearSeasonFundingContext(db,ctx,selection);
  expect(result.kind).toBe("ready");
  if(result.kind!=="ready")throw new Error("missing context");
  const drafts=[{yearId:"fy-a",teamSeasonId:"a-new",budgetLineId:"line-e",amountMinor:39000,from:"2027-07-01",through:"2027-12-31"},{yearId:"fy-next",teamSeasonId:"a-new",budgetLineId:"line-next",amountMinor:30000,from:"2028-01-01",through:"2028-06-30"}];
  expect(previewCrossYearSeasonFunding(result.years,"a-new",drafts)).toEqual({kind:"valid",totalMinor:69000,currency:"CHF",needsAnnualShareReview:false,hasGap:false});
  expect(previewCrossYearSeasonFunding(result.years,"a-new",[{...drafts[0],amountMinor:41000},drafts[1]])).toEqual({kind:"invalid",reason:"YEAR_CAP"});
  expect(JSON.stringify(result)).not.toMatch(/FOREIGN PRIVATE|FOREIGN ACCOUNT|"foreign"/);
  expect(await db.financeBudgetVersion.findMany({orderBy:{id:"asc"}})).toEqual(before);
});
it("fails closed for stale or foreign baseline, inactive year, distinct currency and explicit denial",async()=>{
  const {db}=fixture;
  expect(await loadCrossYearSeasonFundingContext(db,ctx,[selection[0],{yearId:"fy-b",baselineId:"baseline-b"}])).toEqual({kind:"unavailable",reason:"BASELINE"});
  expect(await loadCrossYearSeasonFundingContext(db,ctx,[{yearId:"fy-a",baselineId:"draft-a"},selection[1]])).toEqual({kind:"unavailable",reason:"BASELINE"});
  await expect(loadCrossYearSeasonFundingContext(db,{...ctx,deniedPermissionKeys:new Set([PERMISSIONS.FINANCE_BUDGET_VIEW])},selection)).rejects.toThrow(/Insufficient/);
  await db.financeBudgetVersion.update({where:{id:"baseline-next"},data:{baseCurrency:"EUR"}});
  try{expect(await loadCrossYearSeasonFundingContext(db,ctx,selection)).toEqual({kind:"unavailable",reason:"CURRENCY"});}
  finally{await db.financeBudgetVersion.update({where:{id:"baseline-next"},data:{baseCurrency:"CHF"}});}
  await db.financeYear.update({where:{id:"fy-next"},data:{status:"CLOSED"}});
  try{expect(await loadCrossYearSeasonFundingContext(db,ctx,selection)).toEqual({kind:"unavailable",reason:"BASELINE"});}
  finally{await db.financeYear.update({where:{id:"fy-next"},data:{status:"ACTIVE"}});}
});