import { afterAll, beforeAll, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import { accessMigratedDatabase } from "../../../scripts/stage/access-memory.mjs";
import { loadSeasonFundingPlanningContext, saveReviewedSeasonFunding } from "../budget/season-funding-preview-server";
import type { SaveSeasonFundingInput } from "../budget/season-funding-preview";
import { assignFundingAttribution, loadFundingAttribution, loadOwnTeamBudget } from "../budget/season-funding-attribution-server";
import { exactFundingSplit, fundingUsage } from "../budget/season-funding-attribution";
import { createFinanceCommitment } from "../services/finance-commitment-service";
import { PERMISSIONS } from "@/lib/permissions/permissions";

let fixture: {db:PrismaClient;close:()=>Promise<void>};
const physical=process.env.SCE_SEASON_FUNDING_PHYSICAL_DB==="true";
function physicalClient(){
  if(process.env.CI!=="true"||process.env.APP_ENV!=="local"||!physical)throw Error("Physical funding fixture is CI-local only");
  assertVerificationMutationAuthorized();
  const url=assertSafeVerificationDatabase();
  if(new URL(url).hostname!=="127.0.0.1"||process.env.DATABASE_URL!==url||process.env.DIRECT_URL!==url)throw Error("Physical funding test requires exact disposable local database");
  const pool=new Pool({connectionString:url,max:1});
  const db=new PrismaClient({adapter:new PrismaPg(pool)});
  return {db,async close(){try{await db.$disconnect();}finally{await pool.end();}}};
}
const tenantId = "review-funding-own", foreign = "review-funding-foreign";
const userId = "funding-reviewer", membershipId = "funding-membership";
const actor = { tenantId, userId, membershipId };
const permissionKeys = new Set([PERMISSIONS.FINANCE_VIEW, PERMISSIONS.FINANCE_BUDGET_VIEW, PERMISSIONS.FINANCE_BUDGET_MANAGE, PERMISSIONS.FINANCE_APPROVE, PERMISSIONS.FINANCE_COMMITMENT_VIEW, PERMISSIONS.FINANCE_COMMITMENT_MANAGE, PERMISSIONS.FINANCE_ACTUAL_VIEW, PERMISSIONS.FINANCE_ACTUAL_MANAGE]);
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
  fixture = physical ? physicalClient() : await accessMigratedDatabase();
  if(physical){
    const applied=await fixture.db.$queryRaw<{migration_name:string}[]>`SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL AND migration_name = '20261231102000_season_funding_attribution'`;
    expect(applied).toHaveLength(1);
  }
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

it("projects only an explicitly granted current trainer assignment, rechecks denials and never grants organisation finance",async()=>{
  const {db}=fixture;
  const trainer="funding-own-trainer", trainerMembership="funding-own-trainer-membership";
  const ownActor={tenantId,userId:trainer,membershipId:trainerMembership};
  await db.user.create({data:{id:trainer,email:"funding-own-trainer@example.invalid",firstName:"Synthetic",lastName:"Trainer",passwordHash:"not-a-real-password",isActive:true}});
  await db.tenantMembership.create({data:{id:trainerMembership,userId:trainer,tenantId,isActive:true}});
  const person=await db.person.create({data:{tenantId,userId:trainer,firstName:"Synthetic",lastName:"Trainer",isActive:true,isTrainer:true}});
  await db.season.update({where:{id:"review-season"},data:{isActive:true}});
  await db.trainerTeamMember.create({data:{teamSeasonId:"review-season-team",personId:person.id,status:"ACTIVE"}});
  const role=await db.role.create({data:{key:"funding-own-trainer-role",name:"Own trainer budget",scope:"TENANT",tenantId}});
  await db.userRole.create({data:{userId:trainer,tenantId,roleId:role.id}});
  try{
    expect(await loadOwnTeamBudget(db,ownActor,"review-season-team")).toEqual({kind:"unavailable"});
    const key=await db.permission.findUniqueOrThrow({where:{key:PERMISSIONS.TEAMS_BUDGET_VIEW}});
    expect(key).toMatchObject({scope:"TENANT",module:"TEAMS",grantableByAdmin:true});
    expect(await db.rolePermission.count({where:{permissionId:key.id,roleId:role.id}})).toBe(0);
    await db.rolePermission.create({data:{roleId:role.id,permissionId:key.id}});
    const result=await loadOwnTeamBudget(db,ownActor,"review-season-team");
    expect(result).toMatchObject({kind:"ready",currency:"CHF",approvedMinor:30000,bookedMinor:0,committedMinor:0,remainderMinor:30000,sliceCount:1});
    expect(JSON.stringify(result)).not.toMatch(/review-team|review-line|Own unit|Material|review-baseline/);
    expect(await loadFundingAttribution(db,ownActor,"review-year","review-baseline")).toEqual({kind:"unavailable",reason:"AUTHORITY"});
    for(const season of ["review-season-foreign","review-season-no-share","missing"])expect(await loadOwnTeamBudget(db,ownActor,season)).toEqual({kind:"unavailable"});
    await db.trainerTeamMember.create({data:{teamSeasonId:"review-season-no-share",personId:person.id,status:"ACTIVE"}});
    expect(await loadOwnTeamBudget(db,ownActor,"review-season-no-share")).toEqual({kind:"unallocated"});
    const deny=await db.userPermissionOverride.create({data:{tenantId,userId:trainer,permissionId:key.id,effect:"DENY"}});
    expect(await loadOwnTeamBudget(db,ownActor,"review-season-team")).toEqual({kind:"unavailable"});
    await db.userPermissionOverride.delete({where:{id:deny.id}});
    await db.tenantMembership.update({where:{id:trainerMembership},data:{isActive:false}});
    expect(await loadOwnTeamBudget(db,ownActor,"review-season-team")).toEqual({kind:"unavailable"});
    await db.tenantMembership.update({where:{id:trainerMembership},data:{isActive:true}});
    await db.trainerTeamMember.delete({where:{teamSeasonId_personId:{teamSeasonId:"review-season-team",personId:person.id}}});
    expect(await loadOwnTeamBudget(db,ownActor,"review-season-team")).toEqual({kind:"unavailable"});
  }finally{await db.season.update({where:{id:"review-season"},data:{isActive:false}});}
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

const balances=()=>loadFundingAttribution(fixture.db,actor,"review-year","review-baseline");
const assignment=(snapshot:Awaited<ReturnType<typeof balances>>,sourceId:string,targetId:string,amountMinor:number)=>{
  if(snapshot.kind!=="ready")throw Error("Expected exact attribution state");
  return {financeYearId:"review-year",baselineId:"review-baseline",expectedRevision:snapshot.revision,sourceId,allocations:[{targetId,amountMinor}]};
};
async function commitment(title:string,amountMinor:number){
  const row=await createFinanceCommitment(fixture.db,ctx,{financeYearId:"review-year",title,amountMinor,currency:"CHF",
    commitmentDate:"2027-01-15",financialAccountId:"review-account"});
  // Synthetic fixture: existing submitted commitment, with canonical economic key from the real create service.
  return fixture.db.financeCommitment.update({where:{id:row.id},data:{lifecycleStatus:"SUBMITTED",approvalStatus:"PENDING",submittedAt:d("2027-01-15")}});
}
it("uses exact integer splits and replaces booked portions of open commitments without counting them twice",()=>{
  expect(exactFundingSplit(100,[{targetId:"a",amountMinor:40},{targetId:"b",amountMinor:60}],new Map([["a",40],["b",60]]))).toBe(true);
  expect(exactFundingSplit(100,[{targetId:"a",amountMinor:50},{targetId:"a",amountMinor:50}],new Map([["a",100]]))).toBe(false);
  expect(exactFundingSplit(100,[{targetId:"a",amountMinor:101}],new Map([["a",100]]))).toBe(false);
  expect(fundingUsage(300,[{amountMinor:200,bookedMinor:50,released:false}])).toEqual({approvedMinor:300,bookedMinor:50,committedMinor:150,attributedRemainderMinor:100});
  expect(fundingUsage(300,[{amountMinor:200,bookedMinor:201,released:false}])).toBeNull();
  expect(fundingUsage(300,[{amountMinor:200,bookedMinor:50,released:true}])).toEqual({approvedMinor:300,bookedMinor:50,committedMinor:0,attributedRemainderMinor:250});
});

it("attributes existing obligations from an exact reviewed plan, prevents duplicate or oversubscribed allocation, and protects the historical slice",async()=>{
  const {db}=fixture;
  const a=await commitment("Existing material obligation A",20000),b=await commitment("Existing material obligation B",15000);
  const before=await balances();
  if(before.kind!=="ready")throw Error("Expected approved funding");
  const request=assignment(before,a.id,before.rows[0].id,20000);
  const after=await assignFundingAttribution(db,actor,"commitment",request);
  expect(after).toMatchObject({kind:"ready",revision:before.revision+1,rows:[{approvedMinor:30000,bookedMinor:0,committedMinor:20000,attributedRemainderMinor:10000}]});
  await expect(assignFundingAttribution(db,actor,"commitment",request)).rejects.toMatchObject({status:409});
  await expect(assignFundingAttribution(db,actor,"commitment",assignment(after,a.id,before.rows[0].id,20000))).rejects.toMatchObject({status:409});
  await expect(assignFundingAttribution(db,actor,"commitment",assignment(after,b.id,before.rows[0].id,15000))).rejects.toMatchObject({status:409});
  await expect(assignFundingAttribution(db,actor,"commitment",assignment(after,b.id,"foreign-slice",15000))).rejects.toMatchObject({status:409});
  expect(await db.financeSeasonCommitmentAllocation.count({where:{tenantId}})).toBe(1);
  await expect(db.financeSeasonCommitmentAllocation.create({data:{tenantId:foreign,commitmentId:a.id,fundingSliceId:before.rows[0].id,amountMinor:1}})).rejects.toThrow();
  const lower=await input();lower.drafts[0].amountMinor=10000;
  await expect(saveReviewedSeasonFunding(db,actor,lower)).rejects.toMatchObject({status:409});
  expect(await balances()).toMatchObject({kind:"ready",rows:[{approvedMinor:30000,committedMinor:20000}]});
});

it("only attributes an already booked same-obligation actual, preserves the remaining commitment and requires explicit variance review",async()=>{
  const {db}=fixture;
  const c=await db.financeCommitment.findFirstOrThrow({where:{tenantId,title:"Existing material obligation A"}});
  const share=await db.financeSeasonCommitmentAllocation.findFirstOrThrow({where:{tenantId,commitmentId:c.id}});
  const actual=await db.financeActualEntry.create({data:{tenantId,financeYearId:"review-year",financialAccountId:"review-account",effectiveDate:d("2027-01-20"),
    amountMinor:5000,currency:"CHF",description:"Synthetic booked line"}});
  const beforeLink=await balances();
  await expect(assignFundingAttribution(db,actor,"actual",assignment(beforeLink,actual.id,share.id,5000))).rejects.toMatchObject({status:409});
  await db.financeEconomicEvidenceLink.create({data:{tenantId,economicObligationKey:c.economicObligationKey,evidenceKind:"ACTUAL",evidenceRefType:"FinanceActualEntry",evidenceRefId:actual.id,amountMinorSnapshot:5000}});
  const linked=await balances();
  expect(linked).toMatchObject({kind:"ready",unmatchedActualCount:1,actuals:[{id:actual.id,amountMinor:5000}]});
  const recorded=await assignFundingAttribution(db,actor,"actual",assignment(linked,actual.id,share.id,5000));
  expect(recorded).toMatchObject({kind:"ready",unmatchedActualCount:0,rows:[{bookedMinor:5000,committedMinor:15000,attributedRemainderMinor:10000}]});
  expect(await db.financeActualEntry.count({where:{tenantId}})).toBe(1);
  expect(await db.financeActualEntry.findUniqueOrThrow({where:{id:actual.id}})).toEqual(actual);
  await expect(assignFundingAttribution(db,actor,"actual",assignment(recorded,actual.id,share.id,5000))).rejects.toMatchObject({status:409});
  const changed=await db.financeActualEntry.create({data:{tenantId,financeYearId:"review-year",financialAccountId:"review-account",effectiveDate:d("2027-01-21"),
    amountMinor:16000,currency:"CHF",description:"Synthetic variance"}});
  const evidence=await db.financeEconomicEvidenceLink.create({data:{tenantId,economicObligationKey:c.economicObligationKey,evidenceKind:"ACTUAL",evidenceRefType:"FinanceActualEntry",evidenceRefId:changed.id,amountMinorSnapshot:16000}});
  const variance=await balances();
  await expect(assignFundingAttribution(db,actor,"actual",assignment(variance,changed.id,share.id,16000))).rejects.toMatchObject({status:409});
  // Pending evidence keeps the commitment bound even after cancellation.
  await db.financeCommitment.update({where:{id:c.id},data:{lifecycleStatus:"CANCELLED"}});
  expect(await balances()).toMatchObject({kind:"ready",rows:[{bookedMinor:5000,committedMinor:15000,attributedRemainderMinor:10000}]});
  await db.financeEconomicEvidenceLink.delete({where:{id:evidence.id}});
  expect(await balances()).toMatchObject({kind:"ready",rows:[{bookedMinor:5000,committedMinor:0,attributedRemainderMinor:25000}]});
  await db.financeActualEntry.update({where:{id:actual.id},data:{amountMinor:5001}});
  expect(await balances()).toEqual({kind:"unavailable",reason:"RECONCILIATION"});
  await db.financeActualEntry.update({where:{id:actual.id},data:{amountMinor:5000}});
});

it("denies an inactive or explicitly denied actor and preserves the old plan on baseline revision",async()=>{
  const {db}=fixture;
  expect(await loadFundingAttribution(db,{...actor,membershipId:"wrong"},"review-year","review-baseline")).toEqual({kind:"unavailable",reason:"AUTHORITY"});
  const permission=await db.permission.findUniqueOrThrow({where:{key:PERMISSIONS.FINANCE_ACTUAL_VIEW}});
  const deny=await db.userPermissionOverride.create({data:{tenantId,userId,permissionId:permission.id,effect:"DENY"}});
  try {expect(await balances()).toEqual({kind:"unavailable",reason:"AUTHORITY"});}
  finally{await db.userPermissionOverride.delete({where:{id:deny.id}});}
  const before=await balances();
  await db.financeBudget.update({where:{id:"review-budget"},data:{currentBaselineVersionId:null}});
  try{expect(await balances()).toEqual({kind:"unavailable",reason:"PLAN"});}
  finally{await db.financeBudget.update({where:{id:"review-budget"},data:{currentBaselineVersionId:"review-baseline"}});}
  expect(await balances()).toEqual(before);
});

if(physical){
  it("serializes competing reviewed commitments on independent physical PostgreSQL sessions and rolls back exactly the losing write",async()=>{
    const second=physicalClient();
    try{
      const {db}=fixture;
      const [firstPid,secondPid]=await Promise.all([
        db.$queryRaw<{pid:number}[]>`SELECT pg_backend_pid() AS pid`,
        second.db.$queryRaw<{pid:number}[]>`SELECT pg_backend_pid() AS pid`,
      ]);
      expect(firstPid[0].pid).not.toBe(secondPid[0].pid);
      const a=await commitment("Concurrent obligation A",16000),b=await commitment("Concurrent obligation B",16000);
      const before=await balances();
      if(before.kind!=="ready")throw Error("Expected reconciled physical plan");
      expect(before.rows[0].attributedRemainderMinor).toBe(25000);
      const sourceIds=[a.id,b.id];
      const auditBefore=await db.auditLog.count({where:{tenantId,entityId:{in:sourceIds},action:"SEASON_FUNDING_ATTRIBUTED"}});
      const competing=await Promise.allSettled([
        assignFundingAttribution(db,actor,"commitment",assignment(before,a.id,before.rows[0].id,16000)),
        assignFundingAttribution(second.db,actor,"commitment",assignment(before,b.id,before.rows[0].id,16000)),
      ]);
      const successes=competing.filter(result=>result.status==="fulfilled");
      const failures=competing.filter((result):result is PromiseRejectedResult=>result.status==="rejected");
      expect(successes).toHaveLength(1);expect(failures).toHaveLength(1);
      expect(failures[0].reason).toMatchObject({status:409});
      const after=await balances();
      expect(after).toMatchObject({kind:"ready",revision:before.revision+1,rows:[{approvedMinor:30000,bookedMinor:5000,committedMinor:16000,attributedRemainderMinor:9000}]});
      expect(await db.financeSeasonCommitmentAllocation.findMany({where:{tenantId,commitmentId:{in:sourceIds}}})).toHaveLength(1);
      expect(await db.auditLog.count({where:{tenantId,entityId:{in:sourceIds},action:"SEASON_FUNDING_ATTRIBUTED"} })).toBe(auditBefore+1);
      const loser=competing[0].status==="rejected"?a:b;
      await expect(assignFundingAttribution(second.db,actor,"commitment",assignment(after,loser.id,before.rows[0].id,16000))).rejects.toMatchObject({status:409});
      expect(await balances()).toEqual(after);
    }finally{await second.close();}
  },60000);
}
