"use server";

import {
  loadAllocations,
  storeAllocations,
  lockDraft,
  expenseLimit,
} from "@/lib/finance/budget/allocations-server";
import {
  distribution,
  allocationProblem,
} from "@/lib/finance/budget/allocations";
import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db/prisma";
import { FinanceDomainError } from "@/lib/finance/errors";
import { financeErrorMessage } from "@/lib/finance/errors";
import {
  approveBudgetVersion,
  createWorkingBudgetRevision,
  upsertBudgetLine,
} from "@/lib/finance/services/finance-budget-service";
import {
  createAnnualBudgetForYear,
  type CreateAnnualBudgetResult,
} from "@/lib/finance/services/finance-annual-budget-service";
import { loadSeasonFundingPlanningContext, saveReviewedSeasonFunding } from "@/lib/finance/budget/season-funding-preview-server";
import { loadFundingAttribution, assignFundingAttribution } from "@/lib/finance/budget/season-funding-attribution-server";
import type { FundingAssignmentInput, FundingBalanceSnapshot } from "@/lib/finance/budget/season-funding-attribution";
import { resolveFinanceIdentity } from "@/lib/finance/server/finance-identity";
import type { SaveSeasonFundingInput } from "@/lib/finance/budget/season-funding-preview";
import { listCrossYearFundingOptions,loadCrossYearSeasonFundingContext } from "@/lib/finance/budget/cross-year-season-funding-server";
import { requireFinanceBudgetView } from "@/lib/finance/finance-authorization";
import { getEnabledFinanceCapabilities } from "@/lib/finance/services/finance-capability-service";
import { previewCrossYearSeasonFunding,type CrossYearFundingDraft,type CrossYearFundingSelection } from "@/lib/finance/budget/cross-year-season-funding-preview";
import { loadFinanceActionContext } from "@/lib/finance/server/finance-page-context";

export type FinanceBudgetActionResult =
  | { ok: true }
  | { ok: false; error: string };

export type CreateAnnualBudgetActionResult =
  | { ok: true; summary: CreateAnnualBudgetResult["summary"] }
  | { ok: false; error: string };



function mapResult(
  fn: () => Promise<unknown>,
): Promise<FinanceBudgetActionResult> {
  return fn()
    .then(() => {
      revalidatePath("/dashboard/finance/budget");
      return { ok: true as const };
    })
    .catch((error: unknown) => ({
      ok: false as const,
      error:
        error instanceof FinanceDomainError
          ? error.message
          : financeErrorMessage(error),
    }));
}

export async function createAnnualBudgetAction(input: {
  targetFinanceYearId: string;
  mode: "EMPTY" | "COPY_FROM_PRIOR";
  sourceFinanceYearId?: string;
}): Promise<CreateAnnualBudgetActionResult> {
  const ctx = await loadFinanceActionContext();
  try {
    const result = await createAnnualBudgetForYear(prisma, ctx, {
      targetFinanceYearId: input.targetFinanceYearId,
      mode: input.mode,
      sourceFinanceYearId: input.sourceFinanceYearId,
    });
    revalidatePath("/dashboard/finance/budget");
    return { ok: true, summary: result.summary };
  } catch (error: unknown) {
    return {
      ok: false,
      error:
        error instanceof FinanceDomainError
          ? error.message
          : financeErrorMessage(error),
    };
  }
}

export async function saveBudgetLineAction(input: {
  budgetVersionId: string;
  financialAccountId: string;
  amountMinor: number | null; expectedMinor?: number;
}): Promise<FinanceBudgetActionResult> {
  const ctx = await loadFinanceActionContext();
  return mapResult(() =>
    prisma.$transaction(async (tx) => {
      const id = input.budgetVersionId;
      await lockDraft(tx, ctx, id);
      await upsertBudgetLine(tx, ctx, input);
      const { allocations } = await tx.financeBudgetVersion.findUniqueOrThrow({
        where: { id },
        select: { allocations: true },
      });
      if (
        allocations &&
        allocationProblem(
          distribution.parse(allocations),
          await expenseLimit(tx, id),
        )
      ) {
        throw new FinanceDomainError(
          "FINANCE_BUDGET_NOT_READY",
          "Zuerst die Aufteilung der Abteilungen reduzieren.",
          409,
        );
      }
    }),
  );
}

export async function approveBudgetAction(
  budgetVersionId: string,
): Promise<FinanceBudgetActionResult> {
  const ctx = await loadFinanceActionContext();
  return mapResult(() => approveBudgetVersion(prisma, ctx, budgetVersionId));
}

export async function startWorkingRevisionAction(
  financeYearId: string,
): Promise<FinanceBudgetActionResult> {
  const ctx = await loadFinanceActionContext();
  return mapResult(() =>
    createWorkingBudgetRevision(prisma, ctx, financeYearId),
  );
}

export async function readSeasonFundingPlanningContext(financeYearId: string, baselineId: string) {
  return loadSeasonFundingPlanningContext(prisma, await loadFinanceActionContext(), financeYearId, baselineId);
}

export async function readPlan(id: string) {
  return loadAllocations(prisma, await loadFinanceActionContext(), id);
}

export async function savePlan(
  id: string,
  revision: number,
  expenses: number,
  rows: unknown,
) {
  try {
    return await storeAllocations(
      prisma,
      await loadFinanceActionContext(),
      id,
      revision,
      expenses,
      rows,
    );
  } catch (error) {
    return {
      error:
        error instanceof FinanceDomainError
          ? error.message
          : "Speichern fehlgeschlagen. Bitte erneut versuchen.",
    };
  }
}

export async function reviewSeasonFundingAction(input: SaveSeasonFundingInput) {
  try {
    const { session, ctx } = await resolveFinanceIdentity("action");
    const membershipId = session.user.activeMembershipId;
    if (!membershipId) throw new FinanceDomainError("FINANCE_FORBIDDEN", "Kein Zugriff auf die Saisonbudget-Freigabe.", 403);
    const context = await saveReviewedSeasonFunding(prisma, { tenantId: ctx.tenantId, userId: ctx.userId, membershipId }, input);
    revalidatePath("/dashboard/finance/budget");
    return { ok: true as const, context };
  } catch (error) {
    return { ok: false as const, error: error instanceof FinanceDomainError ? error.message : "Zuteilungen konnten nicht gespeichert werden. Bitte neu laden." };
  }
}

export async function readFundingAttributionAction(financeYearId:string,baselineId:string):Promise<FundingBalanceSnapshot>{
  try {
    const {session,ctx}=await resolveFinanceIdentity("action");
    const membershipId=session.user.activeMembershipId;
    if(!membershipId)return {kind:"unavailable",reason:"AUTHORITY"};
    return await loadFundingAttribution(prisma,{tenantId:ctx.tenantId,userId:ctx.userId,membershipId},financeYearId,baselineId);
  }catch(error){
    if(error instanceof FinanceDomainError&&error.status===403)return {kind:"unavailable",reason:"AUTHORITY"};
    throw error;
  }
}
export async function assignFundingAttributionAction(kind:"commitment"|"actual",input:FundingAssignmentInput){
  try{
    const {session,ctx}=await resolveFinanceIdentity("action");
    const membershipId=session.user.activeMembershipId;
    if(!membershipId)throw new FinanceDomainError("FINANCE_FORBIDDEN","Kein Zugriff auf die saisonale Abstimmung.",403);
    const snapshot=await assignFundingAttribution(prisma,{tenantId:ctx.tenantId,userId:ctx.userId,membershipId},kind,input);
    revalidatePath("/dashboard/finance/budget");
    revalidatePath("/dashboard/finance/commitments");
    return {ok:true as const,snapshot};
  }catch(error){return {ok:false as const,error:error instanceof FinanceDomainError?error.message:"Abstimmung nicht bestätigt. Bitte neu laden."};}
}

async function loadCrossYearFundingActionIdentity(){
  const ctx=await loadFinanceActionContext();
  requireFinanceBudgetView(ctx);
  if(!(await getEnabledFinanceCapabilities(prisma,ctx.tenantId)).has("BUDGETING"))throw new FinanceDomainError("FINANCE_FORBIDDEN","Budget nicht verfügbar.",403);
  return ctx;
}
/** Read-only exact current baseline choices and consistent two-year preview. */
export async function readCrossYearFundingOptions(){
  const ctx=await loadCrossYearFundingActionIdentity();
  const result=await listCrossYearFundingOptions(prisma,ctx);
  const fresh=await loadCrossYearFundingActionIdentity();
  requireFinanceBudgetView(fresh);
  if(fresh.tenantId!==ctx.tenantId||fresh.userId!==ctx.userId)throw new FinanceDomainError("FINANCE_FORBIDDEN","Budget nicht verfügbar.",403);
  return result;
}
export async function readCrossYearFundingContexts(selection:CrossYearFundingSelection[]){
  const ctx=await loadCrossYearFundingActionIdentity();
  const result=await loadCrossYearSeasonFundingContext(prisma,ctx,selection);
  const fresh=await loadCrossYearFundingActionIdentity();
  requireFinanceBudgetView(fresh);
  if(fresh.tenantId!==ctx.tenantId||fresh.userId!==ctx.userId)throw new FinanceDomainError("FINANCE_FORBIDDEN","Budget nicht verfügbar.",403);
  return result;
}

export async function evaluateCrossYearFundingScenario(selection:CrossYearFundingSelection[],teamSeasonId:string,drafts:CrossYearFundingDraft[]){
  const ctx=await loadCrossYearFundingActionIdentity();
  requireFinanceBudgetView(ctx);
  const validId=(v:unknown)=>typeof v==="string"&&v.length>0&&v.length<=128&&/^[\w-]+$/.test(v);
  if(!validId(teamSeasonId)||!Array.isArray(drafts)||drafts.length!==2||drafts.some(d=>!d||typeof d!=="object"||![d.yearId,d.teamSeasonId,d.budgetLineId].every(validId)||typeof d.from!=="string"||d.from.length!==10||typeof d.through!=="string"||d.through.length!==10||!Number.isSafeInteger(d.amountMinor)))return {kind:"checked" as const,preview:{kind:"invalid" as const,reason:"SELECTION" as const}};
  const context=await loadCrossYearSeasonFundingContext(prisma,ctx,selection);
  const fresh=await loadCrossYearFundingActionIdentity();
  requireFinanceBudgetView(fresh);
  if(fresh.tenantId!==ctx.tenantId||fresh.userId!==ctx.userId)throw new FinanceDomainError("FINANCE_FORBIDDEN","Budget nicht verfügbar.",403);
  return context.kind==="ready"?{kind:"checked" as const,preview:previewCrossYearSeasonFunding(context.years,teamSeasonId,drafts)}:context;
}
