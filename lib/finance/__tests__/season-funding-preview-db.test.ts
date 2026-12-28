import { afterAll, beforeAll, expect, it } from "vitest";
import { accessDatabase } from "../../../scripts/stage/access-memory.mjs";
import { loadSeasonFundingPlanningContext } from "../budget/season-funding-preview-server";
import { previewSeasonFunding } from "../budget/season-funding-preview";
import { PERMISSIONS } from "@/lib/permissions/permissions";

let fixture: Awaited<ReturnType<typeof accessDatabase>>;
const tenantId = "funding-alpha";
const foreign = "funding-beta";
const ctx = { tenantId, userId: "synthetic-finance", permissionKeys: new Set<string>([PERMISSIONS.FINANCE_VIEW, PERMISSIONS.FINANCE_BUDGET_VIEW]) };
const read = () => loadSeasonFundingPlanningContext(fixture.db, ctx, "fy-a", "baseline-a");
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
}, 45000);
afterAll(async () => fixture?.close());

it("reads the current approved annual baseline independently of the working revision and all overlapping team seasons", async () => {
  const before = await fixture.db.financeBudgetVersion.findMany({ orderBy: {id:"asc"} });
  const result = await read();
  expect(result.kind).toBe("ready");
  if (result.kind !== "ready") throw new Error("Expected funding context");
  expect(result.teams).toHaveLength(7);
  expect(result.teams.find(team => team.id === "a-old")).toMatchObject({ from: "2027-01-01", through: "2027-06-30", primaryOrgUnit: { id:"org-a", name:"Synthetic Sport" }, annualShareMinor:40000, state:"ELIGIBLE" });
  expect(result.teams.find(team => team.id === "a-new")).toMatchObject({ from: "2027-07-01", through: "2027-12-31", annualShareMinor:40000 });
  expect(result.teams.find(team => team.id === "new")).toMatchObject({ annualShareMinor:null, state:"ELIGIBLE" });
  expect(result.teams.find(team => team.id === "disabled")?.state).toBe("TEAM_INACTIVE");
  expect(result.teams.find(team => team.id === "ended")?.state).toBe("SEASON_INACTIVE");
  expect(result.teams.find(team => team.id === "bad")).toMatchObject({ primaryOrgUnit:null, state:"PRIMARY_REVIEW" });
  expect(result.teams.find(team => team.id === "missing")?.state).toBe("PRIMARY_REVIEW");
  expect(result.lines.map(line => line.id)).toEqual(["line-e2", "line-e"]);
  expect(JSON.stringify(result)).not.toMatch(/FOREIGN PRIVATE|FOREIGN ACCOUNT|a-outside|"foreign"/);
  expect(previewSeasonFunding(result, [
    { teamSeasonId:"a-old", budgetLineId:"line-e", amountMinor:25000, from:"2027-01-01", through:"2027-06-30" },
    { teamSeasonId:"a-new", budgetLineId:"line-e2", amountMinor:16000, from:"2027-07-01", through:"2027-12-31" },
  ])).toEqual({kind:"invalid",reason:"TEAM_CAP"});
  expect(await fixture.db.financeBudgetVersion.findMany({ orderBy: {id:"asc"} })).toEqual(before);
});

it("does not disclose a foreign or guessed year, stale baseline, or denied access", async () => {
  const { db } = fixture;
  await expect(loadSeasonFundingPlanningContext(db, ctx, "fy-b", "baseline-b")).rejects.toThrow(/nicht verfügbar/);
  await expect(loadSeasonFundingPlanningContext(db, ctx, "unknown", "baseline-a")).rejects.toThrow(/nicht verfügbar/);
  await expect(loadSeasonFundingPlanningContext(db, { ...ctx, permissionKeys:new Set() }, "fy-a", "baseline-a")).rejects.toThrow(/Insufficient/);
  await expect(loadSeasonFundingPlanningContext(db, { ...ctx, deniedPermissionKeys:new Set([PERMISSIONS.FINANCE_BUDGET_VIEW]) }, "fy-a", "baseline-a")).rejects.toThrow(/Insufficient/);
  expect(await loadSeasonFundingPlanningContext(db, ctx, "fy-a", "draft-a")).toEqual({kind: "unavailable",reason:"BASELINE"});
});

it("fresh reads reflect deactivation, reactivation, moved primary and closed finance year without any annual edits", async () => {
  const { db } = fixture;
  await db.teamSeason.update({ where:{id:"new"}, data:{status:"INACTIVE"} });
  try {
    let result = await read();
    expect(result.kind === "ready" && result.teams.find(team => team.id === "new")?.state).toBe("SEASON_INACTIVE");
    await db.teamSeason.update({ where:{id:"new"}, data:{status:"ACTIVE"} });
    await db.orgUnit.update({ where:{id:"org-a"}, data:{status:"ARCHIVED"} });
    result = await read();
    expect(result.kind === "ready" && result.teams.find(team => team.id === "new")?.state).toBe("PRIMARY_REVIEW");
    await db.financeYear.update({where:{id:"fy-a"},data:{status:"CLOSED"}});
    expect(await read()).toEqual({kind:"unavailable",reason:"YEAR"});
  } finally {
    await db.teamSeason.update({ where:{id:"new"}, data:{status:"ACTIVE"} });
    await db.orgUnit.update({ where:{id:"org-a"}, data:{status:"ACTIVE"} });
    await db.financeYear.update({where:{id:"fy-a"},data:{status:"ACTIVE"}});
  }
});

it("fails closed on foreign annual account lineage instead of returning partial amounts", async () => {
  const {db} = fixture;
  await db.financeBudgetLine.create({data:{id:"line-corrupt",budgetVersionId:"baseline-a",financialAccountId:"account-foreign",amountMinor:1234}});
  try { expect(await read()).toEqual({kind:"unavailable",reason:"PLAN"}); }
  finally { await db.financeBudgetLine.delete({where:{id:"line-corrupt"}}); }
});
