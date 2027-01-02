import { describe, expect, it, vi } from "vitest";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import { loadBudgetWorkspaceSnapshot } from "@/lib/finance/services/finance-budget-query-service";

const tenantId = "tenant-a";

const yearRow = { id: "year-1", tenantId, name: "2027", startDate: new Date("2027-01-01") };

const db = {
  financeYear: {
    findMany: vi.fn(async () => [yearRow]),
    findUnique: vi.fn(async ({ where: { id } }: { where: { id: string } }) =>
      id === yearRow.id ? yearRow : null,
    ),
  },
  financeConfiguration: {
    findUnique: vi.fn(async () => ({
      currentFinanceYearId: "year-1",
      baseCurrency: "USD",
    })),
  },
  financialAccount: {
    findMany: vi.fn(async () => [
      {
        id: "acc-1",
        tenantId,
        name: "Fees",
        lifecycle: "ACTIVE",
        canonicalSemantic: "INCOME",
        sortOrder: 0,
        reportingGroup: { name: "Operating" },
      },
    ]),
  },
  financeBudget: {
    findUnique: vi.fn(async () => null),
  },
};

describe("FIN-01D budget workspace query", () => {
  it("loads baseCurrency from FinanceConfiguration for workspace context", async () => {
    const result = await loadBudgetWorkspaceSnapshot(
      db as never,
      {
        tenantId,
        userId: "user-1",
        permissionKeys: new Set([PERMISSIONS.FINANCE_BUDGET_VIEW]),
      },
      "year-1",
    );

    expect(db.financeConfiguration.findUnique).toHaveBeenCalledTimes(1);
    expect(db.financeYear.findUnique).not.toHaveBeenCalled();
    expect(result.baseCurrency).toBe("USD");
    expect(result.snapshot?.currency).toBe("USD");
    const configCalls = db.financeConfiguration.findUnique.mock.calls;
    expect(
      configCalls.some(
        (call) =>
          call[0]?.where?.tenantId === tenantId &&
          call[0]?.select &&
          "baseCurrency" in call[0].select,
      ),
    ).toBe(true);
  });
});

it("reuses the current club setup and excludes allocation JSON from initial budget reads", async () => {
  vi.clearAllMocks();
  const ctx = {tenantId, userId:"qa", permissionKeys:new Set([PERMISSIONS.FINANCE_BUDGET_VIEW])};
  const result = await loadBudgetWorkspaceSnapshot(db as never, ctx, null, {
    tenantId, currentFinanceYearId:"year-1", baseCurrency:"CHF"
  });
  expect(result.baseCurrency).toBe("CHF");
  expect(db.financeConfiguration.findUnique).not.toHaveBeenCalled();
  expect(db.financeYear.findUnique).not.toHaveBeenCalled();
  expect(db.financeBudget.findUnique).toHaveBeenCalledWith(expect.objectContaining({
    where:{tenantId_financeYearId:{tenantId, financeYearId:"year-1"}},
    select:expect.objectContaining({versions:expect.objectContaining({select:expect.not.objectContaining({allocations:true})})}),
  }));
  const other = await loadBudgetWorkspaceSnapshot(db as never, ctx, "foreign", {
    tenantId:"other", currentFinanceYearId:"foreign", baseCurrency:"EUR"
  });
  expect(other.baseCurrency).toBe("USD");
  expect(other.snapshot).toBeNull();
  expect(db.financeBudget.findUnique).toHaveBeenCalledTimes(1);
});

it("starts the authorised budget read before the independent account projection resolves", async () => {
  vi.clearAllMocks();
  let completeAccounts!: (value: Awaited<ReturnType<typeof db.financialAccount.findMany>>) => void;
  const accountFixture = await db.financialAccount.findMany();
  const deferredAccounts = new Promise<typeof accountFixture>(resolve => { completeAccounts = resolve; });
  const budgetStarted = vi.fn(async () => null);
  const scopedDb = {
    ...db,
    financialAccount: {findMany: vi.fn(() => deferredAccounts)},
    financeBudget: {findUnique: budgetStarted},
  };
  const ctx = {tenantId, userId:"qa", permissionKeys:new Set([PERMISSIONS.FINANCE_BUDGET_VIEW])};
  const pending = loadBudgetWorkspaceSnapshot(scopedDb as never,ctx,"year-1");
  try {
    await vi.waitFor(() => expect(budgetStarted).toHaveBeenCalledWith(expect.objectContaining({
      where:{tenantId_financeYearId:{tenantId,financeYearId:"year-1"}}
    })));
  } finally {
    completeAccounts(accountFixture);
    await pending;
  }
  const result = await pending;
  expect(result.snapshot?.financeYearId).toBe("year-1");
  expect(result.hasAccounts).toBe(true);
});
