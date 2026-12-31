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
import { resolveFinanceIdentity } from "@/lib/finance/server/finance-identity";
import type { SaveSeasonFundingInput } from "@/lib/finance/budget/season-funding-preview";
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
