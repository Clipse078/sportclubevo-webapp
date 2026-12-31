import type { Prisma, PrismaClient } from "@prisma/client";
import { z } from "zod";
import { FinanceDomainError } from "../errors";
import { canApproveBudget, canManageActuals, canManageDraftBudget, requireFinanceActualView, requireFinanceBudgetView, type FinanceAuthContext } from "../finance-authorization";
import { canManageFinanceCommitments, requireFinanceCommitmentFoundationView } from "../commitment/finance-commitment-authorization";
import { readFreshRecordSources } from "@/lib/permissions/services/effective-permission-resolver";
import { writeAuditRecord } from "@/lib/audit/audit-record";
import { readSeasonFundingContext, readOwnTeamFundingContext } from "./season-funding-preview-server";
import { hasOwnTeamBudgetScope, ownTeamBudgetScope } from "./own-team-budget-authority";
import { summarizeOwnTeamBudget, type OwnTeamBudgetActor, type OwnTeamBudgetSnapshot, type OwnFundingSlice } from "./own-team-budget";
import { exactFundingSplit, fundingUsage, type FundingBalanceSnapshot } from "./season-funding-attribution";

type Actor = { tenantId: string; userId: string; membershipId: string };
type Tx = Prisma.TransactionClient;
const LIMIT = 1000;
const unavailable = (reason: Extract<FundingBalanceSnapshot,{kind:"unavailable"}>["reason"]) => ({kind:"unavailable" as const, reason});
const denied = () => new FinanceDomainError("FINANCE_FORBIDDEN","Kein Zugriff auf die saisonale Abstimmung.",403);
const conflict = () => new FinanceDomainError("FINANCE_BUDGET_NOT_READY","Zuteilung, Verpflichtung oder Buchung geändert. Bitte neu laden und prüfen.",409);
const day = (value: Date) => value.toISOString().slice(0,10);
const id = z.string().min(1).max(128);
const inputSchema = z.object({
  financeYearId:id, baselineId:id, expectedRevision:z.number().int().positive().max(2147483646), sourceId:id,
  allocations:z.array(z.object({targetId:id,amountMinor:z.number().int().positive().max(2147483647)}).strict()).min(1).max(50),
}).strict();

async function freshActor(tx:Tx, actor:Actor):Promise<FinanceAuthContext> {
  const membership = await tx.tenantMembership.findFirst({
    where:{id:actor.membershipId,tenantId:actor.tenantId,userId:actor.userId,isActive:true,user:{isActive:true},tenant:{status:"ACTIVE"}},
    select:{tenant:{select:{key:true}}},
  });
  if(!membership)throw denied();
  const fresh=await readFreshRecordSources(tx,{tenantId:actor.tenantId,userId:actor.userId,tenantKey:membership.tenant.key});
  if(!fresh)throw denied();
  const ctx={tenantId:actor.tenantId,userId:actor.userId,
    permissionKeys:new Set([...fresh.platform,...fresh.tenant].filter(key=>!fresh.denied.has(key))),deniedPermissionKeys:fresh.denied};
  requireFinanceBudgetView(ctx); requireFinanceActualView(ctx); requireFinanceCommitmentFoundationView(ctx);
  return ctx;
}
const canAssign = (ctx:FinanceAuthContext) => canManageDraftBudget(ctx)&&canApproveBudget(ctx)&&canManageFinanceCommitments(ctx)&&canManageActuals(ctx);

async function state(tx:Tx, ctx:FinanceAuthContext | null, yearId:string, baselineId:string, own?: { actor: OwnTeamBudgetActor; teamSeasonId: string }) {
  if (!ctx && !own) throw denied();
  const tenantId=ctx?.tenantId ?? own!.actor.tenantId;
  const context=own ? await readOwnTeamFundingContext(tx,own.actor,own.teamSeasonId,yearId,baselineId) : await readSeasonFundingContext(tx,ctx!,yearId,baselineId);
  if(context.kind!=="ready"||!context.saved?.current)return unavailable("PLAN");
  const plan=await tx.financeSeasonFundingPlan.findFirst({
    where:{tenantId,budgetVersionId:baselineId,budgetVersion:{budget:{tenantId,financeYearId:yearId,currentBaselineVersionId:baselineId}}},
    include:{slices:{include:{budgetLine:{select:{financialAccountId:true}}},orderBy:[{teamSeasonId:"asc"},{budgetLineId:"asc"}],take:51}},
  });
  if(!plan||plan.revision!==context.saved.revision||plan.slices.length>50)return unavailable("RECONCILIATION");
  // A new annual baseline must not create an apparent new allowance for old obligations.
  const previous=await tx.financeSeasonCommitmentAllocation.findFirst({
    where:{tenantId,commitment:{tenantId,financeYearId:yearId},fundingSlice:{planId:{not:plan.id}}},select:{id:true},
  });
  if(previous)return unavailable("RECONCILIATION");
  const sliceIds=plan.slices.map(slice=>slice.id);
  const bySlice=new Map(plan.slices.map(slice=>[slice.id,slice]));
  const allocations=await tx.financeSeasonCommitmentAllocation.findMany({
    where:{tenantId,fundingSliceId:{in:sliceIds}},take:LIMIT+1,
    include:{commitment:{select:{id:true,tenantId:true,financeYearId:true,financialAccountId:true,amountMinor:true,currency:true,commitmentDate:true,economicObligationKey:true,lifecycleStatus:true,approvalStatus:true,title:true}}},
    orderBy:{id:"asc"},
  });
  if(allocations.length>LIMIT)return unavailable("LIMIT");
  const byAllocation=new Map(allocations.map(a=>[a.id,a]));
  const commitmentKeys=[...new Set(allocations.map(a=>a.commitment.economicObligationKey))];
  const sums=new Map<string,number>();
  for(const a of allocations){
    const c=a.commitment,slice=bySlice.get(a.fundingSliceId);
    if(!slice||c.tenantId!==tenantId||c.financeYearId!==yearId||c.currency!==plan.currency||
      c.financialAccountId!==slice.budgetLine.financialAccountId||day(c.commitmentDate)<day(slice.fundingFrom)||day(c.commitmentDate)>day(slice.fundingThrough)||
      !Number.isSafeInteger(a.amountMinor)||a.amountMinor<=0||c.lifecycleStatus==="DRAFT")return unavailable("RECONCILIATION");
    sums.set(c.id,(sums.get(c.id)??0)+a.amountMinor);
  }
  if(allocations.some(a=>sums.get(a.commitmentId)!==a.commitment.amountMinor))return unavailable("RECONCILIATION");
  const [links,actualAllocations,canonicalCommitments]=await Promise.all([
    tx.financeEconomicEvidenceLink.findMany({where:{tenantId,economicObligationKey:{in:commitmentKeys},evidenceKind:"ACTUAL"},take:LIMIT+1,select:{id:true,economicObligationKey:true,evidenceRefType:true,evidenceRefId:true,amountMinorSnapshot:true}}),
    tx.financeSeasonActualAllocation.findMany({where:{tenantId,commitmentAllocationId:{in:[...byAllocation.keys()]}},take:LIMIT+1,
      include:{actualEntry:{select:{id:true,tenantId:true,financeYearId:true,financialAccountId:true,currency:true,amountMinor:true,effectiveDate:true}}}}),
    tx.financeCommitment.findMany({where:{tenantId,economicObligationKey:{in:commitmentKeys}},select:{id:true,economicObligationKey:true},take:LIMIT+1}),
  ]);
  if(links.length>LIMIT||actualAllocations.length>LIMIT||canonicalCommitments.length>LIMIT)return unavailable("LIMIT");
  if(canonicalCommitments.length!==commitmentKeys.length||canonicalCommitments.some(c=>!sums.has(c.id)))return unavailable("RECONCILIATION");
  const knownLinks=new Map(links.filter(link=>link.evidenceRefType==="FinanceActualEntry").map(link=>[link.evidenceRefId,link]));
  const allocatedActuals=new Map<string,number>(), bookedByAllocation=new Map<string,number>();
  for(const booked of actualAllocations){
    const a=byAllocation.get(booked.commitmentAllocationId),actual=booked.actualEntry, link=knownLinks.get(actual.id);
    const slice=a&&bySlice.get(a.fundingSliceId);
    if(!a||!slice||!link||link.economicObligationKey!==a.commitment.economicObligationKey||
      actual.tenantId!==tenantId||actual.financeYearId!==yearId||actual.currency!==plan.currency||
      actual.financialAccountId!==slice.budgetLine.financialAccountId||day(actual.effectiveDate)<day(slice.fundingFrom)||day(actual.effectiveDate)>day(slice.fundingThrough)||
      (link.amountMinorSnapshot!==null&&link.amountMinorSnapshot!==actual.amountMinor)||
      !Number.isSafeInteger(booked.amountMinor)||booked.amountMinor<=0)return unavailable("RECONCILIATION");
    allocatedActuals.set(actual.id,(allocatedActuals.get(actual.id)??0)+booked.amountMinor);
    bookedByAllocation.set(a.id,(bookedByAllocation.get(a.id)??0)+booked.amountMinor);
  }
  if(actualAllocations.some(a=>allocatedActuals.get(a.actualEntryId)!==a.actualEntry.amountMinor))return unavailable("RECONCILIATION");
  const pendingLinks=links.filter(link=>link.evidenceRefType!=="FinanceActualEntry"||!allocatedActuals.has(link.evidenceRefId));
  const pendingKeys=new Set(pendingLinks.map(link=>link.economicObligationKey));
  const rows:Extract<FundingBalanceSnapshot,{kind:"ready"}>["rows"]=[];
  for(const slice of plan.slices){
    const team=context.teams.find(team=>team.id===slice.teamSeasonId);
    const line=context.lines.find(line=>line.id===slice.budgetLineId);
    if(!team||!line)return unavailable("RECONCILIATION");
    const shares=allocations.filter(a=>a.fundingSliceId===slice.id).map(a=>({
      amountMinor:a.amountMinor,bookedMinor:bookedByAllocation.get(a.id)??0,
      released:(a.commitment.lifecycleStatus==="CANCELLED"||a.commitment.approvalStatus==="REJECTED")&&!pendingKeys.has(a.commitment.economicObligationKey),
    }));
    const usage=fundingUsage(slice.amountMinor,shares);
    if(!usage)return unavailable("RECONCILIATION");
    rows.push({id:slice.id,amountMinor:slice.amountMinor,teamSeasonId:team.id,teamName:team.name,seasonName:team.seasonName,accountName:line.name,...usage});
  }
  const [commitments,actualEntries]=await Promise.all([
    tx.financeCommitment.findMany({
      where:{tenantId,financeYearId:yearId,currency:plan.currency,financialAccountId:{in:plan.slices.map(slice=>slice.budgetLine.financialAccountId)},
        lifecycleStatus:{in:["SUBMITTED","ACTIVE"]},approvalStatus:{not:"REJECTED"},seasonFundingAllocations:{none:{}}},
      select:{id:true,title:true,amountMinor:true,financialAccountId:true,commitmentDate:true,economicObligationKey:true},orderBy:[{commitmentDate:"desc"},{id:"asc"}],take:201,
    }),
    tx.financeActualEntry.findMany({
      where:{tenantId,financeYearId:yearId,id:{in:pendingLinks.filter(link=>link.evidenceRefType==="FinanceActualEntry").map(link=>link.evidenceRefId)},seasonFundingAllocations:{none:{}}},
      select:{id:true,financialAccountId:true,currency:true,amountMinor:true,effectiveDate:true,description:true},take:LIMIT+1,orderBy:{id:"asc"},
    }),
  ]);
  if(commitments.length>200||actualEntries.length>LIMIT)return unavailable("LIMIT");
  const toCommitment=commitments.map(c=>({
    id:c.id,title:c.title,amountMinor:c.amountMinor,targets:plan.slices.filter(slice=>slice.budgetLine.financialAccountId===c.financialAccountId&&
      day(c.commitmentDate)>=day(slice.fundingFrom)&&day(c.commitmentDate)<=day(slice.fundingThrough)).map(slice=>slice.id),
  })).filter(c=>c.targets.length>0);
  const toActual=actualEntries.flatMap(actual=>{
    const link=knownLinks.get(actual.id);
    if(!link||actual.currency!==plan.currency||actual.amountMinor<=0||!Number.isSafeInteger(actual.amountMinor)||
      (link.amountMinorSnapshot!==null&&link.amountMinorSnapshot!==actual.amountMinor))return [];
    const targets=allocations.filter(a=>{
      const slice=bySlice.get(a.fundingSliceId)!;
      return a.commitment.economicObligationKey===link.economicObligationKey&&slice.budgetLine.financialAccountId===actual.financialAccountId&&
        day(actual.effectiveDate)>=day(slice.fundingFrom)&&day(actual.effectiveDate)<=day(slice.fundingThrough);
    }).map(a=>{
      const row=rows.find(row=>row.id===a.fundingSliceId)!;
      const outstanding=a.amountMinor-(bookedByAllocation.get(a.id)??0);
      const released=(a.commitment.lifecycleStatus==="CANCELLED"||a.commitment.approvalStatus==="REJECTED")&&!pendingKeys.has(a.commitment.economicObligationKey);
      return {id:a.id,label:row.teamName+" · "+row.seasonName+" · "+row.accountName,maximumMinor:released?Math.min(outstanding,row.attributedRemainderMinor):outstanding};
    }).filter(target=>target.maximumMinor>0);
    return targets.length?[{id:actual.id,title:actual.description?.slice(0,100)||"Gebuchte Position "+day(actual.effectiveDate),amountMinor:actual.amountMinor,targets}]:[];
  });
  const view:Extract<FundingBalanceSnapshot,{kind:"ready"}>={kind:"ready",currency:plan.currency,revision:plan.revision,canAssign:ctx ? canAssign(ctx) : false,
    rows,commitments:toCommitment,actuals:toActual,unmatchedActualCount:pendingLinks.length};
  const ownSlices = own ? rows.filter(row => row.teamSeasonId === own.teamSeasonId).map(row => {
    const slice=bySlice.get(row.id)!;
    return { id: row.id, currency: plan.currency, from: day(slice.fundingFrom), through: day(slice.fundingThrough),
      approvedMinor: row.approvedMinor, bookedMinor: row.bookedMinor, committedMinor: row.committedMinor,
      attributedRemainderMinor: row.attributedRemainderMinor,
      reconciliationPending: toCommitment.some(entry=>entry.targets.includes(row.id)) ||
        allocations.some(allocation=>allocation.fundingSliceId===row.id&&pendingKeys.has(allocation.commitment.economicObligationKey)) };
  }) : [];
  return {kind:"ready" as const,view,planId:plan.id,ownSlices};
}

/** Own trainer projection: a selected canonical active TeamSeason, reviewed slices only.
 * Internal annual reconciliation verifies exact splits across the whole plan; the browser
 * receives only this team's integer totals. No titles, supplier names, other rows or write grants. */
export async function loadOwnTeamBudget(db:PrismaClient,actor:OwnTeamBudgetActor,teamSeasonId:string):Promise<OwnTeamBudgetSnapshot>{
  const unavailableResult = { kind:"unavailable" as const };
  if(!id.safeParse(teamSeasonId).success)return unavailableResult;
  try{
    const result=await db.$transaction(async tx=>{
      const scope=await ownTeamBudgetScope(tx,actor);
      if(!scope?.options.some(option=>option.id===teamSeasonId))return unavailableResult;
      // The only financial years considered are explicitly linked through this team's saved slices.
      // Do not guess a financial year from the sports-season name or today's date.
      const slices=await tx.financeSeasonFundingSlice.findMany({
        where:{tenantId:actor.tenantId,teamSeasonId,
          teamSeason:{team:{tenantId:actor.tenantId}},
          plan:{tenantId:actor.tenantId,budgetVersion:{budget:{tenantId:actor.tenantId,financeYear:{tenantId:actor.tenantId}}}}},
        select:{id:true,plan:{select:{id:true,budgetVersionId:true,
          budgetVersion:{select:{budget:{select:{financeYearId:true,currentBaselineVersionId:true}}}}}}},
        orderBy:{id:"asc"},take:51,
      });
      if(slices.length>50)return unavailableResult;
      if(!slices.length)return {kind:"unallocated" as const};
      const plans=new Map(slices.map(slice=>[slice.plan.id,slice.plan]));
      const yearIds=new Set<string>();
      const ownRows:OwnFundingSlice[]=[];
      for(const plan of plans.values()){
        const budget=plan.budgetVersion.budget;
        if(budget.currentBaselineVersionId!==plan.budgetVersionId||yearIds.has(budget.financeYearId))return unavailableResult;
        yearIds.add(budget.financeYearId);
        const annual=await state(tx,null,budget.financeYearId,plan.budgetVersionId,{actor,teamSeasonId});
        if(annual.kind!=="ready"||annual.planId!==plan.id)return unavailableResult;
        ownRows.push(...annual.ownSlices);
      }
      const expected=new Set(slices.map(slice=>slice.id));
      if(ownRows.length!==expected.size||ownRows.some(slice=>!expected.has(slice.id)))return unavailableResult;
      let today:string;
      try{const parts=new Intl.DateTimeFormat("en-CA",{timeZone:scope.timezone,year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date());
        const get=(type:string)=>parts.find(part=>part.type===type)?.value??""; today=get("year")+"-"+get("month")+"-"+get("day");}
      catch{return unavailableResult;}
      return summarizeOwnTeamBudget(ownRows,today);
    },{isolationLevel:"RepeatableRead"});
    return await hasOwnTeamBudgetScope(db,actor,teamSeasonId)?result:unavailableResult;
  }catch(error){if(error instanceof FinanceDomainError&&(error.status===403||error.status===409))return unavailableResult;throw error;}
}

export async function loadFundingAttribution(db:PrismaClient,actor:Actor,yearId:string,baselineId:string):Promise<FundingBalanceSnapshot>{
  if(!id.safeParse(yearId).success||!id.safeParse(baselineId).success)return unavailable("PLAN");
  try{
    const snapshot=await db.$transaction(async tx=>{
      const ctx=await freshActor(tx,actor);
      const result=await state(tx,ctx,yearId,baselineId);
      return result.kind==="ready"?result.view:result;
    },{isolationLevel:"RepeatableRead"});
    const current=await freshActor(db,actor);
    return snapshot.kind==="ready"?{...snapshot,canAssign:snapshot.canAssign&&canAssign(current)}:snapshot;
  }
  catch(error){if(error instanceof FinanceDomainError&&error.status===403)return unavailable("AUTHORITY");throw error;}
}

/** Full set, exact amount and plan revision in a serializable transaction. No posting, supplier bill
 * approval, purchase, payment or implicit approval of the original commitment. */
export async function assignFundingAttribution(db:PrismaClient,actor:Actor,kind:"commitment"|"actual",input:unknown):Promise<FundingBalanceSnapshot>{
  const parsed=inputSchema.safeParse(input);
  if(!parsed.success||(kind!=="commitment"&&kind!=="actual"))throw conflict();
  const value=parsed.data;
  try{return await db.$transaction(async tx=>{
    const ctx=await freshActor(tx,actor);
    if(!canAssign(ctx))throw denied();
    const result=await state(tx,ctx,value.financeYearId,value.baselineId);
    if(result.kind!=="ready"||result.view.revision!==value.expectedRevision)throw conflict();
    const {view}=result;
    if(kind==="commitment"){
      const entry=view.commitments.find(c=>c.id===value.sourceId);
      if(!entry||!exactFundingSplit(entry.amountMinor,value.allocations,new Map(view.rows.filter(row=>entry.targets.includes(row.id)).map(row=>[row.id,row.attributedRemainderMinor]))))throw conflict();
      const source=await tx.financeCommitment.findFirst({where:{tenantId:ctx.tenantId,id:value.sourceId,financeYearId:value.financeYearId},select:{economicObligationKey:true}});
      if(!source||await tx.financeCommitment.count({where:{tenantId:ctx.tenantId,economicObligationKey:source.economicObligationKey}})!==1||
        !await tx.financeEconomicEvidenceLink.findFirst({where:{tenantId:ctx.tenantId,economicObligationKey:source.economicObligationKey,evidenceKind:"COMMITMENT",evidenceRefType:"FinanceCommitment",evidenceRefId:value.sourceId},select:{id:true}}))throw conflict();
    }else{
      const entry=view.actuals.find(a=>a.id===value.sourceId);
      if(!entry||!exactFundingSplit(entry.amountMinor,value.allocations,new Map(entry.targets.map(target=>[target.id,target.maximumMinor]))))throw conflict();
    }
    // Exact plan revision is the shared write guard across concurrent distinct obligations.
    const locked=await tx.financeSeasonFundingPlan.updateMany({
      where:{tenantId:ctx.tenantId,id:result.planId,revision:value.expectedRevision},data:{revision:{increment:1}},
    });
    if(locked.count!==1)throw conflict();
    if(kind==="commitment"){
      await tx.financeSeasonCommitmentAllocation.createMany({data:value.allocations.map(a=>({tenantId:ctx.tenantId,fundingSliceId:a.targetId,commitmentId:value.sourceId,amountMinor:a.amountMinor}))});
    }else{
      await tx.financeSeasonActualAllocation.createMany({data:value.allocations.map(a=>({tenantId:ctx.tenantId,commitmentAllocationId:a.targetId,actualEntryId:value.sourceId,amountMinor:a.amountMinor}))});
    }
    await writeAuditRecord(tx,{tenantId:ctx.tenantId,actorUserId:ctx.userId,moduleKey:"finance",
      entityType:kind==="commitment"?"FinanceCommitment":"FinanceActualEntry",entityId:value.sourceId,action:"SEASON_FUNDING_ATTRIBUTED",
      afterJson:{planId:result.planId,planRevision:value.expectedRevision+1,allocations:value.allocations,attributionOnly:true}});
    const updated=await state(tx,ctx,value.financeYearId,value.baselineId);
    if(updated.kind!=="ready")throw conflict();
    return updated.view;
  },{isolationLevel:"Serializable"});}
  catch(error){const code=error&&typeof error==="object"&&"code" in error?error.code:undefined;if(code==="P2034"||code==="P2002")throw conflict();throw error;}
}
