// Exact-candidate, signed-in browser verification. No operational DB or credentials.
import { mkdirSync } from "node:fs";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { chromium, type Page } from "playwright";
import { assertSafeVerificationDatabase, assertVerificationMutationAuthorized } from "@/lib/test/safe-verification-database";
import {
  SCE_DS2_07G_VERIFICATION_TENANT_ID as tenantId,
  SCE_DS2_07G_VERIFICATION_PERSONA_EMAIL as email,
  SCE_DS2_07G_VERIFICATION_FIXTURE_IDS as ids,
} from "@/lib/design-system/sce-ds2-07g-verification-fixture-constants";

const base="http://127.0.0.1:3000";
const path="/dashboard/finance/budget?yearId=cy-fy-2030";

const password=process.env.SCE_DS2_07G_VERIFICATION_PERSONA_PASSWORD;
assert(password && process.env.APP_ENV==="local" && process.env.CI==="true");
assertVerificationMutationAuthorized();
const dbUrl=assertSafeVerificationDatabase();
assert.equal(process.env.DATABASE_URL,dbUrl);
assert.equal(process.env.DIRECT_URL,dbUrl);
const pool=new Pool({connectionString:dbUrl});
const db=new PrismaClient({adapter:new PrismaPg(pool)});

async function login(page:Page, account:string){
  const csrf=await page.request.get(base+"/api/auth/csrf");
  assert(csrf.ok());
  const token=(await csrf.json()).csrfToken;
  const response=await page.request.post(base+"/api/auth/callback/credentials",{form:{csrfToken:token,email:account,password:password!,json:"true"}});
  assert(response.ok());
  const session=await page.request.get(base+"/api/auth/session");
  const body=await session.json();
  assert(body?.user?.email===account,"Expected real signed-in fixture account");
}
async function fit(page:Page,width:number){
  await page.setViewportSize({width,height:900});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth+1),"Horizontal overflow at "+width);
}

async function main(){
  const actor=await db.user.findUniqueOrThrow({where:{email},select:{id:true}});
  const permission=await db.permission.upsert({where:{key:"finance.budget.view"},create:{key:"finance.budget.view",name:"Budget anzeigen",module:"FINANCE",scope:"TENANT"},update:{}});
  const finance=await db.permission.findMany({where:{key:{in:["finance.view","finance.admin"]}},select:{id:true}});
  assert.equal(finance.length,2);
  await db.rolePermission.createMany({data:[...finance,permission].map(p=>({roleId:ids.clubAdminRoleId,permissionId:p.id})),skipDuplicates:true});
  await db.financeTenantCapability.upsert({where:{tenantId_capability:{tenantId,capability:"BUDGETING"}},create:{tenantId,capability:"BUDGETING",enabled:true},update:{enabled:true}});
  const d=(date:string)=>new Date(date+"T00:00:00Z");
  await db.season.create({data:{id:"cy-season",key:"cy-season",name:"2030/31",startDate:d("2030-07-01"),endDate:d("2031-06-30")}});
  await db.team.create({data:{id:"cy-team",slug:"cy-team",name:"Synthetic Cross-Year Team",tenantId,category:"JUNIOREN",isActive:true}});
  await db.teamSeason.create({data:{id:"cy-team-season",teamId:"cy-team",seasonId:"cy-season",displayName:"Synthetic Cross-Year Team",status:"ACTIVE"}});
  await db.orgUnit.create({data:{id:"cy-org",tenantId,key:"cy-org",name:"Synthetic Funding Org"}});
  await db.teamSeasonOrgUnit.create({data:{tenantId,teamSeasonId:"cy-team-season",orgUnitId:"cy-org",isPrimary:true}});
  await db.financialReportingGroup.create({data:{id:"cy-report",tenantId,name:"Synthetic Expenses"}});
  await db.financialAccount.create({data:{id:"cy-account",tenantId,reportingGroupId:"cy-report",name:"Synthetic Funding Material",canonicalSemantic:"EXPENSE"}});
  for(const year of [2030,2031]){
    const id="cy-fy-"+year,budgetId=id+"-budget",versionId=id+"-baseline";
    await db.financeYear.create({data:{id,tenantId,name:"Funding "+year,startDate:d(year+"-01-01"),endDate:d(year+"-12-31"),status:"ACTIVE"}});
    await db.financeBudget.create({data:{id:budgetId,tenantId,financeYearId:id}});
    await db.financeBudgetVersion.create({data:{id:versionId,budgetId,status:"APPROVED",approvedAt:d(year+"-01-01"),baseCurrency:"CHF",allocations:[{name:"Sport",amountMinor:80000,teams:[{id:"cy-team",name:"Synthetic Cross-Year Team",amountMinor:year===2030?40000:50000}]}]}});
    await db.financeBudgetLine.create({data:{id:id+"-line",budgetVersionId:versionId,financialAccountId:"cy-account",amountMinor:80000}});
    await db.financeBudget.update({where:{id:budgetId},data:{currentBaselineVersionId:versionId}});
  }
  await db.financeConfiguration.upsert({where:{tenantId},create:{tenantId,baseCurrency:"CHF",setupStatus:"CONFIGURED",currentFinanceYearId:"cy-fy-2030"},update:{baseCurrency:"CHF",setupStatus:"CONFIGURED",currentFinanceYearId:"cy-fy-2030"}});
  const foreign="cy-foreign";
  await db.tenant.create({data:{id:foreign,key:foreign,name:"Synthetic foreign"}});
  await db.financeYear.create({data:{id:"cy-private-year",tenantId:foreign,name:"PRIVATE FOREIGN YEAR",startDate:d("2032-01-01"),endDate:d("2032-12-31"),status:"ACTIVE"}});
  await db.financeBudget.create({data:{id:"cy-private-budget",tenantId:foreign,financeYearId:"cy-private-year"}});
  await db.financeBudgetVersion.create({data:{id:"cy-private-baseline",budgetId:"cy-private-budget",status:"APPROVED",approvedAt:d("2032-01-01"),baseCurrency:"CHF"}});
  await db.financeBudget.update({where:{id:"cy-private-budget"},data:{currentBaselineVersionId:"cy-private-baseline"}});
  const ledger=async()=>({budgets:await db.financeBudget.findMany({where:{tenantId},orderBy:{id:"asc"}}),versions:await db.financeBudgetVersion.findMany({where:{budget:{tenantId}},orderBy:{id:"asc"}}),lines:await db.financeBudgetLine.findMany({where:{budgetVersion:{budget:{tenantId}}},orderBy:{id:"asc"}}),commitments:await db.financeCommitment.findMany({where:{tenantId},orderBy:{id:"asc"}}),actual:await db.financeActualEntry.findMany({where:{tenantId},orderBy:{id:"asc"}}),plans:await db.financeSeasonFundingPlan.count({where:{tenantId}}),slices:await db.financeSeasonFundingSlice.count({where:{tenantId}}),commitmentAllocations:await db.financeSeasonCommitmentAllocation.count({where:{tenantId}}),actualAllocations:await db.financeSeasonActualAllocation.count({where:{tenantId}})});
  const before=await ledger();
  mkdirSync(".tmp/cross-year-funding-auth",{recursive:true});
  const browser=await chromium.launch({headless:true});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},locale:"de-CH"});
    await page.route("**/*",route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await login(page,email);
    await page.goto(base+path);
    const region=page.getByRole("region",{name:"Saisonbudget über Finanzjahre"});
    await region.getByRole("button",{name:"Finanzjahre laden",exact:true}).click();
    await region.getByLabel("Erstes Finanzjahr").selectOption("cy-fy-2030");
    await region.getByLabel("Zweites Finanzjahr").selectOption("cy-fy-2031");
    assert.equal(await region.getByRole("option",{name:/PRIVATE FOREIGN YEAR/}).count(),0);
    await region.getByRole("button",{name:"Jahresbudgets vergleichen"}).click();
    await region.getByLabel("Gemeinsame Team-Saison").selectOption("cy-team-season");
    for(const year of [2030,2031]){
      await region.getByLabel("Aufwandskonto Funding "+year).selectOption("cy-fy-"+year+"-line");
      await region.getByLabel("Planungsbetrag Funding "+year).fill(year===2030?"300":"250");
    }
    const check=region.getByRole("button",{name:"Planungsabgleich prüfen"});
    await check.click();
    await region.getByRole("status").getByText(/Geprüfte unverbindliche Planungssumme/).waitFor();
    assert.match(await region.getByRole("status").innerText(),/550/);
    for(const width of [1280,1440,1920,360,430,390]){await fit(page,width);await region.screenshot({path:".tmp/cross-year-funding-auth/preview-"+width+".png"});}
    await region.getByLabel("Planungsbetrag Funding 2030").fill("401");
    await region.getByRole("alert").filter({hasText:/Jahresanteil/}).waitFor();
    assert(await check.isDisabled());
    await region.getByLabel("Planungsbetrag Funding 2030").fill("300");
    const override={tenantId,userId:actor.id,permissionId:permission.id};
    await db.userPermissionOverride.upsert({where:{tenantId_userId_permissionId:override},create:{...override,effect:"DENY"},update:{effect:"DENY"}});
    await check.click();
    await region.getByRole("alert").filter({hasText:/Aktuelle Planungsprüfung nicht verfügbar/}).waitFor();
    await db.userPermissionOverride.delete({where:{tenantId_userId_permissionId:override}});
    // Separate the two identical denial messages with a verified successful response.
    await check.click();
    await region.getByRole("status").filter({hasText:/Geprüfte unverbindliche Planungssumme/}).waitFor();
    assert.equal(await region.getByRole("alert").count(),0);
    await db.financeTenantCapability.update({where:{tenantId_capability:{tenantId,capability:"BUDGETING"}},data:{enabled:false}});
    await check.click();
    await region.getByRole("alert").filter({hasText:/Aktuelle Planungsprüfung nicht verfügbar/}).waitFor();
    await db.financeTenantCapability.update({where:{tenantId_capability:{tenantId,capability:"BUDGETING"}},data:{enabled:true}});
    await db.financeBudget.update({where:{id:"cy-fy-2030-budget"},data:{currentBaselineVersionId:null}});
    await check.click();
    await region.getByRole("alert").filter({hasText:/Jahresbudgetversion geändert/}).waitFor();
    await db.financeBudget.update({where:{id:"cy-fy-2030-budget"},data:{currentBaselineVersionId:"cy-fy-2030-baseline"}});
    await check.click();
    await region.getByRole("status").getByText(/Geprüfte unverbindliche Planungssumme/).waitFor();
    const after=await ledger();
    // Baseline pointer's audit timestamp reflects the deliberate test mutation. All substantive rows unchanged.
    const normalized=(rows:typeof before.budgets)=>rows.map(row=>{const copy={...row};Reflect.deleteProperty(copy,"updatedAt");return copy;});
    assert.deepEqual({...after,budgets:normalized(after.budgets)},{...before,budgets:normalized(before.budgets)});
    console.log("PASS signed-in two-year team-season planning, independent annual caps, foreign exclusion, fresh budget deny/stale baseline, unchanged financial rows, desktop/mobile");
  }finally{await browser.close();}
}
main().finally(async()=>{await db.$disconnect();await pool.end();}).catch(e=>{console.error(e);process.exitCode=1;});
