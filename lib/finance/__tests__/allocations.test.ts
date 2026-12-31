import { expect, it } from "vitest";
import { allocationProblem, distribution } from "../budget/allocations";
import { storeAllocations } from "../budget/allocations-server";
import { PERMISSIONS } from "@/lib/permissions/permissions";
import type { Prisma, PrismaClient } from "@prisma/client";

const row = {
  name: "Nachwuchs",
  amountMinor: 100,
  teams: [{ id: "u", name: "U15", amountMinor: 100 }],
};
it("counts a fully distributed department only once and checks both limits to the cent", () => {
  expect(allocationProblem([row], 100)).toBeNull();
  expect(allocationProblem([row], 99)).toBe("Über Budget");
  expect(allocationProblem([{ ...row, amountMinor: 99 }], 100)).toMatch(
    /Teamanteile/,
  );
  expect(allocationProblem([row, { ...row, name: "Aktive" }], 200)).toMatch(
    /einmal/,
  );
  expect(
    allocationProblem([row, { ...row, name: " nachwuchs " }], 200),
  ).toMatch(/eindeutig/);
  for (const amountMinor of [-1, 0.5, Infinity, Number.MAX_SAFE_INTEGER]) {
    expect(distribution.safeParse([{ ...row, amountMinor }]).success).toBe(
      false,
    );
  }
});

it("requires management rights, a matching draft, a current expense limit and tenant teams", async () => {
  const ctx = {
    tenantId: "club",
    userId: "u",
    permissionKeys: new Set([PERMISSIONS.FINANCE_BUDGET_MANAGE]),
  };
  let count = 0,
    amountMinor = 90,
    allowed = false,
    stored: unknown;
  const tx = {
    financeBudgetVersion: {
      updateMany: ({ where }: {where: Prisma.FinanceBudgetVersionWhereInput}) => {
        expect(where).toEqual({
          id: "draft",
          budget: { tenantId: "club" },
          status: "DRAFT",
          allocationRevision: 2,
        });
        return { count };
      },
      update: ({ data }: {data: {allocations: unknown}}) => {
        stored = data.allocations;
      },
    },
    financeBudgetLine: {
      findMany: () => [
        { amountMinor, financialAccount: { canonicalSemantic: "EXPENSE" } },
      ],
    },
    team: {
      findMany: ({ where }: {where: Prisma.TeamWhereInput}) => {
        expect(where).toMatchObject({ tenantId: "club", isActive: true });
        return allowed ? [{ id: "u", name: "Official" }] : [];
      },
    },
  };
  const db = {
    $transaction: (fn: (x: typeof tx) => unknown) => fn(tx),
  } as unknown as PrismaClient;
  const save = () => storeAllocations(db, ctx, "draft", 2, 100, [row]);
  await expect(
    storeAllocations(
      db,
      { ...ctx, permissionKeys: new Set() },
      "draft",
      2,
      100,
      [row],
    ),
  ).rejects.toThrow();
  await expect(save()).rejects.toThrow(/neu laden/);
  count = 1;
  await expect(save()).rejects.toThrow(/neu laden/);
  amountMinor = 100;
  await expect(save()).rejects.toThrow(/Team nicht/);
  expect(stored).toBeUndefined();
  allowed = true;
  expect((await save()).revision).toBe(3);
  expect(stored).toEqual([
    { ...row, teams: [{ ...row.teams[0], name: "Official" }] },
  ]);
});
