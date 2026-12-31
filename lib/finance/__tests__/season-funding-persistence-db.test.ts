import { afterAll, beforeAll, expect, it } from "vitest";
import { accessMigratedDatabase } from "../../../scripts/stage/access-memory.mjs";
import { loadSeasonFundingPlanningContext, saveReviewedSeasonFunding } from "../budget/season-funding-preview-server";
import type { SaveSeasonFundingInput } from "../budget/season-funding-preview";
import { PERMISSIONS } from "@/lib/permissions/permissions";

let fixture: Awaited<ReturnType<typeof accessMigratedDatabase>>;
const tenantId = "review-funding-own", foreign = "review-funding-foreign";
const userId = "funding-reviewer", membershipId = "funding-membership";
const actor = { tenantId, userId, membershipId };
const permissionKeys = new Set([PERMISSIONS.FINANCE_VIEW, PERMISSIONS.FINANCE_BUDGET_VIEW, PERMISSIONS.FINANCE_BUDGET_MANAGE, PERMISSIONS.FINANCE_APPROVE]);
const ctx = { tenantId, userId, permissionKeys };
const d = (date: string) => new Date(date);
const read = () => loadSeasonFundingPlanningContext(fixture.db, ctx, "review-year", "review-baseline");
async function input(): Promise<SaveSeasonFundingInput> {
  const context = await read();
  if (context.kind !== "ready" || !context.contextRevision) throw Error("Expected exact planning context");
  return { financeYearId:"review-year", baselineId:"review-baseline", contextRevision:context.contextRevision,
    expectedRevision:context.saved?.revision ?? 0,
    drafts:[{teamSeasonId:"review-season-team", budgetLineId:"review-line", amountMinor:25000, from:"2027-01-01", through:"2027-06-30"}] };
}
beforeAll(async () => {
  fixture = await accessMigratedDatabase();
  const {db}=fixture;
  await db.tenant.createMany({data:[tenantId, foreign].map(id=>({id,key:id,name:id,status:"ACTIVE"}))});
  await db.user.create({data:{id:userId,email:"funding-reviewer@example.invalid",firstName:"Synthetic",lastName:"Reviewer",passwordHash:"not-a-real-password",isActive:true}});
  await db.tenantMembership.create({data:{id:membershipId,userId,tenantId,isActive:true}});
  const role = await db.role.create({data:{key:"funding-review-role",name:"Funding reviewer",scope:"TENANT",tenantId}});
  for (const key of permissionKeys) {
    const p = await db.permission.upsert({where:{key},update:{},create:{key,name:key,module:"FINANCE",scope:"TENANT"}});
    await db.rolePermission.create({data:{roleId:role.id,permissionId:p.id}});
  }
  await db.userRole.create({data:{userId,tenantId,roleId:role.id}});
  await db.season.create({data:{id:"review-season",key:"review-season",name:"2026/27",startDate:d("2026-07-01"),endDate:d("2027-06-30")}});
  await db.team.createMany({data:[
    {id:"review-team",tenantId,slug:"review-team",name:"Own",category:"JUNIOREN",isActive:true},
    {id:"review-no-share",tenantId,slug:"review-no-share",name:"No share",category:"JUNIOREN",isActive:true},
    {id:"review-foreign-team",tenantId:foreign,slug:"review-foreign",name:"Foreign",category:"JUNIOREN",isActive:true},
  ]});
  await db.orgUnit.createMany({data:[{id:"review-unit",tenantId,key:"review-unit",name:"Own unit"},{id:"review-foreign-unit",tenantId:foreign,key:"review-foreign-unit",name:"Foreign unit"}]});
  await db.teamSeason.createMany({data:[
    {id:"review-season-team",teamId:"review-team",seasonId:"review-season",displayName:"Own",status:"ACTIVE"},
    {id:"review-season-no-share",teamId:"review-no-share",seasonId:"review-season",displayName:"No share",status:"ACTIVE"},
    {id:"review-season-foreign",teamId:"review-foreign-team",seasonId:"review-season",displayName:"Foreign",status:"ACTIVE"},
  ]});
  await db.teamSeasonOrgUnit.createMany({data:[
    {tenantId,teamSeasonId:"review-season-team",orgUnitId:"review-unit",isPrimary:true},
    {tenantId,teamSeasonId:"review-season-no-share",orgUnitId:"review-unit",isPrimary:true},
    {tenantId:foreign,teamSeasonId:"review-season-foreign",orgUnitId:"review-foreign-unit",isPrimary:true},
  ]});
  await db.financeYear.create({data:{id:"review-year",tenantId,name:"2027",startDate:d("2027-01-01"),endDate:d("2027-12-31"),status:"ACTIVE"}});
  await db.financeBudget.create({data:{id:"review-budget",tenantId,financeYearId:"review-year"}});
  await db.financeBudgetVersion.create({data:{id:"review-baseline",budgetId:"review-budget",status:"APPROVED",approvedAt:d("2026-12-20"),baseCurrency:"CHF",allocations:[{name:"Sport",amountMinor:50000,teams:[{id:"review-team",name:"Own",amountMinor:40000}]}]}});
  await db.financeBudget.update({where:{id:"review-budget"},data:{currentBaselineVersionId:"review-baseline"}});
  await db.financialReportingGroup.create({data:{id:"review-report",tenantId,name:"Expenses"}});
  await db.financialAccount.create({data:{id:"review-account",tenantId,reportingGroupId:"review-report",name:"Material",canonicalSemantic:"EXPENSE"}});
  await db.financeBudgetLine.create({data:{id:"review-line",budgetVersionId:"review-baseline",financialAccountId:"review-account",amountMinor:50000}});
},180000);
afterAll(async()=>fixture?.close());

it("persists the reviewed slices and stable slice identity, atomically audits both revisions, and leaves the approved baseline unchanged", async()=>{
  const {db}=fixture;
  const before=await db.financeBudgetVersion.findUniqueOrThrow({where:{id:"review-baseline"}});
  const first=await input();
  const result=await saveReviewedSeasonFunding(db,actor,first);
  expect(result).toMatchObject({kind:"ready",saved:{current:true,revision:1,drafts:first.drafts}});
  const plan=await db.financeSeasonFundingPlan.findFirstOrThrow({where:{tenantId},include:{slices:true}});
  expect(plan.slices).toHaveLength(1);
  expect(plan.reviewedByUserId).toBe(userId);
  const second=await input(); second.drafts[0].amountMinor=30000;
  expect(await saveReviewedSeasonFunding(db,actor,second)).toMatchObject({kind:"ready",saved:{revision:2,current:true,drafts:second.drafts}});
  expect(await read()).toMatchObject({kind:"ready",saved:{revision:2,current:true,drafts:second.drafts}});
  const persisted=await db.financeSeasonFundingPlan.findUniqueOrThrow({where:{id:plan.id},include:{slices:true}});
  expect(persisted.slices[0].id).toBe(plan.slices[0].id);
  expect(persisted.slices[0].amountMinor).toBe(30000);
  expect(await db.auditLog.findMany({where:{tenantId,entityId:plan.id},orderBy:{createdAt:"asc"}})).toMatchObject([{action:"CREATE",actorUserId:userId},{action:"UPDATE",actorUserId:userId}]);
  expect(await db.financeBudgetVersion.findUniqueOrThrow({where:{id:"review-baseline"}})).toEqual(before);
  await expect(saveReviewedSeasonFunding(db,actor,first)).rejects.toMatchObject({status:409});
});

it("rejects cross-tenant slices, missing annual shares, over-allocation, and stale context without partial writes", async()=>{
  const {db}=fixture;
  const before=await db.financeSeasonFundingPlan.findFirstOrThrow({where:{tenantId},include:{slices:true}});
  const valid=await input();
  for (const draft of [
    {...valid.drafts[0],teamSeasonId:"review-season-foreign"},
    {...valid.drafts[0],teamSeasonId:"review-season-no-share"},
    {...valid.drafts[0],amountMinor:45000},
    {...valid.drafts[0],from:"2026-12-31"},
  ]) await expect(saveReviewedSeasonFunding(db,actor,{...valid,drafts:[draft]})).rejects.toMatchObject({status:409});
  await db.orgUnit.update({where:{id:"review-unit"},data:{name:"Changed unit"}});
  expect(await read()).toMatchObject({kind:"ready",saved:{current:false,drafts:[]}});
  await expect(saveReviewedSeasonFunding(db,actor,valid)).rejects.toMatchObject({status:409});
  await db.orgUnit.update({where:{id:"review-unit"},data:{name:"Own unit"}});
  expect(await db.financeSeasonFundingPlan.findFirstOrThrow({where:{tenantId},include:{slices:true}})).toEqual(before);
  expect(await db.auditLog.count({where:{tenantId,entityId:before.id}})).toBe(2);
});

it("uses live membership and explicit permission denial; a view-only caller cannot review",async()=>{
  const {db}=fixture;
  const current=await input();
  await expect(saveReviewedSeasonFunding(db,{...actor,membershipId:"other-membership"},current)).rejects.toMatchObject({status:403});
  const permission=await db.permission.findUniqueOrThrow({where:{key:PERMISSIONS.FINANCE_APPROVE}});
  const deny=await db.userPermissionOverride.create({data:{tenantId,userId,permissionId:permission.id,effect:"DENY"}});
  try { await expect(saveReviewedSeasonFunding(db,actor,current)).rejects.toMatchObject({status:403}); }
  finally { await db.userPermissionOverride.delete({where:{id:deny.id}}); }
  await db.tenantMembership.update({where:{id:membershipId},data:{isActive:false}});
  try { await expect(saveReviewedSeasonFunding(db,actor,current)).rejects.toMatchObject({status:403}); }
  finally { await db.tenantMembership.update({where:{id:membershipId},data:{isActive:true}}); }
  const view=await loadSeasonFundingPlanningContext(db,{...ctx,permissionKeys:new Set([PERMISSIONS.FINANCE_VIEW])},"review-year","review-baseline");
  expect(view).toMatchObject({kind:"ready",canReviewFunding:false,saved:{revision:2,current:true}});
  expect(await db.financeSeasonFundingPlan.findFirstOrThrow({where:{tenantId}})).toMatchObject({revision:2});
});
