import type { Prisma, PrismaClient } from "@prisma/client";
import {
  canManageDraftBudget,
  requireFinanceBudgetManage,
  requireFinanceBudgetView,
  type FinanceAuthContext,
} from "../finance-authorization";
import { FinanceDomainError } from "../errors";
import {
  allocationProblem,
  distribution,
  type AllocationState,
} from "./allocations";
import { TEAM_ALLOCATION_REVIEW_LIMIT } from "./team-allocation-review";
import { computeBudgetPlanningTotals } from "./budget-planning-totals";

const select = { id: true, name: true };
const conflict = (message = "Budget geändert. Bitte neu laden.") =>
  new FinanceDomainError("FINANCE_BUDGET_NOT_READY", message, 409);

export async function loadAllocations(
  db: PrismaClient,
  ctx: FinanceAuthContext,
  id: string,
): Promise<AllocationState> {
  requireFinanceBudgetView(ctx);
  if (typeof id !== "string" || !id) throw conflict();
  const tenantId = ctx.tenantId;
  const version = await db.financeBudgetVersion.findFirst({
    where: { id, budget: { tenantId } },
    select: { allocations: true, allocationRevision: true, status: true },
  });
  if (!version) throw conflict();
  const rows = distribution.parse(version.allocations ?? []);
  const referencedIds = [...new Set(rows.flatMap((row) => row.teams.map((team) => team.id)))];
  const reviewBounded = referencedIds.length <= TEAM_ALLOCATION_REVIEW_LIMIT;
  const [teamRecords, units] = await Promise.all([
    db.team.findMany({
      where: reviewBounded && referencedIds.length
        ? { tenantId, OR: [{ isActive: true }, { id: { in: referencedIds } }] }
        : { tenantId, isActive: true },
      select: { ...select, isActive: true },
      orderBy: { name: "asc" },
    }),
    db.orgUnit.findMany({
      where: {
        tenantId,
        type: "DEPARTMENT",
        status: "ACTIVE",
        archivedAt: null,
      },
      select,
      orderBy: { name: "asc" },
    }),
  ]);
  const teams = teamRecords.filter((team) => team.isActive).map(({ id, name }) => ({ id, name }));
  const inactiveTeams = reviewBounded && teams.length <= TEAM_ALLOCATION_REVIEW_LIMIT
    ? teamRecords.filter((team) => !team.isActive).map(({ id, name }) => ({ id, name }))
    : null;
  return {
    rows,
    revision: version.allocationRevision,
    editable: version.status === "DRAFT" && canManageDraftBudget(ctx),
    teams,
    inactiveTeams,
    departments: units.map((u) => u.name),
  };
}

// Acquire the same version lock for envelope edits and budget-line autosaves.
export async function lockDraft(
  tx: Prisma.TransactionClient,
  ctx: FinanceAuthContext,
  id: string,
  revision?: number,
) {
  requireFinanceBudgetManage(ctx);
  if (typeof id !== "string" || !id) throw conflict();
  const lock = await tx.financeBudgetVersion.updateMany({
    where: {
      id,
      budget: { tenantId: ctx.tenantId },
      status: "DRAFT",
      allocationRevision: revision,
    },
    data:
      revision === undefined
        ? { updatedAt: new Date() }
        : { allocationRevision: { increment: 1 } },
  });
  if (lock.count !== 1) throw conflict();
}

export async function expenseLimit(
  tx: Prisma.TransactionClient,
  budgetVersionId: string,
) {
  const lines = await tx.financeBudgetLine.findMany({
    where: { budgetVersionId },
    select: {
      amountMinor: true,
      financialAccount: { select: { canonicalSemantic: true } },
    },
  });
  return computeBudgetPlanningTotals(lines).totalExpenseMinor;
}

export async function storeAllocations(
  db: PrismaClient,
  ctx: FinanceAuthContext,
  id: string,
  revision: number,
  expenses: number,
  input: unknown,
) {
  requireFinanceBudgetManage(ctx);
  if (
    !Number.isSafeInteger(revision) ||
    revision < 0 ||
    !Number.isSafeInteger(expenses) ||
    typeof id !== "string"
  )
    throw conflict();
  const parsed = distribution.safeParse(input);
  if (!parsed.success) throw conflict("Aufteilung prüfen.");
  const rows = parsed.data;
  const issue = allocationProblem(rows, expenses);
  if (issue) throw conflict(issue);
  return db.$transaction(async (tx) => {
    await lockDraft(tx, ctx, id, revision);
    if ((await expenseLimit(tx, id)) !== expenses) throw conflict();
    const ids = rows.flatMap((row) => row.teams.map((t) => t.id));
    if (ids.length) {
      const choices = await tx.team.findMany({
        where: { tenantId: ctx.tenantId, isActive: true, id: { in: ids } },
        select,
      });
      const labels = new Map(choices.map((t) => [t.id, t.name]));
      for (const team of rows.flatMap((r) => r.teams)) {
        const name = labels.get(team.id);
        if (!name)
          throw conflict("Team nicht verfügbar. Bitte Auswahl prüfen.");
        team.name = name;
      }
    }
    await tx.financeBudgetVersion.update({
      where: { id },
      data: { allocations: rows },
      select: { id: true },
    });
    return { rows, revision: revision + 1 };
  });
}
